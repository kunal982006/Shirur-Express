// HTTP endpoints of the G-Mart AI shopkeeper (Phase 1):
//   GET  /api/gmart-ai/status         which parts are switched on (env vars only)
//   POST /api/gmart-ai/transcribe     WAV audio to text (Google Speech-to-Text)
//   POST /api/gmart-ai/chat           conversation (+ list photo) to products and a reply
//   POST /api/gmart-ai/speak          a server-written reply (sealed token) as MP3 (Google TTS)
//   POST /api/gmart-ai/validate-cart  fresh check of products just before "Add all to cart"
//
// The JSON body limit (8 MB) and the rate limit for /api/gmart-ai/ are set in server/index.ts,
// before the app-wide JSON parser. Nothing a customer sends (audio, photo, conversation) is
// stored or logged; only errors and token/character counts are logged.
import type { Express, Request, Response } from "express";
import { transcribe, speak, GoogleApiError } from "./google-speech";
import { runShopkeeper, callGemini, geminiKey, GeminiError, type Content, type ShopkeeperDeps } from "./shopkeeper";
import { InputError, decodeBase64, checkWav, checkImage, cleanHistory, clampQuantity, MAX_SPEAK_CHARS } from "./limits";
import { gmartOpen, MAX_VALIDATE_IDS, type GmartPick } from "./validate";
import type { GroceryProduct } from "@shared/schema";
import { sealSpeech, openSpeech, speechKey } from "./speech-token";
import { GREETING, type ReplyLanguage } from "./templates";
import { gmartAiErrorHandler } from "./http-guard";

const featureOn = () => process.env.GMART_AI_ENABLED !== "false";
const hasGoogleKey = () => Boolean(process.env.GOOGLE_CLOUD_API_KEY);

export function gmartAiStatus() {
  const chat = featureOn() && Boolean(geminiKey());
  const voiceIn = chat && hasGoogleKey();
  // Spoken replies also need the speech-token key (from SESSION_SECRET); off without it.
  const voiceOut = voiceIn && speechKey() !== null;
  return { enabled: chat, chat, voiceIn, voiceOut };
}

const BUSY = "G-Mart Bhau is busy right now. Please try again in a minute.";
const UNAVAILABLE = "The AI shopkeeper is not available right now. Please search the shop instead.";
const CLOSED = "G-Mart is closed right now.";

function sendError(res: Response, where: string, error: unknown) {
  if (error instanceof InputError) return res.status(400).json({ message: error.message });
  if (error instanceof GeminiError || error instanceof GoogleApiError) {
    // Only the service, HTTP status and Google's code word (see GoogleApiError / GeminiError).
    console.error(`[gmart-ai] ${where} failed: ${error.message}`);
    return res.status(503).json({ message: error.status === 429 ? BUSY : UNAVAILABLE });
  }
  // Unexpected errors are logged as a fixed code only: their messages (or the error object)
  // could contain customer text.
  console.error(`[gmart-ai] ${where} failed: unexpected_error`);
  return res.status(500).json({ message: UNAVAILABLE });
}

/** Cuts speech at the last sentence end that fits the TTS limit. */
export function fitSpeech(speech: string, max = MAX_SPEAK_CHARS): string {
  if (speech.length <= max) return speech;
  const cut = speech.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("। "), cut.lastIndexOf("? "));
  return end > 0 ? cut.slice(0, end + 1) : cut;
}

export type GmartAiDeps = {
  isGroceryEnabled: () => boolean;
  /** Overrides for tests; by default the database reads in data.ts are used. */
  currentGmart?: () => Promise<GmartPick>;
  loadProducts?: (providerId: string, ids: string[]) => Promise<Map<string, GroceryProduct>>;
  shopkeeper?: Partial<ShopkeeperDeps>;
};

// data.ts opens the database, so it is loaded only when a real request needs it.
const data = () => import("./data");

export function registerGmartAiRoutes(app: Express, opts: GmartAiDeps) {
  const findGmart = opts.currentGmart || (async () => (await data()).currentGmart());
  const loadProducts = opts.loadProducts || (async (id: string, ids: string[]) => (await data()).loadValidProducts(id, ids));
  const shopkeeperDeps: ShopkeeperDeps = {
    callModel: opts.shopkeeper?.callModel || callGemini,
    search: opts.shopkeeper?.search || (async (id, q) => (await data()).searchCatalog(id, q)),
    loadProducts: opts.shopkeeper?.loadProducts || loadProducts,
  };

  /** G-Mart's id if it is identified and open right now, else null (fail closed). */
  async function openGmartId(): Promise<string | null> {
    const pick = await findGmart();
    if (!pick.ok) console.error(`[gmart-ai] G-Mart provider not identified: ${pick.reason}`);
    return gmartOpen(pick, opts.isGroceryEnabled()) ? pick.provider.id : null;
  }

  app.get("/api/gmart-ai/status", (_req: Request, res: Response) => {
    res.json(gmartAiStatus());
  });

  app.post("/api/gmart-ai/transcribe", async (req: Request, res: Response) => {
    if (!gmartAiStatus().voiceIn) return res.status(404).json({ message: UNAVAILABLE });
    try {
      const wav = decodeBase64(req.body?.audioBase64, "Audio");
      const { seconds } = checkWav(wav);
      const result = await transcribe(wav);
      console.log(`[gmart-ai] stt seconds=${seconds.toFixed(1)}`);
      res.json(result);
    } catch (error) {
      sendError(res, "transcribe", error);
    }
  });

  app.post("/api/gmart-ai/chat", async (req: Request, res: Response) => {
    if (!gmartAiStatus().chat) return res.status(404).json({ message: UNAVAILABLE });
    try {
      const turns = cleanHistory(req.body?.messages);
      let image: { mime: string; data: string } | null = null;
      if (req.body?.imageBase64) {
        const buf = decodeBase64(req.body.imageBase64, "Photo");
        image = { mime: checkImage(buf, req.body.imageMime), data: buf.toString("base64") };
      }
      // A photo may be sent with no words: it is the customer's turn on its own.
      if (image && turns[turns.length - 1]?.role !== "user") {
        turns.push({ role: "user", text: "This is my shopping list. Find all items." });
      }
      if (!turns.length || turns[turns.length - 1].role !== "user") {
        throw new InputError("Please say or type what you need.");
      }

      const providerId = await openGmartId();
      if (!providerId) return res.status(503).json({ message: CLOSED });

      // Same-role turns next to each other are merged, as Gemini expects turns to alternate.
      const history: Content[] = [];
      for (const t of turns) {
        const role = t.role === "user" ? "user" : "model";
        const last = history[history.length - 1];
        if (last?.role === role) last.parts[0].text += "\n" + t.text;
        else history.push({ role, parts: [{ text: t.text }] });
      }
      if (image) history[history.length - 1].parts.unshift({ inlineData: { mimeType: image.mime, data: image.data } });

      const result = await runShopkeeper(providerId, history, shopkeeperDeps);

      // G-Mart could have closed while the model was thinking: check again before answering.
      const stillOpen = await openGmartId();
      if (stillOpen !== providerId) return res.status(503).json({ message: CLOSED });

      // The speech text goes back sealed in the response; the server keeps no copy.
      const { speech, ...shown } = result;
      const key = gmartAiStatus().voiceOut ? speechKey() : null;
      res.json({ ...shown, providerId, speechToken: key ? sealSpeech(fitSpeech(speech), result.language, key) : null });
    } catch (error) {
      sendError(res, "chat", error);
    }
  });

  app.post("/api/gmart-ai/speak", async (req: Request, res: Response) => {
    if (!gmartAiStatus().voiceOut) return res.status(404).json({ message: UNAVAILABLE });
    try {
      // Only text the server wrote can be spoken: a fixed greeting, or a reply sealed in a
      // token by /chat. Clients cannot send their own text.
      const key = speechKey();
      const g = req.body?.greeting;
      const found = g === "mr" || g === "hi" || g === "en"
        ? { speech: GREETING[g as ReplyLanguage], language: g as ReplyLanguage }
        : key ? openSpeech(req.body?.speechToken, key) : null;
      if (!found) throw new InputError("This reply can no longer be played.");
      const mp3 = await speak(found.speech, found.language);
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Cache-Control", "no-store");
      res.send(mp3);
    } catch (error) {
      sendError(res, "speak", error);
    }
  });

  app.post("/api/gmart-ai/validate-cart", async (req: Request, res: Response) => {
    if (!gmartAiStatus().chat) return res.status(404).json({ message: UNAVAILABLE });
    try {
      const raw = req.body?.items;
      if (!Array.isArray(raw) || !raw.length) throw new InputError("No items to add.");
      if (raw.length > MAX_VALIDATE_IDS) throw new InputError(`At most ${MAX_VALIDATE_IDS} items at a time.`);
      const asked = new Map<string, number>();
      for (const i of raw) {
        if (typeof i?.id !== "string" || !i.id) continue;
        asked.set(i.id, clampQuantity((asked.get(i.id) || 0) + clampQuantity(i.quantity)));
      }
      const providerId = await openGmartId();
      if (!providerId) return res.status(503).json({ message: CLOSED });
      const fresh = await loadProducts(providerId, Array.from(asked.keys()));
      const items: { product: unknown; quantity: number }[] = [];
      const removed: string[] = [];
      asked.forEach((quantity, id) => {
        const product = fresh.get(id);
        if (product) items.push({ product, quantity });
        else removed.push(id);
      });
      res.json({ providerId, items, removed });
    } catch (error) {
      sendError(res, "validate-cart", error);
    }
  });

  // Anything that still errors under /api/gmart-ai stops here, before the app-wide handler
  // (which logs whole error objects).
  app.use("/api/gmart-ai", gmartAiErrorHandler);
}
