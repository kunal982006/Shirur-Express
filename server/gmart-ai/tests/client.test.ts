// Client-side shopkeeper logic, run in Node with fakes (no browser needed):
// - MicRecorder lifecycle: deferred permission, hanging/rejected resume, close/unmount,
//   duplicate starts, setup failures, stale callbacks;
// - the WAV the client builds passes the server's check;
// - basket and cart helpers use validated server data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MicRecorder, encodeWav, bytesToBase64, downsample, type RecorderDeps, type RecorderState } from "../../../client/src/components/gmart-ai/useRecorder";
import { confirmPick, readyPicks, undecidedPicks, mergePicks, changeQuantity, removePick, picksTotal, historyForServer, cartLinesFrom, cartHasOtherShop, changedPrices } from "../../../client/src/components/gmart-ai/logic";
import { checkWav } from "../limits";
import type { GroceryProduct } from "@shared/schema";

// --- Fakes ----------------------------------------------------------------------------------
function deferred<T = void>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

class FakeTrack { stopped = false; stop() { this.stopped = true; } }
class FakeStream { tracks = [new FakeTrack()]; getTracks() { return this.tracks; } get live() { return this.tracks.some((t) => !t.stopped); } }
class FakeNode { onaudioprocess: any = null; connected = false; connect() { this.connected = true; } disconnect() { this.connected = false; } }
class FakeCtx {
  sampleRate = 48000; destination = {}; closed = false; node = new FakeNode();
  constructor(public resumeImpl: () => Promise<void> = async () => {}, public failOn: "source" | "processor" | null = null) {}
  resume() { return this.resumeImpl(); }
  close() { this.closed = true; return Promise.resolve(); }
  createMediaStreamSource() { if (this.failOn === "source") throw new Error("no source"); return { connect() {}, disconnect() {} }; }
  createScriptProcessor() { if (this.failOn === "processor") throw new Error("no processor"); return this.node; }
}

function harness(opts: { gum?: () => Promise<any>; ctx?: () => FakeCtx } = {}) {
  const streams: FakeStream[] = [];
  const ctxs: FakeCtx[] = [];
  let gumCalls = 0;
  const timers: (() => void)[] = [];
  let now = 0;
  const deps: RecorderDeps = {
    getUserMedia: () => {
      gumCalls++;
      return opts.gum ? opts.gum() : Promise.resolve(Object.assign(new FakeStream(), {})).then((s) => (streams.push(s), s));
    },
    createContext: () => {
      const c = opts.ctx ? opts.ctx() : new FakeCtx();
      ctxs.push(c);
      return c as any;
    },
    now: () => now,
    setTimer: (fn) => (timers.push(fn), timers.length),
    clearTimer: () => {},
  };
  const events = { states: [] as RecorderState[], errors: [] as string[], done: [] as string[], seconds: [] as number[] };
  const rec = new MicRecorder(deps, {
    onState: (s) => events.states.push(s),
    onSeconds: (s) => events.seconds.push(s),
    onError: (m) => events.errors.push(m),
    onDone: (w) => events.done.push(w),
  });
  return { rec, events, streams, ctxs, gumCalls: () => gumCalls, tick: (ms: number) => ((now += ms), timers.forEach((t) => t())) };
}

/** getUserMedia that waits until we answer, recording the stream it hands out. */
function deferredPermission() {
  const d = deferred<FakeStream>();
  const stream = new FakeStream();
  return { gum: () => d.promise, grant: () => d.resolve(stream), deny: () => d.reject(new Error("NotAllowed")), stream };
}

const feed = (ctx: FakeCtx, seconds: number) => {
  const samples = new Float32Array(Math.round(ctx.sampleRate * seconds)).fill(0.1);
  ctx.node.onaudioprocess?.({ inputBuffer: { getChannelData: () => samples } });
};

// --- Recorder lifecycle ---------------------------------------------------------------------
test("normal recording produces a WAV the server accepts", async () => {
  const h = harness();
  await h.rec.start();
  assert.equal(h.rec.current, "recording");
  feed(h.ctxs[0], 2);
  h.rec.stop();
  assert.equal(h.events.done.length, 1);
  const wav = Buffer.from(h.events.done[0], "base64");
  assert.equal(Math.round(checkWav(wav).seconds), 2);
  assert.ok(!h.streams[0].live && h.ctxs[0].closed);
});

test("permission answered after cancel (sheet closed): late stream is stopped, nothing submitted", async () => {
  const p = deferredPermission();
  const h = harness({ gum: p.gum });
  const started = h.rec.start();
  h.rec.cancel();
  p.grant();
  await started;
  assert.equal(p.stream.live, false);
  assert.equal(h.ctxs.length, 0);
  assert.deepEqual(h.events.done, []);
  assert.equal(h.rec.current, "idle");
  assert.ok(!h.events.states.includes("recording"));
});

test("permission answered after unmount (dispose): late stream stopped, no callbacks at all", async () => {
  const p = deferredPermission();
  const h = harness({ gum: p.gum });
  const started = h.rec.start();
  h.rec.dispose();
  const statesAtDispose = h.events.states.length;
  p.grant();
  await started;
  assert.equal(p.stream.live, false);
  assert.equal(h.events.states.length, statesAtDispose);
  assert.deepEqual(h.events.done, []);
  assert.deepEqual(h.events.errors, []);
});

test("permission denied after cancel shows no error", async () => {
  const p = deferredPermission();
  const h = harness({ gum: p.gum });
  const started = h.rec.start();
  h.rec.cancel();
  p.deny();
  await started;
  assert.deepEqual(h.events.errors, []);
});

test("permission denied normally shows the mic error", async () => {
  const p = deferredPermission();
  const h = harness({ gum: p.gum });
  const started = h.rec.start();
  p.deny();
  await started;
  assert.equal(h.rec.current, "error");
  assert.equal(h.events.errors.length, 1);
});

test("duplicate start while permission is pending asks only once", async () => {
  const p = deferredPermission();
  const h = harness({ gum: p.gum });
  const first = h.rec.start();
  await h.rec.start();
  await h.rec.start();
  assert.equal(h.gumCalls(), 1);
  p.grant();
  await first;
  assert.equal(h.rec.current, "recording");
  await h.rec.start();
  assert.equal(h.gumCalls(), 1, "no new start while recording");
  h.rec.cancel();
  assert.equal(p.stream.live, false);
});

test("resume() that never settles: cancel stops the mic and closes the context immediately", async () => {
  const stream = new FakeStream();
  const ctx = new FakeCtx(() => new Promise<void>(() => {})); // never resolves
  const h = harness({ gum: async () => stream, ctx: () => ctx });
  void h.rec.start();
  await flush();
  assert.equal(h.rec.current, "starting");
  assert.equal(stream.live, true);
  h.rec.cancel(); // sheet closed
  assert.equal(stream.live, false, "tracks stopped synchronously");
  assert.equal(ctx.closed, true, "context closed synchronously");
  assert.equal(h.rec.current, "idle");
});

test("resume() that never settles: unmount (dispose) stops the mic immediately", async () => {
  const stream = new FakeStream();
  const ctx = new FakeCtx(() => new Promise<void>(() => {}));
  const h = harness({ gum: async () => stream, ctx: () => ctx });
  void h.rec.start();
  await flush();
  h.rec.dispose();
  assert.equal(stream.live, false);
  assert.equal(ctx.closed, true);
});

test("stop() during a pending start cancels it and releases the mic", async () => {
  const stream = new FakeStream();
  const ctx = new FakeCtx(() => new Promise<void>(() => {}));
  const h = harness({ gum: async () => stream, ctx: () => ctx });
  void h.rec.start();
  await flush();
  h.rec.stop();
  assert.equal(stream.live, false);
  assert.deepEqual(h.events.done, []);
});

test("a late resume() of a cancelled start does not touch a newer start", async () => {
  const r1 = deferred();
  const s1 = new FakeStream(), s2 = new FakeStream();
  const c1 = new FakeCtx(() => r1.promise), c2 = new FakeCtx();
  const streams = [s1, s2], ctxs = [c1, c2];
  const h = harness({ gum: async () => streams.shift()!, ctx: () => ctxs.shift()! });
  const first = h.rec.start();
  await flush();
  h.rec.cancel();
  await h.rec.start(); // second start completes
  assert.equal(h.rec.current, "recording");
  r1.resolve(); // the first start's resume finally settles
  await first;
  assert.equal(s1.live, false);
  assert.equal(s2.live, true, "newer stream untouched");
  assert.equal(c2.closed, false, "newer context untouched");
  assert.equal(h.rec.current, "recording");
  h.rec.cancel();
  assert.equal(s2.live, false);
});

test("rejected resume() is a setup failure: mic released, error shown", async () => {
  const stream = new FakeStream();
  const ctx = new FakeCtx(() => Promise.reject(new Error("suspended")));
  const h = harness({ gum: async () => stream, ctx: () => ctx });
  await h.rec.start();
  assert.equal(h.rec.current, "error");
  assert.equal(h.events.errors.length, 1);
  assert.equal(stream.live, false);
  assert.equal(ctx.closed, true);
});

test("context creation throwing after the stream was acquired releases the stream", async () => {
  const stream = new FakeStream();
  const h = harness({ gum: async () => stream, ctx: () => { throw new Error("no audio"); } });
  await h.rec.start();
  assert.equal(h.rec.current, "error");
  assert.equal(stream.live, false);
});

test("node setup throwing releases stream and context", async () => {
  for (const failOn of ["source", "processor"] as const) {
    const stream = new FakeStream();
    const ctx = new FakeCtx(async () => {}, failOn);
    const h = harness({ gum: async () => stream, ctx: () => ctx });
    await h.rec.start();
    assert.equal(h.rec.current, "error");
    assert.equal(stream.live, false);
    assert.equal(ctx.closed, true);
  }
});

test("audio and timer callbacks after stop/cancel are ignored", async () => {
  const h = harness();
  await h.rec.start();
  const ctx = h.ctxs[0];
  const late = ctx.node.onaudioprocess;
  h.rec.cancel();
  late?.({ inputBuffer: { getChannelData: () => new Float32Array(48000) } });
  h.tick(31_000);
  assert.deepEqual(h.events.done, []);
});

test("recording auto-stops at 30 seconds and submits once", async () => {
  const h = harness();
  await h.rec.start();
  feed(h.ctxs[0], 31);
  h.tick(30_000);
  assert.equal(h.events.done.length, 1);
  const wav = Buffer.from(h.events.done[0], "base64");
  assert.ok(checkWav(wav).seconds <= 30);
  h.tick(1000);
  assert.equal(h.events.done.length, 1);
});

test("too-short recordings are not submitted", async () => {
  const h = harness();
  await h.rec.start();
  feed(h.ctxs[0], 0.1);
  h.rec.stop();
  assert.deepEqual(h.events.done, []);
  assert.equal(h.rec.current, "error");
});

test("downsample and base64 helpers", () => {
  assert.equal(downsample(new Float32Array(48000), 48000).length, 16000);
  const b = encodeWav(new Float32Array(16000));
  assert.equal(Buffer.from(bytesToBase64(b), "base64").length, b.length);
});

// --- Basket and cart helpers ----------------------------------------------------------------
const P = (id: string, price: string, providerId = "gmart"): GroceryProduct =>
  ({ id, name: `N ${id}`, price, mrp: price, providerId, imageUrl: null, inStock: true } as unknown as GroceryProduct);

test("basket: merge, quantity bounds, remove, total", () => {
  let picks = mergePicks({}, [{ product: P("a", "48"), quantity: 1, alternativeFor: null }, { product: P("b", "14"), quantity: 2, alternativeFor: null }]);
  picks = mergePicks(picks, [{ product: P("a", "48"), quantity: 3, alternativeFor: null }]);
  assert.equal(picks.a.quantity, 3);
  assert.equal(changeQuantity(picks, "a", 100).a.quantity, 20);
  assert.equal(changeQuantity(picks, "a", -100).a.quantity, 1);
  assert.equal(picksTotal(picks), 48 * 3 + 14 * 2);
  assert.deepEqual(Object.keys(removePick(picks, "a")), ["b"]);
});

test("history sent to the server: last 10 non-empty turns, 1,000 characters each", () => {
  const turns = Array.from({ length: 14 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", text: i === 13 ? "x".repeat(3000) : `t${i}` }));
  const h = historyForServer([...turns, { role: "user", text: "   " }]);
  assert.equal(h.length, 10);
  assert.equal(h[h.length - 1].text.length, 1000);
});

test("cart lines come only from the validation: its provider, prices and quantities", () => {
  const lines = cartLinesFrom({
    providerId: "gmart",
    items: [
      { product: P("a", "52"), quantity: 2 },
      { product: P("x", "1", "other-shop"), quantity: 1 }, // never added: not the validated provider
      { product: P("z", "0"), quantity: 1 }, // never added: no valid price
      { product: P("b", "14"), quantity: 99 },
    ],
    removed: ["c"],
  });
  assert.deepEqual(lines.map((l) => [l.id, l.price, l.quantity, l.providerId]), [["a", 52, 2, "gmart"], ["b", 14, 20, "gmart"]]);
  const picks = mergePicks({}, [{ product: P("a", "48"), quantity: 2, alternativeFor: null }, { product: P("b", "14"), quantity: 1, alternativeFor: null }]);
  assert.deepEqual(changedPrices(picks, lines), ["a"]);
  assert.equal(cartHasOtherShop([{ providerId: "restaurant-1" }], "gmart"), true);
  assert.equal(cartHasOtherShop([{ providerId: "gmart" }, {}], "gmart"), false);
});

test("a product with an unconfirmed size stays out of the total and cart until selected", () => {
  let picks = mergePicks({}, [
    { product: P("a", "70"), quantity: 1, alternativeFor: null, sizeCheck: false },
    { product: P("tin", "3275"), quantity: 1, alternativeFor: null, sizeCheck: true },
  ]);
  assert.equal(picksTotal(picks), 70);
  assert.deepEqual(readyPicks(picks).map((p) => p.product.id), ["a"]);
  assert.deepEqual(Object.keys(undecidedPicks(picks)), ["tin"]);
  picks = confirmPick(picks, "tin");
  assert.equal(picksTotal(picks), 3345);
});
