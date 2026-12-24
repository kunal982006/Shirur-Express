// Microphone recording to 16 kHz mono 16-bit WAV (base64).
//
// MediaRecorder output differs per platform (WebM/Opus on Android, MP4/AAC on iOS) and Google
// Speech-to-Text V1 cannot read MP4, so raw PCM is captured with the Web Audio API and turned
// into a WAV here. Works in Chrome, Android WebView and iOS WKWebView (with mic permission).
//
// Lifecycle safety (MicRecorder):
// - One start at a time: start() while starting or recording does nothing.
// - Every start has a generation number. cancel(), stop() during a pending start, closing the
//   sheet and unmounting all bump it, so a late permission answer or a late resume() finds its
//   generation stale and releases what it acquired (tracks stopped, context closed).
// - What a pending start has acquired (stream, then context) is registered at once in a holder
//   for its generation, so cancel() releases it synchronously, even while resume() never
//   settles. A late path releases only its own objects, never a newer start's.
// - If setup fails after the stream was acquired (including a rejected resume(), which would
//   leave a suspended context), everything acquired is released and an error is shown.
// - After cancel/dispose, no callback runs: stale results never update state or submit audio.
import { useCallback, useEffect, useRef, useState } from "react";
import { SHOPKEEPER_LIMITS } from "@shared/gmart-ai";

const TARGET_RATE = 16000;

export const canRecord = () =>
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices?.getUserMedia === "function" &&
  typeof window !== "undefined" &&
  Boolean(window.AudioContext || (window as any).webkitAudioContext);

/** Averages samples down to 16 kHz. */
export function downsample(input: Float32Array, fromRate: number, toRate = TARGET_RATE): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = end > start ? sum / (end - start) : 0;
  }
  return out;
}

/** 16-bit PCM WAV with a 44-byte header. */
export function encodeWav(samples: Float32Array, rate = TARGET_RATE): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => s.split("").forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(bin);
}

// --- Controller (no React; tested with fakes) ------------------------------------------------

type TrackLike = { stop(): void };
export type StreamLike = { getTracks(): TrackLike[] };
export type NodeLike = { onaudioprocess: ((e: any) => void) | null; connect(dest: any): void; disconnect(): void };
export type SourceLike = { connect(node: any): void; disconnect(): void };
export type ContextLike = {
  sampleRate: number;
  destination: any;
  resume(): Promise<void>;
  close(): Promise<void>;
  createMediaStreamSource(stream: StreamLike): SourceLike;
  createScriptProcessor(size: number, inCh: number, outCh: number): NodeLike;
};

export type RecorderState = "idle" | "starting" | "recording" | "error";

export type RecorderDeps = {
  getUserMedia: () => Promise<StreamLike>;
  createContext: () => ContextLike;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
};

export type RecorderEvents = {
  onState: (s: RecorderState) => void;
  onSeconds: (s: number) => void;
  onError: (message: string) => void;
  onDone: (wavBase64: string) => void;
};

type Pending = { gen: number; stream: StreamLike | null; ctx: ContextLike | null };
type Active = { stream: StreamLike; ctx: ContextLike; source: SourceLike; node: NodeLike; chunks: Float32Array[]; timer: unknown; started: number };

const MIC_DENIED = "Mic chi parvangi dya, kiwa app update kara. / Please allow microphone access, or update the app.";
const MIC_FAILED = "Mic suru zhala nahi. Punha prayatna kara. / Could not start the microphone.";
const TOO_SHORT = "Khup lahan recording. Mic dabun bola. / Too short, please speak again.";

/** Releases whatever was acquired; safe to call with partial setups and more than once. */
function release(parts: { stream?: StreamLike | null; ctx?: ContextLike | null; source?: SourceLike | null; node?: NodeLike | null }) {
  try { if (parts.node) parts.node.onaudioprocess = null; parts.node?.disconnect(); } catch { /* not connected */ }
  try { parts.source?.disconnect(); } catch { /* not connected */ }
  try { parts.stream?.getTracks().forEach((t) => t.stop()); } catch { /* already stopped */ }
  try { parts.ctx?.close().catch(() => {}); } catch { /* already closed */ }
}

export class MicRecorder {
  private gen = 0;
  private state: RecorderState = "idle";
  private active: Active | null = null;
  private pending: Pending | null = null;
  private disposed = false;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (t: unknown) => void;

  constructor(private deps: RecorderDeps, private events: RecorderEvents) {
    this.now = deps.now || (() => Date.now());
    this.setTimer = deps.setTimer || ((fn, ms) => setInterval(fn, ms));
    this.clearTimer = deps.clearTimer || ((t) => clearInterval(t as any));
  }

  get current(): RecorderState {
    return this.state;
  }

  private set(s: RecorderState) {
    this.state = s;
    if (!this.disposed) this.events.onState(s);
  }

  async start(): Promise<void> {
    if (this.disposed || this.state === "starting" || this.state === "recording") return;
    const gen = ++this.gen;
    const pending: Pending = { gen, stream: null, ctx: null };
    this.pending = pending;
    this.set("starting");
    const stale = () => gen !== this.gen;

    let stream: StreamLike;
    try {
      stream = await this.deps.getUserMedia();
    } catch {
      if (stale()) return; // cancelled meanwhile: nothing was acquired
      this.pending = null;
      this.fail(MIC_DENIED);
      return;
    }
    if (stale()) {
      release({ stream }); // permission answered after cancel/close/unmount
      return;
    }
    pending.stream = stream; // from now on cancel() can stop it synchronously

    let ctx: ContextLike | null = null;
    let source: SourceLike | null = null;
    let node: NodeLike | null = null;
    try {
      ctx = this.deps.createContext();
      pending.ctx = ctx;
      await ctx.resume(); // a rejection is a setup failure (suspended context = no audio)
      if (stale()) {
        release({ stream, ctx }); // cancel() already released these; repeating is harmless
        return;
      }
      source = ctx.createMediaStreamSource(stream);
      node = ctx.createScriptProcessor(4096, 1, 1);
      const chunks: Float32Array[] = [];
      node.onaudioprocess = (e) => {
        if (!stale()) chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      };
      source.connect(node);
      node.connect(ctx.destination);
      const started = this.now();
      const timer = this.setTimer(() => {
        if (stale()) return;
        const sec = Math.floor((this.now() - started) / 1000);
        if (!this.disposed) this.events.onSeconds(sec);
        if (sec >= SHOPKEEPER_LIMITS.maxAudioSeconds) this.stop();
      }, 250);
      if (this.pending === pending) this.pending = null;
      this.active = { stream, ctx, source, node, chunks, timer, started };
      this.set("recording");
    } catch {
      release({ stream, ctx, source, node }); // only this start's own objects
      if (stale()) return;
      if (this.pending === pending) this.pending = null;
      this.fail(MIC_FAILED);
    }
  }

  /** Ends recording and hands over the audio. During a pending start it just cancels. */
  stop(): void {
    if (this.state === "starting") return this.cancel();
    const a = this.active;
    if (!a) return;
    this.gen++; // late audio callbacks and timer ticks become stale
    this.active = null;
    this.clearTimer(a.timer);
    release(a);
    if (this.disposed) return;
    this.set("idle");
    this.events.onSeconds(0);

    const length = a.chunks.reduce((n, c) => n + c.length, 0);
    const all = new Float32Array(length);
    let o = 0;
    for (const c of a.chunks) { all.set(c, o); o += c.length; }
    const pcm = downsample(all, a.ctx.sampleRate).subarray(0, TARGET_RATE * SHOPKEEPER_LIMITS.maxAudioSeconds);
    if (pcm.length < TARGET_RATE * 0.3) return this.fail(TOO_SHORT);
    this.events.onDone(bytesToBase64(encodeWav(pcm)));
  }

  /** Drops any pending start or recording without submitting audio. */
  cancel(): void {
    this.gen++;
    const p = this.pending;
    this.pending = null;
    if (p) release({ stream: p.stream, ctx: p.ctx }); // synchronously, even if resume() hangs
    const a = this.active;
    this.active = null;
    if (a) {
      this.clearTimer(a.timer);
      release(a);
    }
    if (this.state !== "idle") this.set("idle");
    if (!this.disposed) this.events.onSeconds(0);
  }

  /** Cancels and silences every later callback (unmount). */
  dispose(): void {
    this.cancel();
    this.disposed = true;
  }

  private fail(message: string) {
    this.set("error");
    if (!this.disposed) this.events.onError(message);
  }
}

// --- React hook -----------------------------------------------------------------------------

function browserDeps(): RecorderDeps {
  return {
    getUserMedia: () => navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }) as Promise<StreamLike>,
    createContext: () => {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      // ScriptProcessorNode works in every WebView we ship to; AudioWorklet needs a module URL.
      return new Ctx() as unknown as ContextLike;
    },
  };
}

/** `active` false (sheet closed) cancels any pending start or recording, as does unmount. */
export function useRecorder(onDone: (wavBase64: string) => void, active: boolean) {
  const [state, setState] = useState<RecorderState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const recRef = useRef<MicRecorder | null>(null);

  // Created on mount and disposed on unmount (a remount gets a fresh recorder).
  useEffect(() => {
    const rec = new MicRecorder(browserDeps(), {
      onState: setState,
      onSeconds: setSeconds,
      onError: setError,
      onDone: (wav) => doneRef.current(wav),
    });
    recRef.current = rec;
    return () => {
      rec.dispose();
      if (recRef.current === rec) recRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!active) recRef.current?.cancel();
  }, [active]);

  const start = useCallback(() => {
    setError("");
    void recRef.current?.start();
  }, []);
  const stop = useCallback(() => recRef.current?.stop(), []);
  const cancel = useCallback(() => recRef.current?.cancel(), []);

  return { state, seconds, error, start, stop, cancel };
}
