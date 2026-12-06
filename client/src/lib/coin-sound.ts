// Game-style sounds for Express Coins, made with Web Audio (no sound files to download).
// Browsers only allow sound after a tap, so the first call must come from a tap handler
// (the Claim button, the coins toggle).

const MUTE_KEY = "se_coin_sound_muted";

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

export function isCoinSoundMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setCoinSoundMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* private mode */
  }
}

function audio(): AudioContext | null {
  if (isCoinSoundMuted()) return null;
  try {
    if (!ctx) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a tap so later sounds (after animations) are allowed to play. */
export function unlockCoinSound() {
  audio();
}

function tone(ac: AudioContext, freq: number, start: number, length: number, volume: number, type: OscillatorType = "sine") {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ac.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

function noise(ac: AudioContext, start: number, length: number, volume: number, highpass: number) {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ac.sampleRate) {
    noiseBuffer = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ac.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = highpass;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(start);
  src.stop(start + length + 0.02);
}

/** One coin landing: the classic two-note "plink". Later coins ring a little higher. */
export function playCoinPling(index = 0) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const lift = Math.pow(2, Math.min(index, 12) / 24); // up to half an octave
  tone(ac, 988 * lift, t, 0.07, 0.12, "square");
  tone(ac, 1319 * lift, t + 0.06, 0.22, 0.1, "square");
}

/** Cash register "ka-ching": drawer clunk, then a bright bell. */
export function playKaChing() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  // "ka": the drawer
  noise(ac, t, 0.06, 0.35, 2500);
  tone(ac, 140, t, 0.09, 0.25, "triangle");
  // "ching": a bell with slightly out-of-tune partials, ringing out
  const bell = t + 0.09;
  for (const [freq, vol, len] of [[2093, 0.16, 1.1], [2637, 0.12, 0.9], [3136, 0.09, 0.8], [4186, 0.06, 0.6], [5274, 0.035, 0.45]] as const) {
    tone(ac, freq, bell, len, vol, "sine");
  }
  noise(ac, bell, 0.12, 0.08, 7000);
}

/** Soft rising whoosh as coins burst out. */
export function playCoinWhoosh() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(320, t);
  osc.frequency.exponentialRampToValueAtTime(1400, t + 0.28);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.08, t + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.32);
}

/** Small tick for counters ticking up. */
export function playCoinTick() {
  const ac = audio();
  if (!ac) return;
  tone(ac, 1760, ac.currentTime, 0.03, 0.04, "square");
}
