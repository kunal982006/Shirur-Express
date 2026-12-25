// Fetch helpers for the G-Mart AI shopkeeper. All calls go to our server (API_BASE_URL, which
// the native apps need); no Google or AI key is ever in the app.
import { API_BASE_URL } from "@/lib/api";
import type { GroceryProduct } from "@shared/schema";
import type { ShopkeeperLanguage } from "@shared/gmart-ai";

export type ShopkeeperStatus = { enabled: boolean; chat: boolean; voiceIn: boolean; voiceOut: boolean };

export type ShopkeeperItem = { product: GroceryProduct; quantity: number; alternativeFor: string | null; sizeCheck?: boolean };

export type ShopkeeperReply = {
  reply: string;
  language: ShopkeeperLanguage;
  kind: "items" | "clarify" | "off_topic" | "blocked" | "retry";
  items: ShopkeeperItem[];
  /** Other matching products; absent from older servers. */
  suggestions?: GroceryProduct[];
  notFound: string[];
  providerId: string;
  /** Sealed by the server; send it back to hear the reply. Null when voice replies are off. */
  speechToken: string | null;
};

export type ValidatedCart = { providerId: string; items: { product: GroceryProduct; quantity: number }[]; removed: string[] };

export type ChatTurn = { role: "user" | "assistant"; text: string };

/** An error whose message is safe to show (the server's fixed messages, or ours). */
export class ShopkeeperApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const FRIENDLY: Record<number, string> = {
  429: "Khup jasta vinanti zhalya. Thodya velane punha prayatna kara. / Too many requests, please wait a little.",
  413: "Photo khup motha ahe. / The photo is too large.",
};

async function postJson(path: string, body: unknown): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`${API_BASE_URL}/api/gmart-ai/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
  } catch {
    throw new ShopkeeperApiError("Internet connection nahi. / No internet connection.", 0);
  }
  if (!r.ok) {
    let message = FRIENDLY[r.status] || "";
    if (!message) {
      try {
        message = (await r.json())?.message || "";
      } catch {
        /* not JSON */
      }
    }
    throw new ShopkeeperApiError(message || "Kahi chukla. Punha prayatna kara. / Something went wrong.", r.status);
  }
  return r;
}

export async function fetchShopkeeperStatus(): Promise<ShopkeeperStatus> {
  const r = await fetch(`${API_BASE_URL}/api/gmart-ai/status`, { credentials: "include" });
  if (!r.ok) return { enabled: false, chat: false, voiceIn: false, voiceOut: false };
  return r.json();
}

export async function sendChat(messages: ChatTurn[], image?: { base64: string; mime: string }): Promise<ShopkeeperReply> {
  const r = await postJson("chat", { messages, ...(image ? { imageBase64: image.base64, imageMime: image.mime } : {}) });
  return r.json();
}

export async function transcribeAudio(wavBase64: string): Promise<{ text: string; language: string }> {
  const r = await postJson("transcribe", { audioBase64: wavBase64 });
  return r.json();
}

/** MP3 of a server-written reply (by its sealed token) or of the fixed greeting. */
export async function fetchSpeech(source: { speechToken: string } | { greeting: ShopkeeperLanguage }): Promise<Blob> {
  const r = await postJson("speak", source);
  return r.blob();
}

export async function validateCart(items: { id: string; quantity: number }[]): Promise<ValidatedCart> {
  const r = await postJson("validate-cart", { items });
  return r.json();
}
