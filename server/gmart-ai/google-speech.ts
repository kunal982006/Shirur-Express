import { GREETING, type ReplyLanguage } from "./templates";

// Google Cloud Speech-to-Text and Text-to-Speech, called over REST with the server's API key.
// The key goes in the x-goog-api-key header so it never appears in a URL or a log line.

/**
 * An upstream failure. It carries only the HTTP status and Google's error code word
 * (e.g. "INVALID_ARGUMENT"), never the response body, which can echo request content.
 */
export class GoogleApiError extends Error {
  constructor(public service: string, public status: number, public code = "") {
    super(`${service} ${status}${code ? " " + code : ""}`);
  }
}

/** Google's error code word from an error body, or "" (only [A-Z_], so nothing else leaks). */
export async function upstreamCode(r: Response): Promise<string> {
  try {
    const code = (await r.json())?.error?.status;
    return typeof code === "string" && /^[A-Z_]{1,40}$/.test(code) ? code : "";
  } catch {
    return "";
  }
}

const googleKey = () => process.env.GOOGLE_CLOUD_API_KEY || "";

async function postJson(service: string, url: string, body: unknown): Promise<any> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": googleKey() },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new GoogleApiError(service, r.status, await upstreamCode(r));
  return r.json();
}

// Brand and grocery words that speech recognition should prefer.
const SPEECH_PHRASES = [
  "Maggi", "Parle G", "Fortune", "Tata", "Amul", "Gemini", "Britannia", "Surf Excel", "Tide",
  "Colgate", "Dettol", "Lifebuoy", "Everest", "Kurkure", "Lays", "Haldiram",
  "sakhar", "tel", "pith", "dal", "kilo", "pack", "packet", "litre", "gram",
];

/** WAV (16 kHz mono LINEAR16) to text. Marathi first, Hindi and Indian English detected too. */
export async function transcribe(wav: Buffer): Promise<{ text: string; language: string }> {
  const j = await postJson("STT", "https://speech.googleapis.com/v1p1beta1/speech:recognize", {
    config: {
      encoding: "LINEAR16",
      sampleRateHertz: 16000,
      languageCode: "mr-IN",
      alternativeLanguageCodes: ["hi-IN", "en-IN"],
      enableAutomaticPunctuation: true,
      speechContexts: [{ phrases: SPEECH_PHRASES, boost: 10 }],
    },
    // The WAV header is fine: LINEAR16 recognition reads it.
    audio: { content: wav.toString("base64") },
  });
  const text = (j.results || [])
    .map((x: any) => x.alternatives?.[0]?.transcript || "")
    .join(" ")
    .trim();
  return { text, language: j.results?.[0]?.languageCode || "mr-IN" };
}


/** Male voice for each reply language. GMART_TTS_VOICE overrides the Marathi voice. */
export function voiceFor(language: ReplyLanguage | undefined): string {
  if (language === "hi") return process.env.GMART_TTS_VOICE_HI || "hi-IN-Wavenet-B";
  if (language === "en") return process.env.GMART_TTS_VOICE_EN || "en-IN-Wavenet-B";
  return process.env.GMART_TTS_VOICE || "mr-IN-Wavenet-B";
}

// Only the fixed greetings are cached (they contain nothing from any customer). Replies are
// never cached, so no customer's reply audio is kept or served to anyone else.
const greetingAudio = new Map<string, Buffer>();
export const isFixedPhrase = (text: string, language: ReplyLanguage | undefined) =>
  Boolean(language && GREETING[language] === text);
export const cachedPhraseCount = () => greetingAudio.size;

/** Text to MP3 bytes. */
export async function speak(text: string, language?: ReplyLanguage): Promise<Buffer> {
  const voice = voiceFor(language);
  const fixed = isFixedPhrase(text, language);
  const cacheKey = `${voice}|${language}`;
  if (fixed && greetingAudio.has(cacheKey)) return greetingAudio.get(cacheKey)!;

  const j = await postJson("TTS", "https://texttospeech.googleapis.com/v1/text:synthesize", {
    input: { text },
    voice: { languageCode: voice.slice(0, 5), name: voice },
    audioConfig: { audioEncoding: "MP3", speakingRate: 1.0 },
  });
  const mp3 = Buffer.from(j.audioContent || "", "base64");
  if (!mp3.length) throw new GoogleApiError("TTS", 502, "empty audio");

  if (fixed) greetingAudio.set(cacheKey, mp3);
  console.log(`[gmart-ai] tts chars=${text.length} voice=${voice}`);
  return mp3;
}
