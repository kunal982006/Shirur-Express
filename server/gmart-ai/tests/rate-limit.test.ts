// Rate limiter and G-Mart front-door tests: the 31st request, aliases sharing a bucket,
// unknown paths creating no bucket, expiry, the key cap, and churn against an exhausted key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rateLimit, type RateLimitStore } from "../../rate-limit";
import { gmartAiEndpoint, gmartAiGuard, GMART_AI_MAX_REQUESTS, GMART_AI_WINDOW_MS } from "../http-guard";

function fakeReq(path: string, ip = "1.2.3.4", method = "POST"): any {
  return { path, ip, method, headers: {}, on() {}, once() {}, emit() {}, removeListener() {} };
}
function fakeRes(): any {
  const r: any = { statusCode: 200, headers: {} as Record<string, unknown>, body: undefined };
  r.setHeader = (k: string, v: unknown) => (r.headers[k] = v);
  r.status = (c: number) => ((r.statusCode = c), r);
  r.json = (b: unknown) => ((r.body = b), r);
  return r;
}
/** Runs one middleware; returns "next" if it passed the request on, else the status code. */
function run(mw: any, req: any): "next" | number {
  const res = fakeRes();
  let passed = false;
  mw(req, res, () => (passed = true));
  return passed ? "next" : res.statusCode;
}

test("existing default behaviour: key is path and IP, the 31st request in the window is 429", () => {
  const store: RateLimitStore = new Map();
  const mw = rateLimit(60_000, 30, { store, now: () => 1000 });
  for (let i = 0; i < 30; i++) assert.equal(run(mw, fakeReq("/x")), "next");
  assert.equal(run(mw, fakeReq("/x")), 429);
  assert.equal(run(mw, fakeReq("/x", "5.6.7.8")), "next"); // other IP
  assert.equal(run(mw, fakeReq("/y")), "next"); // other path
  assert.deepEqual(Array.from(store.keys()).sort(), ["/x:1.2.3.4", "/x:5.6.7.8", "/y:1.2.3.4"]);
});

test("a bucket expires after its window", () => {
  let now = 0;
  const mw = rateLimit(1000, 1, { store: new Map(), now: () => now });
  assert.equal(run(mw, fakeReq("/x")), "next");
  assert.equal(run(mw, fakeReq("/x")), 429);
  now = 1000;
  assert.equal(run(mw, fakeReq("/x")), "next");
});

test("at the key cap, new keys are refused and live buckets are kept", () => {
  const store: RateLimitStore = new Map();
  let now = 0;
  const mw = rateLimit(1000, 5, { store, maxKeys: 3, now: () => now });
  assert.equal(run(mw, fakeReq("/a")), "next");
  assert.equal(run(mw, fakeReq("/b")), "next");
  assert.equal(run(mw, fakeReq("/c")), "next");
  const res = fakeRes();
  mw(fakeReq("/d"), res, () => assert.fail("must not pass"));
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers["Retry-After"]) >= 1);
  assert.equal(store.size, 3);
  assert.ok(!store.has("/d:1.2.3.4"));
  // Existing keys still work while full.
  assert.equal(run(mw, fakeReq("/a")), "next");
  // After expiry, the sweep makes room again.
  now = 1000;
  assert.equal(run(mw, fakeReq("/d")), "next");
  assert.equal(store.size, 1);
});

test("churning many new keys cannot reset an exhausted client's count", () => {
  const store: RateLimitStore = new Map();
  const mw = rateLimit(60_000, 2, { store, maxKeys: 10, now: () => 5 });
  run(mw, fakeReq("/x", "victim"));
  run(mw, fakeReq("/x", "victim"));
  assert.equal(run(mw, fakeReq("/x", "victim")), 429);
  for (let i = 0; i < 100; i++) run(mw, fakeReq("/x", `churn-${i}`)); // fills to the cap, then refused
  assert.ok(store.size <= 10);
  assert.equal(store.get("/x:victim")!.count, 2);
  assert.equal(run(mw, fakeReq("/x", "victim")), 429);
});

test("G-Mart endpoint names: case and trailing-slash aliases map to one endpoint", () => {
  for (const p of ["/chat", "/CHAT", "/Chat/", "/chat//"]) assert.equal(gmartAiEndpoint(p), "chat");
  assert.equal(gmartAiEndpoint("/Validate-Cart/"), "validate-cart");
  for (const p of ["/", "/chatx", "/chat/x", "/status", "//chat", "/%63hat", "/../chat"]) assert.equal(gmartAiEndpoint(p), null);
});

test("G-Mart guard: aliases share one bucket; the 31st request is 429", () => {
  const store: RateLimitStore = new Map();
  const [front] = gmartAiGuard({ store, now: () => 0 });
  const spellings = ["/chat", "/CHAT", "/chat/", "/Chat"];
  for (let i = 0; i < GMART_AI_MAX_REQUESTS; i++) assert.equal(run(front, fakeReq(spellings[i % 4])), "next");
  assert.equal(run(front, fakeReq("/cHaT/")), 429);
  assert.deepEqual(Array.from(store.keys()), ["chat:1.2.3.4"]);
  // Other endpoints have their own bucket.
  assert.equal(run(front, fakeReq("/speak")), "next");
});

test("G-Mart guard: unknown POST paths get 404 and create no bucket; GET passes untouched", () => {
  const store: RateLimitStore = new Map();
  const [front] = gmartAiGuard({ store, now: () => 0 });
  for (let i = 0; i < 1000; i++) assert.equal(run(front, fakeReq(`/random-${i}`)), 404);
  assert.equal(store.size, 0);
  assert.equal(run(front, fakeReq("/status", "1.2.3.4", "GET")), "next");
  assert.equal(run(front, fakeReq("/anything", "1.2.3.4", "OPTIONS")), "next");
  assert.equal(store.size, 0);
});

test("G-Mart guard: window is 10 minutes", () => {
  let now = 0;
  const [front] = gmartAiGuard({ store: new Map(), now: () => now });
  for (let i = 0; i < GMART_AI_MAX_REQUESTS; i++) run(front, fakeReq("/chat"));
  assert.equal(run(front, fakeReq("/chat")), 429);
  now = GMART_AI_WINDOW_MS;
  assert.equal(run(front, fakeReq("/chat")), "next");
});
