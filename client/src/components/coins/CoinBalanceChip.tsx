import { useEffect, useRef, useState } from "react";
import { animate, motion, useAnimationControls } from "framer-motion";
import { useLocation } from "wouter";
import { useCoinWallet } from "@/hooks/use-coins";
import { coinProgress, formatCoins } from "@shared/coins";
import ExpressCoin from "./ExpressCoin";

/** Coin balance pill for headers. Taps through to the wallet; bounces when the balance grows. */
export function CoinBalanceChip({ className = "" }: { className?: string }) {
  const [, navigate] = useLocation();
  const { data: wallet } = useCoinWallet();
  const controls = useAnimationControls();
  const [shown, setShown] = useState<number | null>(null);
  const last = useRef<number | null>(null);

  const balance = wallet?.balance;
  useEffect(() => {
    if (balance == null) return;
    const from = last.current;
    last.current = balance;
    if (from == null || from === balance) {
      setShown(balance);
      return;
    }
    const c = animate(from, balance, { duration: 0.8, ease: "easeOut", onUpdate: (v) => setShown(Math.round(v)) });
    if (balance > from) controls.start({ scale: [1, 1.2, 1], transition: { duration: 0.35 } });
    return () => c.stop();
  }, [balance, controls]);

  if (!wallet) return null;
  const ready = coinProgress(wallet.balance).freeDeliveries > 0;

  return (
    <motion.button
      type="button"
      animate={controls}
      onClick={() => navigate("/coins")}
      className={`relative flex h-8 items-center gap-1 rounded-full bg-gradient-to-b from-yellow-200 to-amber-400 pl-0.5 pr-2.5 text-xs font-black tabular-nums text-amber-950 shadow-[0_2px_8px_rgba(245,158,11,0.45)] active:scale-95 sm:h-9 ${className}`}
      aria-label={`Express Coins: ${wallet.balance}${ready ? ", free delivery ready" : ""}`}
    >
      <ExpressCoin size={26} spin />
      {formatCoins(shown ?? wallet.balance)}
      {ready && (
        <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
          <span className="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-white bg-green-500" />
        </span>
      )}
    </motion.button>
  );
}

export default CoinBalanceChip;
