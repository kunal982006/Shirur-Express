// End-to-end HTTP tests for /api/gmart-ai with a real Express server (no database, no Google):
// status flags, fail-closed G-Mart checks, server-only speech, cart validation, the 31st
// request, and the privacy boundary (malformed/oversized bodies, injected errors, upstream
// errors) with every console line captured and searched for a customer sentinel.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "net";
import { format } from "util";
import type { GroceryProduct } from "@shared/schema";
import { gmartAiGuard } from "../http-guard";
import { registerGmartAiRoutes } from "../routes";
import { filterValidProducts, type GmartPick } from "../validate";
import type { Content } from "../shopkeeper";

const SENTINEL = "SENTINEL-CUSTOMER-sakhar-9876543210";
const GMART = "gmart-1";

function product(id: string, name: string, price: string, extra: Partial<GroceryProduct> = {}): GroceryProduct {
  return {
    id, providerId: GMART, name, description: null, category: "Grocery", brand: null, price, mrp: price,
    weight: null, unit: null, inStock: true, stockQuantity: 5, imageUrl: null, createdAt: new Date(0), updatedAt: new Date(0), ...extra,
  } as GroceryProduct;
}

// Mutable world the routes see.
let pick: GmartPick;
let groceryEnabled: boolean;
let dbRows: GroceryProduct[];
let modelTurns: any[];
let searchImpl: (q: string) => Promise<GroceryProduct[]>;
let onModelCall: () => void;
let globalHandlerHits: number;
let logs: string[];

const SUGAR = product("p-sugar", "Madhur Sugar 1kg", "48");
const MAGGI = product("p-maggi", "Maggi Noodles 70g", "14");

let base = "";
let server: any;
const realFetch = globalThis.fetch;
let ttsTexts: string[] = [];
let upstream: (url: string, body: any) => Response;

before(async () => {
  process.env.GEMINI_API_KEY = "test-key";
  process.env.GOOGLE_CLOUD_API_KEY = "test-google-key";
  process.env.SESSION_SECRET = "s".repeat(48);
  process.env.NODE_ENV = "production";

  const app = express();
  app.use("/api/gmart-ai", ...gmartAiGuard());
  app.use(express.json()); // the app-wide parser, as in server/index.ts
  registerGmartAiRoutes(app, {
    isGroceryEnabled: () => groceryEnabled,
    currentGmart: async () => pick,
    loadProducts: async (providerId, ids) => filterValidProducts(providerId, dbRows.filter((r) => ids.includes(r.id))),
    shopkeeper: {
      callModel: async (_c: Content[]) => {
        onModelCall();
        return modelTurns.shift();
      },
      search: async (_p, q) => searchImpl(q),
    },
  });
  // Stand-in for the app-wide error handler in server/index.ts, which logs whole errors.
  app.use((err: any, _req: any, res: any, _next: any) => {
    globalHandlerHits += 1;
    console.error(err);
    res.status(500).json({ message: err.message });
  });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // Google calls made by the server go to this stub; calls to our test server go through.
  globalThis.fetch = (async (url: any, init: any) => {
    const u = String(url);
    if (u.startsWith(base)) return realFetch(url, init);
    const body = init?.body ? JSON.parse(init.body) : null;
    if (u.includes("texttospeech")) ttsTexts.push(body.input.text);
    return upstream(u, body);
  }) as any;

  for (const level of ["log", "error", "warn", "info"] as const) {
    const orig = console[level].bind(console);
    (console as any)[level] = (...args: any[]) => {
      logs.push(format(...args));
      if (process.env.GMART_TEST_VERBOSE) orig(...args);
    };
  }
});

after(() => {
  globalThis.fetch = realFetch;
  server?.close();
});

beforeEach(() => {
  pick = { ok: true, provider: { id: GMART, businessName: "G-Mart", isAvailable: true } };
  groceryEnabled = true;
  dbRows = [SUGAR, MAGGI];
  searchImpl = async (q) => [SUGAR, MAGGI].filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  onModelCall = () => {};
  modelTurns = [];
  globalHandlerHits = 0;
  logs = [];
  ttsTexts = [];
  upstream = () => new Response(JSON.stringify({ audioContent: Buffer.from("mp3").toString("base64"), results: [{ alternatives: [{ transcript: "ek kilo sakhar" }], languageCode: "mr-in" }] }));
  process.env.SESSION_SECRET = "s".repeat(48);
  delete process.env.GMART_AI_ENABLED;
});

/** POST JSON to the test server. */
async function post(path: string, body: unknown, raw?: string, headers: Record<string, string> = {}) {
  const r = await realFetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: raw ?? JSON.stringify(body),
  });
  const text = await r.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, type: r.headers.get("content-type") || "" };
}

const turn = (...parts: any[]) => ({ candidates: [{ content: { role: "model", parts } }] });
const fc = (name: string, args: any) => ({ functionCall: { name, args } });
const sugarAndMaggi = () => [
  turn(fc("search_products", { query: "sugar" }), fc("search_products", { query: "maggi" })),
  turn(fc("propose_cart", { kind: "items", language: "mr", not_found: [], items: [{ product_id: "p-sugar", quantity: 1 }, { product_id: "p-maggi", quantity: 2 }] })),
];
const noSentinel = () => {
  const hit = logs.find((l) => l.includes(SENTINEL));
  assert.equal(hit, undefined, `customer content was logged: ${hit}`);
};

test("status reflects env: keys, kill switch, and production speech-token signing", async () => {
  const status = async () => (await realFetch(base + "/api/gmart-ai/status")).json();
  assert.deepEqual(await status(), { enabled: true, chat: true, voiceIn: true, voiceOut: true });
  process.env.SESSION_SECRET = "";
  assert.deepEqual(await status(), { enabled: true, chat: true, voiceIn: true, voiceOut: false });
  process.env.SESSION_SECRET = "too-short";
  assert.equal((await status()).voiceOut, false);
  process.env.GMART_AI_ENABLED = "false";
  assert.deepEqual(await status(), { enabled: false, chat: false, voiceIn: false, voiceOut: false });
  assert.equal((await post("/api/gmart-ai/chat", { messages: [{ role: "user", text: "sakhar" }] })).status, 404);
});

test("chat: DB products and prices; reply and spoken text agree; no speech text in the response", async () => {
  modelTurns = sugarAndMaggi();
  const r = await post("/api/gmart-ai/chat", { messages: [{ role: "user", text: `1 kilo sakhar ani 2 Maggi ${SENTINEL}` }] });
  assert.equal(r.status, 200);
  assert.equal(r.json.providerId, GMART);
  assert.deepEqual(r.json.items.map((i: any) => [i.product.id, i.product.price, i.quantity]), [["p-sugar", "48", 1], ["p-maggi", "14", 2]]);
  assert.match(r.json.reply, /Madhur Sugar 1kg \(₹48 × 1\), Maggi Noodles 70g \(₹14 × 2\)\. एकूण ₹76\./);
  assert.equal(r.json.speech, undefined);
  assert.equal(typeof r.json.speechToken, "string");
  assert.ok(!r.json.speechToken.includes("Sugar"));

  const s = await post("/api/gmart-ai/speak", { speechToken: r.json.speechToken });
  assert.equal(s.status, 200);
  assert.match(s.type, /audio\/mpeg/);
  assert.equal(ttsTexts.length, 1);
  const shown = Array.from((r.json.reply as string).matchAll(/₹(\d+)/g)).map((m) => m[1]);
  const spoken = Array.from(ttsTexts[0].matchAll(/(\d+) रुपये/g)).map((m) => m[1]);
  assert.deepEqual(spoken, shown);
  assert.deepEqual(shown, ["48", "14", "76"]);
  noSentinel();
});

test("speak: only server-sealed text; tampered tokens and client text are refused", async () => {
  modelTurns = sugarAndMaggi();
  const { json } = await post("/api/gmart-ai/chat", { messages: [{ role: "user", text: "sakhar ani maggi" }] });
  const [iv, tag, body] = json.speechToken.split(".");
  const tampered = [iv, tag, (body[0] === "A" ? "B" : "A") + body.slice(1)].join(".");
  assert.equal((await post("/api/gmart-ai/speak", { speechToken: tampered })).status, 400);
  assert.equal((await post("/api/gmart-ai/speak", { text: "Sugar is Rs 1 today" })).status, 400);
  assert.equal((await post("/api/gmart-ai/speak", { speechToken: json.speechToken, text: "Rs 1" })).status, 200);
  assert.ok(!ttsTexts.some((t) => t.includes("Rs 1")));
  // A token from a server with another SESSION_SECRET is refused.
  process.env.SESSION_SECRET = "z".repeat(48);
  assert.equal((await post("/api/gmart-ai/speak", { speechToken: json.speechToken })).status, 400);
  process.env.SESSION_SECRET = "s".repeat(48);
  assert.equal((await post("/api/gmart-ai/speak", { greeting: "mr" })).status, 200);
  // Weak secret in production: voice replies are off.
  process.env.SESSION_SECRET = "short";
  assert.equal((await post("/api/gmart-ai/speak", { speechToken: json.speechToken })).status, 404);
});

test("chat fails closed when G-Mart cannot be identified or is closed", async () => {
  const msg = { messages: [{ role: "user", text: "sakhar" }] };
  pick = { ok: false, reason: "ambiguous" };
  assert.equal((await post("/api/gmart-ai/chat", msg)).status, 503);
  pick = { ok: true, provider: { id: GMART, businessName: "G-Mart", isAvailable: false } };
  assert.equal((await post("/api/gmart-ai/chat", msg)).status, 503);
  pick = { ok: true, provider: { id: GMART, businessName: "G-Mart", isAvailable: true } };
  groceryEnabled = false;
  assert.equal((await post("/api/gmart-ai/chat", msg)).status, 503);
});

test("chat: G-Mart closing while the model works gives 503, not products", async () => {
  modelTurns = sugarAndMaggi();
  onModelCall = () => (groceryEnabled = false);
  const r = await post("/api/gmart-ai/chat", { messages: [{ role: "user", text: "sakhar ani maggi" }] });
  assert.equal(r.status, 503);
  assert.equal(r.json.items, undefined);
});

test("chat: stock and provider changes before the answer remove products", async () => {
  modelTurns = sugarAndMaggi();
  dbRows = [{ ...SUGAR, inStock: false }, { ...MAGGI, providerId: "elsewhere" }];
  const r = await post("/api/gmart-ai/chat", { messages: [{ role: "user", text: "sakhar ani maggi" }] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.items, []);
  assert.match(r.json.reply, /2 वस्तू मिळाल्या नाहीत/);
});

test("validate-cart: fresh price and stock; removed items listed; closed store refused", async () => {
  dbRows = [product("p-sugar", "Madhur Sugar 1kg", "50", { mrp: "52" }), { ...MAGGI, inStock: false }];
  const r = await post("/api/gmart-ai/validate-cart", { items: [{ id: "p-sugar", quantity: 99 }, { id: "p-maggi", quantity: 1 }, { id: "invented", quantity: 1 }] });
  assert.equal(r.status, 200);
  assert.equal(r.json.providerId, GMART);
  assert.deepEqual(r.json.items.map((i: any) => [i.product.id, i.product.price, i.quantity]), [["p-sugar", "52", 20]]);
  assert.deepEqual(r.json.removed, ["p-maggi", "invented"]);
  assert.equal((await post("/api/gmart-ai/validate-cart", { items: Array.from({ length: 41 }, (_, i) => ({ id: `x${i}`, quantity: 1 })) })).status, 400);
  pick = { ok: false, reason: "ambiguous" };
  assert.equal((await post("/api/gmart-ai/validate-cart", { items: [{ id: "p-sugar", quantity: 1 }] })).status, 503);
});

test("malformed JSON: 400 with a fixed message; nothing logged; app handler not reached", async () => {
  for (const path of ["/api/gmart-ai/chat", "/api/gmart-ai/CHAT/", "/api/gmart-ai/speak"]) {
    const r = await post(path, null, `{"messages":[{"role":"user","text":"${SENTINEL}"`);
    assert.equal(r.status, 400);
    assert.deepEqual(r.json, { message: "Invalid request." });
    assert.ok(!r.text.includes(SENTINEL));
  }
  assert.equal(globalHandlerHits, 0);
  noSentinel();
});

test("oversized body: 413 with a fixed message; nothing logged; app handler not reached", async () => {
  const big = JSON.stringify({ messages: [{ role: "user", text: SENTINEL + "x".repeat(9 * 1024 * 1024) }] });
  const r = await post("/api/gmart-ai/chat", null, big);
  assert.equal(r.status, 413);
  assert.deepEqual(r.json, { message: "Request is too large." });
  assert.equal(globalHandlerHits, 0);
  noSentinel();
});

test("unsupported charset: 415 with a fixed message", async () => {
  const r = await post("/api/gmart-ai/chat", null, `{"x":"${SENTINEL}"}`, { "Content-Type": "application/json; charset=klingon" });
  assert.equal(r.status, 415);
  assert.ok(!r.text.includes(SENTINEL));
  noSentinel();
});

test("injected generic error with customer text: 500 generic, only a fixed code is logged", async () => {
  modelTurns = [turn(fc("search_products", { query: "sakhar" }))];
  searchImpl = async () => {
    throw new Error(`db failed for query ${SENTINEL}`);
  };
  const r = await post("/api/gmart-ai/chat", { messages: [{ role: "user", text: SENTINEL }] });
  assert.equal(r.status, 500);
  assert.ok(!r.text.includes(SENTINEL));
  assert.ok(logs.some((l) => l.includes("[gmart-ai] chat failed: unexpected_error")));
  assert.equal(globalHandlerHits, 0);
  noSentinel();
});

test("upstream error echoing customer text: 503, logs keep only status and code", async () => {
  upstream = () => new Response(JSON.stringify({ error: { status: "INVALID_ARGUMENT", message: `bad: ${SENTINEL}` } }), { status: 400 });
  const wav = Buffer.alloc(44 + 32000);
  wav.write("RIFF", 0, "ascii"); wav.write("WAVE", 8, "ascii"); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt16LE(16, 34);
  const r = await post("/api/gmart-ai/transcribe", { audioBase64: wav.toString("base64") });
  assert.equal(r.status, 503);
  assert.ok(logs.some((l) => l === "[gmart-ai] transcribe failed: STT 400 INVALID_ARGUMENT"));
  noSentinel();
});

test("unknown POST path: 404 before parsing; the 31st request to an endpoint is 429", async () => {
  assert.equal((await post("/api/gmart-ai/whatever", null, "{not json")).status, 404);
  // Fresh endpoint bucket: validate-cart with an empty list is a cheap 400 that still counts.
  let last = 0;
  for (let i = 0; i < 31; i++) last = (await post(i % 2 ? "/api/gmart-ai/Validate-Cart/" : "/api/gmart-ai/validate-cart", { items: [] })).status;
  assert.equal(last, 429);
});
