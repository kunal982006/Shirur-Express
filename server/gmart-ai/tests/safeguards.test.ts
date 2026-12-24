// Safeguard tests: G-Mart identity (fail closed), speech tokens (tampering, expiry, keys),
// upstream errors carrying no content, TTS caching only fixed phrases, input limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickGmartProvider, gmartOpen, type ProviderRow } from "../validate";
import { sealSpeech, openSpeech, speechKey, SPEECH_TOKEN_TTL_MS } from "../speech-token";
import { speak, transcribe, GoogleApiError, cachedPhraseCount } from "../google-speech";
import { callGemini, GeminiError, geminiUrl, runShopkeeper } from "../shopkeeper";
import { GREETING } from "../templates";
import { checkWav, checkImage, cleanHistory, decodeBase64, InputError, MAX_TURNS } from "../limits";

const SENTINEL = "SENTINEL-CUSTOMER-sakhar-9876543210";
const STRONG = "x".repeat(40);

// --- G-Mart identity ----------------------------------------------------------------------
const row = (id: string, businessName: string, isAvailable: boolean | null = true): ProviderRow => ({ id, businessName, isAvailable });

test("G-Mart: the only grocery provider is G-Mart", () => {
  const p = pickGmartProvider([row("a", "grocery")]);
  assert.ok(p.ok && p.provider.id === "a");
});

test("G-Mart: several grocery providers need exactly one named G-Mart, else fail closed", () => {
  const p = pickGmartProvider([row("a", "Other Kirana"), row("b", "G-Mart Shirur")]);
  assert.ok(p.ok && p.provider.id === "b");
  for (const name of ["GMart", "G Mart", "g.mart"]) assert.ok(pickGmartProvider([row("a", "x"), row("b", name)]).ok);
  assert.deepEqual(pickGmartProvider([row("a", "Kirana"), row("b", "Mart")]), { ok: false, reason: "ambiguous" });
  assert.deepEqual(pickGmartProvider([row("a", "G-Mart 1"), row("b", "G-Mart 2")]), { ok: false, reason: "ambiguous" });
  assert.deepEqual(pickGmartProvider([row("a", "Big-Mart"), row("b", "Smart Shop")]), { ok: false, reason: "ambiguous" });
  assert.deepEqual(pickGmartProvider([]), { ok: false, reason: "none" });
});

test("G-Mart: a pinned GMART_PROVIDER_ID must be one of the grocery providers", () => {
  const rows = [row("a", "G-Mart"), row("b", "Other")];
  const p = pickGmartProvider(rows, "b");
  assert.ok(p.ok && p.provider.id === "b");
  assert.deepEqual(pickGmartProvider(rows, "not-grocery"), { ok: false, reason: "pinned_missing" });
});

test("G-Mart: open only when grocery is on and the store is available now", () => {
  assert.equal(gmartOpen(pickGmartProvider([row("a", "g")]), true), true);
  assert.equal(gmartOpen(pickGmartProvider([row("a", "g", false)]), true), false);
  assert.equal(gmartOpen(pickGmartProvider([row("a", "g", null)]), true), false);
  assert.equal(gmartOpen(pickGmartProvider([row("a", "g")]), false), false);
  assert.equal(gmartOpen({ ok: false, reason: "ambiguous" }, true), false);
});

// --- Speech tokens --------------------------------------------------------------------------
test("speech token: round trip; tampering, wrong key, expiry and junk are rejected", () => {
  const key = speechKey({ SESSION_SECRET: STRONG, NODE_ENV: "production" })!;
  const t = sealSpeech("हे सामान तयार आहे: Sugar (48 रुपये 1 नग).", "mr", key, 1000);
  assert.deepEqual(openSpeech(t, key, 1000), { speech: "हे सामान तयार आहे: Sugar (48 रुपये 1 नग).", language: "mr" });
  assert.ok(!t.includes("Sugar"), "speech text is encrypted, not readable in the token");

  const [iv, tag, body] = t.split(".");
  const flip = (s: string) => (s[0] === "A" ? "B" : "A") + s.slice(1);
  assert.equal(openSpeech([iv, tag, flip(body)].join("."), key, 1000), null);
  assert.equal(openSpeech([iv, flip(tag), body].join("."), key, 1000), null);
  assert.equal(openSpeech([flip(iv), tag, body].join("."), key, 1000), null);
  const other = speechKey({ SESSION_SECRET: "y".repeat(40), NODE_ENV: "production" })!;
  assert.equal(openSpeech(t, other, 1000), null);
  assert.equal(openSpeech(t, key, 1000 + SPEECH_TOKEN_TTL_MS + 1), null);
  for (const junk of [undefined, 42, "", "a.b", "a.b.c", "x".repeat(5000), "हे.सामान.तयार"]) assert.equal(openSpeech(junk, key), null);
});

test("speech token key: same SESSION_SECRET works on every instance; weak/missing fails closed in production", () => {
  const a = speechKey({ SESSION_SECRET: STRONG, NODE_ENV: "production" })!;
  const b = speechKey({ SESSION_SECRET: STRONG, NODE_ENV: "production" })!;
  assert.deepEqual(a, b);
  assert.equal(speechKey({ NODE_ENV: "production" }), null);
  assert.equal(speechKey({ SESSION_SECRET: "short", NODE_ENV: "production" }), null);
  assert.ok(speechKey({ NODE_ENV: "development" })); // random per-process key in development
});

// --- Upstream calls: key in header only, errors carry no content, no reply caching -----------
type Captured = { url: string; init: any };
async function withFetch(handler: (c: Captured) => Response, fn: (calls: Captured[]) => Promise<void>) {
  const original = globalThis.fetch;
  const calls: Captured[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    const c = { url: String(url), init };
    calls.push(c);
    return handler(c);
  }) as any;
  try {
    await fn(calls);
  } finally {
    globalThis.fetch = original;
  }
}
const echoError = (status: number) => () =>
  new Response(JSON.stringify({ error: { code: status, status: "INVALID_ARGUMENT", message: `Bad request: '${SENTINEL}' with key AIzaSECRETKEY` } }), { status });

test("upstream errors keep only status and code word, never the body (STT, TTS, Gemini)", async () => {
  process.env.GOOGLE_CLOUD_API_KEY = "AIzaSECRETKEY";
  await withFetch(echoError(400), async () => {
    for (const run of [
      () => transcribe(Buffer.alloc(100)),
      () => speak(SENTINEL, "mr"),
      () => callGemini([{ role: "user", parts: [{ text: SENTINEL }] }]),
    ]) {
      await assert.rejects(run, (e: any) => {
        assert.ok(e instanceof GoogleApiError || e instanceof GeminiError);
        assert.equal(e.status, 400);
        assert.ok(!String(e.message).includes(SENTINEL) && !String(e.message).includes("AIza"), e.message);
        assert.match(e.message, /^(STT|TTS|Gemini) 400 INVALID_ARGUMENT$/);
        return true;
      });
    }
  });
  // A non-JSON error body gives no code at all.
  await withFetch(() => new Response(`<html>${SENTINEL}</html>`, { status: 500 }), async () => {
    await assert.rejects(() => speak("x", "en"), (e: any) => e.message === "TTS 500");
  });
});

test("API key is sent in the x-goog-api-key header, never in the URL", async () => {
  process.env.GOOGLE_CLOUD_API_KEY = "AIzaSECRETKEY";
  await withFetch(() => new Response(JSON.stringify({ audioContent: Buffer.from("mp3").toString("base64"), results: [] })), async (calls) => {
    await speak("Ready for you: Salt (10 rupees quantity 1).", "en");
    await transcribe(Buffer.alloc(100));
    for (const c of calls) {
      assert.ok(!c.url.includes("AIza") && !c.url.includes("key="), c.url);
      assert.equal(c.init.headers["x-goog-api-key"], "AIzaSECRETKEY");
    }
  });
});

test("TTS caches only the fixed greetings, never customer replies", async () => {
  process.env.GOOGLE_CLOUD_API_KEY = "k";
  await withFetch(() => new Response(JSON.stringify({ audioContent: Buffer.from("mp3").toString("base64") })), async (calls) => {
    const before = cachedPhraseCount();
    await speak(`Reply with ${SENTINEL}`, "en");
    await speak(`Reply with ${SENTINEL}`, "en");
    assert.equal(calls.length, 2, "customer replies are synthesized each time");
    assert.equal(cachedPhraseCount(), before);
    await speak(GREETING.mr, "mr");
    await speak(GREETING.mr, "mr");
    assert.equal(calls.length, 3, "the greeting is cached after the first call");
    assert.equal(cachedPhraseCount(), before + 1);
  });
});

// --- Input limits ---------------------------------------------------------------------------
function wav(seconds: number, rate = 16000, channels = 1): Buffer {
  const data = Math.round(seconds * rate * 2 * channels);
  const b = Buffer.alloc(44 + data);
  b.write("RIFF", 0, "ascii"); b.writeUInt32LE(36 + data, 4); b.write("WAVE", 8, "ascii");
  b.write("fmt ", 12, "ascii"); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2 * channels, 28); b.writeUInt16LE(2 * channels, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36, "ascii"); b.writeUInt32LE(data, 40);
  return b;
}

test("audio: 16 kHz mono 16-bit WAV up to 30 seconds only", () => {
  assert.equal(Math.round(checkWav(wav(3)).seconds), 3);
  assert.ok(checkWav(wav(30)));
  assert.throws(() => checkWav(wav(31)), InputError);
  assert.throws(() => checkWav(wav(2, 44100)), InputError);
  assert.throws(() => checkWav(wav(2, 16000, 2)), InputError);
  assert.throws(() => checkWav(Buffer.from("not a wav at all, just text.................................")), InputError);
  assert.throws(() => checkWav(wav(0.05)), InputError);
});

test("photo: JPEG/PNG/WebP whose bytes match the type, at most 5 MB", () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(100)]);
  const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(100)]);
  assert.equal(checkImage(jpeg, "image/jpeg"), "image/jpeg");
  assert.equal(checkImage(png, "image/png"), "image/png");
  assert.throws(() => checkImage(png, "image/jpeg"), InputError);
  assert.throws(() => checkImage(jpeg, "image/gif"), InputError);
  assert.throws(() => checkImage(Buffer.concat([jpeg, Buffer.alloc(5 * 1024 * 1024)]), "image/jpeg"), InputError);
  assert.throws(() => decodeBase64("not base64 !!!", "Photo"), InputError);
  assert.equal(decodeBase64("data:image/jpeg;base64,/9j/", "Photo")[0], 0xff);
});

test("conversation: last 10 turns, 1,000 characters each, starting with the customer", () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `t${i}` }));
  const turns = cleanHistory(many);
  assert.ok(turns.length <= MAX_TURNS && turns[0].role === "user");
  assert.equal(cleanHistory([{ role: "user", text: "a".repeat(5000) }])[0].text.length, 1000);
  assert.deepEqual(cleanHistory([{ role: "system", text: "x" }, { role: "user", text: " hi " }, { role: "user", text: 5 }]), [{ role: "user", text: "hi" }]);
  assert.throws(() => cleanHistory("nope"), InputError);
});

test("chat uses Agent Platform by default; GMART_AI_BACKEND=gemini-api selects the Gemini API", () => {
  const saved = { b: process.env.GMART_AI_BACKEND, m: process.env.GMART_AI_MODEL };
  delete process.env.GMART_AI_BACKEND;
  process.env.GMART_AI_MODEL = "some-model";
  try {
    assert.equal(geminiUrl(), "https://aiplatform.googleapis.com/v1/publishers/google/models/some-model:generateContent");
    process.env.GMART_AI_BACKEND = "gemini-api";
    assert.equal(geminiUrl(), "https://generativelanguage.googleapis.com/v1beta/models/some-model:generateContent");
  } finally {
    if (saved.b === undefined) delete process.env.GMART_AI_BACKEND; else process.env.GMART_AI_BACKEND = saved.b;
    if (saved.m === undefined) delete process.env.GMART_AI_MODEL; else process.env.GMART_AI_MODEL = saved.m;
  }
});

test("function call ids are sent back with their answers", async () => {
  const seen: any[] = [];
  const call = (functionCall: any) => ({ candidates: [{ content: { role: "model", parts: [functionCall] } }] });
  const turns = [
    { candidates: [{ content: { role: "model", parts: [
      { functionCall: { id: "c1", name: "search_products", args: { query: "sakhar" } } },
      { functionCall: { name: "search_products", args: { query: "maggi" } } },
    ] } }] },
    call({ functionCall: { name: "propose_cart", args: { kind: "clarify", items: [], not_found: [], language: "mr" } } }),
  ];
  await runShopkeeper("g", [{ role: "user", parts: [{ text: "sakhar ani maggi" }] }], {
    callModel: async (c) => { seen.push(c.slice()); return turns.shift(); },
    search: async () => [],
    loadProducts: async () => new Map(),
  });
  const answers = seen[1][seen[1].length - 1].parts.map((p: any) => p.functionResponse);
  assert.equal(answers[0].id, "c1");
  assert.ok(!("id" in answers[1]));
});
