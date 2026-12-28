// Short premium sounds for the shopping flow (files in /sounds):
//   add          – an item goes into the cart (+ / ADD)             ~0.13s, instant like the button
//   view-cart    – opening the cart (/checkout)                      ~0.44s, same length as the page slide
//   place-order  – the order is confirmed                            ~1.15s
//   success      – the ✓ and confetti on the order success page      ~1.33s, as long as the confetti
// Sounds are decoded once and played through Web Audio so they start the instant the
// button is pressed. Phones only allow sound after a tap, so the first tap unlocks it.

export type UiSound = "add" | "view-cart" | "place-order" | "success";

const VOLUME: Record<UiSound, number> = { add: 0.55, "view-cart": 0.6, "place-order": 0.7, success: 0.6 };

let ctx: AudioContext | null = null;
const buffers = new Map<UiSound, AudioBuffer>();
const loading = new Map<UiSound, Promise<AudioBuffer | null>>();

function audio(): AudioContext | null {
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

function load(name: UiSound): Promise<AudioBuffer | null> {
  const hit = buffers.get(name);
  if (hit) return Promise.resolve(hit);
  let p = loading.get(name);
  if (!p) {
    const ac = audio();
    if (!ac) return Promise.resolve(null);
    p = fetch(`/sounds/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("missing"))))
      .then((data) => new Promise<AudioBuffer>((res, rej) => ac.decodeAudioData(data, res, rej)))
      .then((buf) => {
        buffers.set(name, buf);
        return buf;
      })
      .catch(() => {
        loading.delete(name);
        return null;
      });
    loading.set(name, p);
  }
  return p;
}

/** Loads every sound ahead of time, so the first tap already plays without a delay. */
export function preloadUiSounds() {
  (["add", "view-cart", "place-order", "success"] as UiSound[]).forEach((n) => void load(n));
}

/** Plays a sound now (or after `delayMs`). Silently does nothing where audio isn't available. */
export function playUiSound(name: UiSound, delayMs = 0) {
  const ac = audio();
  if (!ac) return;
  const start = (buf: AudioBuffer) => {
    try {
      const src = ac.createBufferSource();
      const gain = ac.createGain();
      gain.gain.value = VOLUME[name];
      src.buffer = buf;
      src.connect(gain).connect(ac.destination);
      src.start(ac.currentTime + delayMs / 1000);
    } catch {
      /* ignore */
    }
  };
  const buf = buffers.get(name);
  if (buf) start(buf);
  else void load(name).then((b) => b && start(b));
}

/**
 * Plays the "view cart" sound whenever the app moves forward to the cart page, whichever
 * "View cart" button was pressed. Also unlocks and preloads the sounds on the first tap.
 */
export function installUiSounds() {
  const unlock = () => {
    audio();
    preloadUiSounds();
    window.removeEventListener("pointerdown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);

  const push = history.pushState;
  history.pushState = function (this: History, ...args: Parameters<History["pushState"]>) {
    try {
      const target = args[2] != null ? new URL(String(args[2]), window.location.href).pathname : null;
      if (target === "/checkout" && window.location.pathname !== "/checkout") playUiSound("view-cart");
    } catch {
      /* ignore */
    }
    return push.apply(this, args);
  };
}
