// Input limits and checks for the G-Mart AI shopkeeper endpoints. Pure functions, so they
// can be tested without a server or API keys.

import { SHOPKEEPER_LIMITS } from "@shared/gmart-ai";

export const MAX_TEXT_CHARS = SHOPKEEPER_LIMITS.maxTextChars;
export const MAX_TURNS = SHOPKEEPER_LIMITS.maxTurns;
export const MAX_AUDIO_SECONDS = SHOPKEEPER_LIMITS.maxAudioSeconds;
export const MAX_IMAGE_BYTES = SHOPKEEPER_LIMITS.maxImageBytes;
export const MAX_SPEAK_CHARS = 600;
export const MAX_QUANTITY = SHOPKEEPER_LIMITS.maxQuantity;

export const WAV_SAMPLE_RATE = 16000;
const WAV_BYTES_PER_SECOND = WAV_SAMPLE_RATE * 2; // mono, 16-bit

export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageMime = (typeof IMAGE_MIME_TYPES)[number];

export class InputError extends Error {}

/** Strips a data: URL prefix and decodes base64, or throws InputError. */
export function decodeBase64(input: unknown, what: string): Buffer {
  if (typeof input !== "string" || !input) throw new InputError(`${what} is missing.`);
  const b64 = input.replace(/^data:[^,]*,/, "");
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw new InputError(`${what} is not valid base64.`);
  return Buffer.from(b64, "base64");
}

/** Checks the client's WAV: 16 kHz, mono, 16-bit PCM, at most 30 seconds. */
export function checkWav(buf: Buffer): { seconds: number } {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new InputError("Audio must be a WAV file.");
  }
  const format = buf.readUInt16LE(20);
  const channels = buf.readUInt16LE(22);
  const rate = buf.readUInt32LE(24);
  const bits = buf.readUInt16LE(34);
  if (format !== 1 || channels !== 1 || rate !== WAV_SAMPLE_RATE || bits !== 16) {
    throw new InputError("Audio must be 16 kHz mono 16-bit PCM.");
  }
  const seconds = (buf.length - 44) / WAV_BYTES_PER_SECOND;
  if (seconds > MAX_AUDIO_SECONDS + 0.5) throw new InputError(`Audio is longer than ${MAX_AUDIO_SECONDS} seconds.`);
  if (seconds < 0.2) throw new InputError("Audio is too short.");
  return { seconds };
}

/** Checks the list photo's type (by its first bytes too) and size. */
export function checkImage(buf: Buffer, mime: unknown): ImageMime {
  if (!IMAGE_MIME_TYPES.includes(mime as ImageMime)) throw new InputError("Photo must be JPEG, PNG or WebP.");
  if (buf.length > MAX_IMAGE_BYTES) throw new InputError("Photo is larger than 5 MB.");
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf.toString("hex", 0, 4) === "89504e47";
  const isWebp = buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
  const ok = mime === "image/jpeg" ? isJpeg : mime === "image/png" ? isPng : isWebp;
  if (!ok) throw new InputError("Photo content does not match its type.");
  return mime as ImageMime;
}

export type ChatTurn = { role: "user" | "assistant"; text: string };

/**
 * Cleans the client's conversation: valid roles only, text cut to 1,000 characters,
 * the last 10 turns, starting with and ending on a customer turn.
 */
export function cleanHistory(messages: unknown): ChatTurn[] {
  if (!Array.isArray(messages)) throw new InputError("messages must be a list.");
  let turns: ChatTurn[] = messages
    .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.text === "string")
    .map((m: any) => ({ role: m.role, text: m.text.trim().slice(0, MAX_TEXT_CHARS) }))
    .filter((m) => m.text);
  turns = turns.slice(-MAX_TURNS);
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns;
}

export function clampQuantity(q: unknown): number {
  const n = Math.floor(Number(q));
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_QUANTITY, Math.max(1, n));
}
