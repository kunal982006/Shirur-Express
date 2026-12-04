import { motion } from "framer-motion";
import { useCoinWallet } from "@/hooks/use-coins";
import { COINS_FOR_FREE_DELIVERY, coinProgress, formatCoins } from "@shared/coins";
import ExpressCoin from "./ExpressCoin";

/**
 * Thin strip above a "View Cart" bar: coins this cart will earn and how close the
 * customer is to a free delivery. Shown only to signed-in customers.
 */
export function CoinCartStrip({ cartTotal, className = "" }: { cartTotal: number; className?: string }) {
  const { data: wallet } = useCoinWallet();
  if (!wallet) return null;
  const earn = Math.max(0, Math.floor(cartTotal));
  const progress = coinProgress(wallet.balance);
  const unlocks = !progress.freeDeliveries && wallet.balance + earn >= COINS_FOR_FREE_DELIVERY;

  return (
    <motion.div
      key={earn}
      initial={{ y: 6, opacity: 0.4 }}
      animate={{ y: 0, opacity: 1 }}
      className={`coin-sheen relative mb-1.5 flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 px-3 py-1.5 text-amber-950 shadow-md ${className}`}
    >
      <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold">
        <ExpressCoin size={18} spin />
        <span className="truncate">+{formatCoins(earn)} Express Coins on this order</span>
      </span>
      <span className="shrink-0 text-[11px] font-extrabold tabular-nums">
        {progress.freeDeliveries > 0
          ? "🚚 Free delivery ready!"
          : unlocks
            ? "🎉 Unlocks free delivery"
            : `${formatCoins(progress.towardNext)}/${formatCoins(COINS_FOR_FREE_DELIVERY)}`}
      </span>
    </motion.div>
  );
}

export default CoinCartStrip;
