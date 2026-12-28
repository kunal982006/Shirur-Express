// Stateless, tamper-proof tokens for text-to-speech.
//
// /chat returns the server-written speech text sealed in a token (AES-256-GCM: encrypted and
// authenticated), inside the JSON body. /speak accepts only such a token, so it can voice only
// replies the server itself wrote, and the server keeps no copy of any reply between requests.
// Tokens expire after 30 minutes and are never put in URLs or logs.
//
// Key: derived (HKDF) from the existing SESSION_SECRET, so no new credential is needed and
// every server instance with the same SESSION_SECRET accepts the same tokens. Without a strong
// SESSION_SECRET in production, voice replies are switched off (fail closed). In development a
// random per-process key is used.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";
import type { ReplyLanguage } from "./templates";

export const SPEECH_TOKEN_TTL_MS = 30 * 60 * 1000;
const MAX_TOKEN_CHARS = 4000;

let devKey: Buffer | null = null;

/** The token key, or null when voice replies must stay off. */
export function speechKey(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  const secret = env.SESSION_SECRET || "";
  if (secret.length >= 32) {
    return Buffer.from(hkdfSync("sha256", secret, "shirur-express", "gmart-ai-speech-token-v1", 32));
  }
  if (env.NODE_ENV === "production") return null;
  devKey ??= randomBytes(32);
  return devKey;
}

type Payload = { s: string; l: ReplyLanguage; e: number };

export function sealSpeech(speech: string, language: ReplyLanguage, key: Buffer, now = Date.now()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ s: speech, l: language, e: now + SPEECH_TOKEN_TTL_MS } as Payload), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

/** The sealed speech, or null if the token is missing, altered, from another key or expired. */
export function openSpeech(token: unknown, key: Buffer, now = Date.now()): { speech: string; language: ReplyLanguage } | null {
  if (typeof token !== "string" || token.length > MAX_TOKEN_CHARS) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const [iv, tag, body] = parts.map((p) => Buffer.from(p, "base64url"));
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const p = JSON.parse(Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8")) as Payload;
    if (typeof p.s !== "string" || !p.s || !["mr", "hi", "en"].includes(p.l) || typeof p.e !== "number" || p.e < now) return null;
    return { speech: p.s, language: p.l };
  } catch {
    return null;
  }
}
