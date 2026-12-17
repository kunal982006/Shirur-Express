// The "you earned coins" moment, game style. Shown over any customer page whenever the
// wallet has coins the customer hasn't claimed yet: right after ordering (on the order
// success page), or the next time they open the app.
//
// Claim → coins burst out of the big coin and fly into a wallet counter at the top of the
// screen, each one landing with a "plink"; the last one rings the cash register.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, animate, motion, useAnimationControls } from "framer-motion";
import confetti from "canvas-confetti";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, Truck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { COIN_WALLET_KEY, useClaimCoins, useCoinWallet } from "@/hooks/use-coins";
import { haptic } from "@/lib/native-app";
import { playCoinPling, playCoinWhoosh, playKaChing, unlockCoinSound } from "@/lib/coin-sound";
import { COINS_FOR_FREE_DELIVERY, coinProgress, formatCoins } from "@shared/coins";
import ExpressCoin from "./ExpressCoin";

type Phase = "idle" | "reveal" | "flying" | "done";
type Batch = { ids: string[]; total: number; start: number; label: string };
type Point = { x: number; y: number };

// Pages where a popup would get in the way (paying, staff dashboards, printing).
const HIDDEN_ON = ["/checkout", "/login", "/signup", "/admin", "/provider", "/rider", "/runner", "/delivery-partner", "/billing", "/menu/", "/pay/", "/print"];
const GOLD = ["#fde047", "#facc15", "#f59e0b", "#fbbf24", "#fff7c2", "#d97706"];

const CLAIMED_KEY = "coins-claimed-ids";
function readClaimed(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(CLAIMED_KEY) || "[]")); } catch { return new Set(); }
}
function saveClaimed(ids: Set<string>) {
  try { localStorage.setItem(CLAIMED_KEY, JSON.stringify(Array.from(ids).slice(-50))); } catch { /* storage unavailable */ }
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function CoinClaimPopup() {
  const { user } = useAuth();
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: wallet } = useCoinWallet();
  const claim = useClaimCoins();

  const [phase, setPhase] = useState<Phase>("idle");
  const [batch, setBatch] = useState<Batch | null>(null);
  const [origin, setOrigin] = useState<Point | null>(null);
  const [target, setTarget] = useState<Point | null>(null);
  const [hudValue, setHudValue] = useState(0);
  const [unlocked, setUnlocked] = useState(false);
  const dismissed = useRef(new Set<string>()); // "Later": not again until the app is reopened
  // Claimed coins never show again, even if a wallet refresh that started before the
  // claim reached the server still lists them (that showed the popup twice).
  const claimed = useRef(readClaimed());
  const landed = useRef(0);
  const bigCoinRef = useRef<HTMLDivElement>(null);
  const hudCoinRef = useRef<HTMLSpanElement>(null);
  const hudControls = useAnimationControls();

  const pending = (wallet?.unclaimed ?? []).filter((e) => !dismissed.current.has(e.id) && !claimed.current.has(e.id));
  const pendingKey = pending.map((e) => e.id).join(",");
  const blocked = HIDDEN_ON.some((p) => location.startsWith(p));

  // Just ordered: fetch the wallet now, and again shortly in case an online payment
  // was still being confirmed.
  useEffect(() => {
    if (!user || !location.startsWith("/order-success")) return;
    queryClient.invalidateQueries({ queryKey: COIN_WALLET_KEY });
    const t = setTimeout(() => queryClient.invalidateQueries({ queryKey: COIN_WALLET_KEY }), 6000);
    return () => clearTimeout(t);
  }, [user, location, queryClient]);

  // Open the popup when there are coins to claim.
  useEffect(() => {
    if (phase !== "idle" || !user || !wallet || blocked || pending.length === 0) return;
    const delay = location.startsWith("/order-success") ? 1700 : 900;
    const t = setTimeout(() => {
      const total = pending.reduce((sum, e) => sum + e.coins, 0);
      const label = pending.length === 1
        ? pending[0].shopName ? `for your order from ${pending[0].shopName}` : "for your order"
        : `for your ${pending.length} orders`;
      setBatch({ ids: pending.map((e) => e.id), total, start: Math.max(0, wallet.balance - total), label });
      setHudValue(Math.max(0, wallet.balance - total));
      setUnlocked(false);
      setPhase("reveal");
      haptic("success");
    }, delay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, user, blocked, pendingKey, wallet?.balance]);

  const coinCount = batch ? Math.min(18, Math.max(8, Math.round(batch.total / 25))) : 0;
  const crossesThreshold = batch
    ? coinProgress(batch.start + batch.total).freeDeliveries > coinProgress(batch.start).freeDeliveries
    : false;

  const finish = useCallback(() => {
    if (!batch) return;
    setHudValue(batch.start + batch.total);
    playKaChing();
    haptic("success");
    if (crossesThreshold) setUnlocked(true);
    setPhase("done");
    const rect = hudCoinRef.current?.getBoundingClientRect();
    if (rect && !reducedMotion()) {
      confetti({
        particleCount: 80,
        spread: 75,
        startVelocity: 32,
        gravity: 1.1,
        ticks: 140,
        scalar: 0.9,
        colors: GOLD,
        shapes: ["circle"],
        zIndex: 260,
        origin: { x: (rect.left + rect.width / 2) / window.innerWidth, y: (rect.top + rect.height / 2) / window.innerHeight },
      });
    }
  }, [batch, crossesThreshold]);

  // Wallet counter has dropped in: aim the coins at its icon.
  useLayoutEffect(() => {
    if (phase !== "flying") return;
    const id = requestAnimationFrame(() => {
      const rect = hudCoinRef.current?.getBoundingClientRect();
      setTarget(rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: window.innerWidth - 40, y: 40 });
    });
    return () => cancelAnimationFrame(id);
  }, [phase]);

  // Done: let the wallet counter sit for a moment, then put everything away.
  useEffect(() => {
    if (phase !== "done") return;
    const t = setTimeout(() => {
      setPhase("idle");
      setBatch(null);
      setTarget(null);
      setOrigin(null);
    }, unlocked ? 4200 : 3200);
    return () => clearTimeout(t);
  }, [phase, unlocked]);

  const onClaim = () => {
    if (!batch) return;
    unlockCoinSound();
    playCoinWhoosh();
    haptic("tap");
    batch.ids.forEach((id) => claimed.current.add(id));
    saveClaimed(claimed.current);
    claim.mutate(batch.ids); // If this fails the coins still count on the server.
    if (reducedMotion()) {
      finish();
      return;
    }
    const rect = bigCoinRef.current?.getBoundingClientRect();
    setOrigin(rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 });
    landed.current = 0;
    setPhase("flying");
  };

  const onLater = () => {
    batch?.ids.forEach((id) => dismissed.current.add(id));
    setPhase("idle");
    setBatch(null);
  };

  const onCoinLanded = () => {
    if (!batch) return;
    landed.current += 1;
    const n = landed.current;
    playCoinPling(n);
    if (n % 3 === 0) haptic("tap");
    setHudValue(batch.start + Math.round((batch.total * n) / coinCount));
    hudControls.start({ scale: [1, 1.18, 1], transition: { duration: 0.18 } });
    if (n >= coinCount) finish();
  };

  if (typeof document === "undefined" || phase === "idle" || !batch) return null;

  const before = coinProgress(batch.start);
  const after = coinProgress(batch.start + batch.total);
  const hudProgress = coinProgress(hudValue);

  return createPortal(
    <>
      {/* ---------- Reveal ---------- */}
      <AnimatePresence>
        {phase === "reveal" && (
          <motion.div
            key="coin-reveal"
            className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/75 px-6 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.35 } }}
            role="dialog"
            aria-modal="true"
            aria-label={`You earned ${batch.total} Express Coins`}
          >
            <motion.div
              className="relative w-full max-w-sm text-center"
              initial={{ scale: 0.6, y: 40 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.85, opacity: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
            >
              {/* Big coin with sun-rays and twinkles */}
              <div className="relative mx-auto mb-2 flex h-48 w-48 items-center justify-center">
                <div className="coin-rays absolute -inset-16 rounded-full" />
                <div className="absolute inset-6 rounded-full bg-yellow-300/30 blur-2xl" />
                {[[-70, -50, 0], [72, -36, 0.4], [-60, 58, 0.8], [66, 60, 1.2], [0, -88, 0.6]].map(([x, y, d], i) => (
                  <Sparkles
                    key={i}
                    className="coin-twinkle absolute h-5 w-5 text-yellow-200"
                    style={{ left: `calc(50% + ${x - 10}px)`, top: `calc(50% + ${y - 10}px)`, animationDelay: `${d}s` }}
                  />
                ))}
                <motion.div
                  ref={bigCoinRef}
                  initial={{ scale: 0, rotate: -180, y: -120 }}
                  animate={{ scale: 1, rotate: 0, y: 0 }}
                  transition={{ type: "spring", stiffness: 180, damping: 11, delay: 0.15 }}
                >
                  <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 2, repeat: Infinity, ease: "easeInOut", delay: 1 }}>
                    <ExpressCoin size={128} spin shine />
                  </motion.div>
                </motion.div>
              </div>

              <p className="text-sm font-bold uppercase tracking-[0.25em] text-yellow-200/90">You earned</p>
              <p className="mt-1 flex items-center justify-center gap-2 text-6xl font-black tabular-nums text-yellow-300 drop-shadow-[0_3px_0_#92400e]">
                +<CountUp to={batch.total} delay={0.45} />
              </p>
              <p className="mt-1 text-lg font-extrabold text-white">Express Coins</p>
              <p className="mt-0.5 text-sm text-white/70">{batch.label}</p>

              {/* Progress toward free delivery */}
              <div className="mx-auto mt-5 max-w-xs rounded-2xl border border-white/10 bg-white/10 p-3 text-left">
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-white/80">
                  <span className="flex items-center gap-1"><Truck className="h-3.5 w-3.5" /> Free delivery</span>
                  <span className="tabular-nums">
                    {after.freeDeliveries > 0 ? `${after.freeDeliveries} ready 🎉` : `${formatCoins(after.towardNext)} / ${formatCoins(COINS_FOR_FREE_DELIVERY)}`}
                  </span>
                </div>
                <div className="relative h-3 overflow-hidden rounded-full bg-black/30">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-yellow-500/60" style={{ width: `${before.fraction * 100}%` }} />
                  <motion.div
                    className="coin-sheen absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-300"
                    initial={{ width: `${before.fraction * 100}%` }}
                    animate={{ width: `${after.fraction * 100}%` }}
                    transition={{ delay: 0.9, duration: 1.1, ease: "easeOut" }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] font-medium text-white/70">
                  {crossesThreshold
                    ? "This unlocks a FREE delivery! Use it at checkout."
                    : after.freeDeliveries > 0
                      ? `Use ${formatCoins(COINS_FOR_FREE_DELIVERY)} coins for free delivery at checkout.`
                      : `${formatCoins(after.neededForNext)} more coins for a FREE delivery`}
                </p>
              </div>

              <motion.button
                type="button"
                onClick={onClaim}
                className="coin-sheen relative mx-auto mt-5 flex h-14 w-full max-w-xs items-center justify-center gap-2 rounded-2xl border-b-4 border-amber-700 bg-gradient-to-b from-yellow-300 to-amber-500 text-lg font-black uppercase tracking-wide text-amber-950 shadow-[0_8px_24px_rgba(245,158,11,0.45)] active:translate-y-0.5 active:border-b-2"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0, scale: [1, 1.04, 1] }}
                transition={{ opacity: { delay: 0.8 }, y: { delay: 0.8 }, scale: { delay: 1.4, duration: 1.1, repeat: Infinity } }}
                data-testid="button-claim-coins"
              >
                <ExpressCoin size={26} /> Claim coins
              </motion.button>
              <button type="button" onClick={onLater} className="mt-3 text-sm font-medium text-white/50 hover:text-white/80">
                Later
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------- Wallet counter (coins fly into it) ---------- */}
      <AnimatePresence>
        {(phase === "flying" || phase === "done") && (
          <motion.button
            key="coin-hud"
            type="button"
            onClick={() => setLocation("/coins")}
            className="fixed right-3 z-[210] w-56 rounded-2xl border border-amber-300/60 bg-gradient-to-b from-amber-50 to-yellow-100 p-2.5 text-left shadow-[0_10px_30px_rgba(146,64,14,0.3)] dark:from-amber-950 dark:to-yellow-950"
            style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
            initial={{ y: -120, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -120, opacity: 0, transition: { duration: 0.35, ease: "easeIn" } }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            aria-label="Open Express Coins wallet"
          >
            <motion.div animate={hudControls} className="flex items-center gap-2">
              <span ref={hudCoinRef} className="inline-flex"><ExpressCoin size={34} spin={phase === "done"} /></span>
              <span className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">Express Coins</span>
                <span className="block text-2xl font-black leading-none tabular-nums text-amber-900 dark:text-yellow-200">{formatCoins(hudValue)}</span>
              </span>
            </motion.div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-900">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-400"
                animate={{ width: `${hudProgress.fraction * 100}%` }}
                transition={{ duration: 0.2 }}
              />
            </div>
            <p className="mt-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              {hudProgress.freeDeliveries > 0
                ? `🎉 ${hudProgress.freeDeliveries} free deliver${hudProgress.freeDeliveries === 1 ? "y" : "ies"} ready`
                : `${formatCoins(hudProgress.neededForNext)} more for free delivery`}
            </p>
          </motion.button>
        )}
      </AnimatePresence>

      {/* ---------- Flying coins ---------- */}
      {phase === "flying" && origin && target && (
        <div className="pointer-events-none fixed inset-0 z-[220]" aria-hidden="true">
          {Array.from({ length: coinCount }, (_, i) => (
            <FlyingCoin key={i} index={i} count={coinCount} from={origin} to={target} onLanded={onCoinLanded} />
          ))}
        </div>
      )}

      {/* ---------- Free delivery unlocked stamp ---------- */}
      <AnimatePresence>
        {unlocked && phase === "done" && (
          <motion.div
            key="unlocked"
            className="pointer-events-none fixed inset-0 z-[230] flex items-center justify-center px-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="coin-sheen relative rounded-3xl border-4 border-white bg-gradient-to-br from-emerald-500 to-green-600 px-7 py-5 text-center text-white shadow-2xl"
              initial={{ scale: 2.4, rotate: -14, opacity: 0 }}
              animate={{ scale: 1, rotate: -6, opacity: 1 }}
              transition={{ type: "spring", stiffness: 320, damping: 14 }}
            >
              <Truck className="mx-auto mb-1 h-9 w-9" />
              <p className="text-2xl font-black uppercase leading-tight tracking-wide">Free delivery<br />unlocked!</p>
              <p className="mt-1 text-sm font-semibold text-white/90">Use your coins on your next order</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body,
  );
}

/** Number that counts up from 0, like a score. */
function CountUp({ to, delay = 0 }: { to: number; delay?: number }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (reducedMotion()) {
      setValue(to);
      return;
    }
    const controls = animate(0, to, { duration: 1.1, delay, ease: "easeOut", onUpdate: (v) => setValue(Math.round(v)) });
    return () => controls.stop();
  }, [to, delay]);
  return <>{formatCoins(value)}</>;
}

/**
 * One coin: bursts out from the big coin, hangs for a beat, then arcs into the wallet.
 * The coins leave one after another so they land like a stream.
 */
function FlyingCoin({ index, count, from, to, onLanded }: { index: number; count: number; from: Point; to: Point; onLanded: () => void }) {
  const size = 30;
  const [path] = useState(() => {
    const angle = (index / count) * Math.PI * 2 + Math.random() * 0.5;
    const radius = 70 + Math.random() * 70;
    const burst = { x: from.x + Math.cos(angle) * radius, y: from.y + Math.sin(angle) * radius };
    // Bend the flight sideways so the coins swoop instead of moving in a straight line.
    const control = {
      x: (burst.x + to.x) / 2 + (Math.random() - 0.3) * 160,
      y: Math.min(burst.y, to.y) + (burst.y - to.y) * 0.35 - 40 - Math.random() * 60,
    };
    return { burst, control };
  });
  const xs = [from.x, path.burst.x, path.burst.x, path.control.x, to.x].map((v) => v - size / 2);
  const ys = [from.y, path.burst.y, path.burst.y + 6, path.control.y, to.y].map((v) => v - size / 2);

  return (
    <motion.div
      className="absolute left-0 top-0"
      initial={{ x: xs[0], y: ys[0], scale: 0.3, opacity: 0, rotate: 0 }}
      animate={{ x: xs, y: ys, scale: [0.3, 1.15, 1, 0.9, 0.55], opacity: [0, 1, 1, 1, 1], rotate: [0, 120, 180, 420, 720] }}
      transition={{ duration: 1.15, delay: 0.05 + index * 0.075, times: [0, 0.22, 0.38, 0.7, 1], ease: ["easeOut", "linear", "easeIn", "easeIn"] }}
      onAnimationComplete={onLanded}
    >
      <ExpressCoin size={size} />
    </motion.div>
  );
}
