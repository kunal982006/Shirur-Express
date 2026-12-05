import { motion } from "framer-motion";
import { Link } from "wouter";
import { ChevronRight } from "lucide-react";
import { useCoinWallet } from "@/hooks/use-coins";
import { COINS_FOR_FREE_DELIVERY, coinProgress, formatCoins } from "@shared/coins";
import ExpressCoin from "./ExpressCoin";

/** Wallet card for the Profile page; opens the full Express Coins page. */
export function CoinWalletBanner() {
  const { data: wallet } = useCoinWallet();
  if (!wallet) return null;
  const progress = coinProgress(wallet.balance);

  return (
    <Link href="/coins" className="mb-6 block">
      <motion.div
        className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-400 p-4 text-amber-950 shadow-lg active:scale-[0.99]"
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
      >
        <div className="coin-rays pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full opacity-50" />
        <div className="relative flex items-center gap-3">
          <ExpressCoin size={52} spin shine />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-amber-900/80">Express Coins wallet</p>
            <p className="text-3xl font-black leading-none tabular-nums">{formatCoins(wallet.balance)}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-amber-900/20">
              <motion.div
                className="coin-sheen relative h-full rounded-full bg-white"
                initial={{ width: 0 }}
                animate={{ width: `${progress.fraction * 100}%` }}
                transition={{ duration: 1, ease: "easeOut" }}
              />
            </div>
            <p className="mt-1 text-xs font-bold">
              {progress.freeDeliveries > 0
                ? `🎉 Free delivery ready (${formatCoins(COINS_FOR_FREE_DELIVERY)} coins)`
                : `${formatCoins(progress.neededForNext)} more for free delivery`}
            </p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0" />
        </div>
      </motion.div>
    </Link>
  );
}

export default CoinWalletBanner;
