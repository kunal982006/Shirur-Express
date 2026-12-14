import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "wouter";
import { ChevronRight, Lock, Truck } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { haptic } from "@/lib/native-app";
import { playCoinPling, playKaChing, unlockCoinSound } from "@/lib/coin-sound";
import { COINS_FOR_FREE_DELIVERY, coinProgress, formatCoins } from "@shared/coins";
import ExpressCoin from "./ExpressCoin";

/**
 * Express Coins at checkout: the balance, how far it is from a free delivery, what this
 * order earns, and the switch that spends 1000 coins on the delivery fee.
 */
export function CoinCheckoutCard({
  balance,
  earn,
  useCoins,
  onUseCoinsChange,
  deliveryFee,
  deliveryAlreadyFree,
  disabled,
  compact,
  chip,
}: {
  balance: number;
  earn: number;
  useCoins: boolean;
  onUseCoinsChange: (use: boolean) => void;
  deliveryFee: number;
  /** A coupon already makes delivery free, so coins can't be used. */
  deliveryAlreadyFree: boolean;
  disabled?: boolean;
  /** One slim row (balance, what this order earns, the free-delivery switch) for the one-screen checkout. */
  compact?: boolean;
  /** Slim strip for the foot of the checkout receipt: coins left for free delivery, or the switch. */
  chip?: boolean;
}) {
  const [burst, setBurst] = useState(0);
  const progress = coinProgress(balance);
  const canRedeem = progress.freeDeliveries > 0;
  const afterSpend = useCoins ? balance - COINS_FOR_FREE_DELIVERY : balance;
  const afterOrder = afterSpend + earn;
  const unlocksNext = coinProgress(afterOrder).freeDeliveries > coinProgress(afterSpend).freeDeliveries;

  const toggle = (on: boolean) => {
    unlockCoinSound();
    onUseCoinsChange(on);
    if (on) {
      setBurst((b) => b + 1);
      playKaChing();
      haptic("success");
    } else {
      playCoinPling(0);
      haptic("tap");
    }
  };

  if (chip) {
    // Slim strip at the foot of the checkout receipt.
    return (
      <div className="flex items-center gap-2.5 bg-gradient-to-r from-amber-50 to-yellow-50 px-4 py-2 dark:from-amber-950/50 dark:to-yellow-950/30" data-testid="coins-strip">
        <Link href="/coins" className="shrink-0" aria-label="Express Coins"><ExpressCoin size={26} spin /></Link>
        <div className="min-w-0 flex-1">
          {canRedeem ? (
            <p className="text-[13px] font-bold leading-tight text-amber-900 dark:text-amber-200">
              {useCoins ? "🎉 FREE delivery with 1,000 coins" : "Use 1,000 coins for FREE delivery"}
            </p>
          ) : unlocksNext ? (
            <p className="text-[13px] font-bold leading-tight text-amber-900 short:text-xs dark:text-amber-200">🎉 This order unlocks FREE delivery next time</p>
          ) : (
            <p className="whitespace-nowrap text-[13px] leading-tight text-amber-900 short:text-xs dark:text-amber-200">
              Only <b>{formatCoins(progress.neededForNext)} coins</b> left for <b>FREE delivery</b>
            </p>
          )}
          {!canRedeem && (
            <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-900/60" title={earn > 0 ? `+${formatCoins(earn)} coins with this order` : undefined}>
              <div className="h-full bg-gradient-to-r from-amber-400 to-orange-500" style={{ width: `${(progress.towardNext / COINS_FOR_FREE_DELIVERY) * 100}%` }} />
              {/* What this order adds */}
              <div className="h-full animate-pulse bg-green-500" style={{ width: `${(Math.min(earn, progress.neededForNext) / COINS_FOR_FREE_DELIVERY) * 100}%` }} />
            </div>
          )}
        </div>
        {canRedeem ? (
          <Switch
            checked={useCoins}
            onCheckedChange={toggle}
            disabled={disabled || deliveryAlreadyFree}
            className="shrink-0 data-[state=checked]:bg-green-600"
            aria-label="Use coins for free delivery"
            data-testid="switch-use-coins"
          />
        ) : null}
      </div>
    );
  }

  if (compact) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300/70 bg-gradient-to-r from-amber-50 to-yellow-50 px-2.5 py-2 shadow-sm dark:border-amber-700/60 dark:from-amber-950/50 dark:to-yellow-950/30" data-testid="coins-compact">
        <Link href="/coins" className="flex min-w-0 items-center gap-1.5">
          <ExpressCoin size={20} spin />
          <span className="min-w-0 truncate text-xs font-bold text-amber-900 dark:text-amber-200">
            {useCoins ? "FREE delivery 🎉" : canRedeem ? "Free delivery" : `${formatCoins(balance)} coins`}
          </span>
        </Link>
        {canRedeem ? (
          <Switch
            checked={useCoins}
            onCheckedChange={toggle}
            disabled={disabled || deliveryAlreadyFree}
            className="shrink-0 data-[state=checked]:bg-green-600"
            aria-label="Use coins for free delivery"
            data-testid="switch-use-coins"
          />
        ) : (
          <span className="shrink-0 text-[11px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {earn > 0 ? `+${formatCoins(earn)}` : `${formatCoins(progress.towardNext)}/${formatCoins(COINS_FOR_FREE_DELIVERY)}`}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="mb-3 overflow-hidden rounded-xl border-2 border-amber-300/70 bg-gradient-to-br from-amber-50 via-yellow-50 to-orange-50 shadow-sm dark:border-amber-700/60 dark:from-amber-950/50 dark:via-yellow-950/30 dark:to-orange-950/40">
      {/* Header */}
      <Link href="/coins" className="flex items-center justify-between gap-2 px-3 pt-3">
        <span className="flex items-center gap-2">
          <ExpressCoin size={30} spin />
          <span>
            <span className="block text-base font-extrabold leading-tight text-amber-900 dark:text-amber-200">Express Coins</span>
            <span className="block text-[11px] font-medium text-amber-700/80 dark:text-amber-300/80">1 coin for every ₹1 of food</span>
          </span>
        </span>
        <span className="flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-sm font-black tabular-nums text-amber-900 shadow-sm dark:bg-black/30 dark:text-yellow-200">
          <ExpressCoin size={16} /> {formatCoins(balance)}
          <ChevronRight className="h-3.5 w-3.5 opacity-60" />
        </span>
      </Link>

      <div className="space-y-2.5 p-3">
        {/* Progress to the next free delivery */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            <span className="flex items-center gap-1"><Truck className="h-3.5 w-3.5" /> Free delivery at {formatCoins(COINS_FOR_FREE_DELIVERY)} coins</span>
            <span className="tabular-nums">{canRedeem ? "Ready! 🎉" : `${formatCoins(progress.towardNext)} / ${formatCoins(COINS_FOR_FREE_DELIVERY)}`}</span>
          </div>
          <div className="relative h-2.5 overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-900/60">
            <motion.div
              className="coin-sheen absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500"
              initial={{ width: 0 }}
              animate={{ width: `${progress.fraction * 100}%` }}
              transition={{ duration: 0.9, ease: "easeOut" }}
            />
            {/* What this order adds, as a lighter stretch after the bar */}
            {!canRedeem && earn > 0 && (
              <motion.div
                className="absolute inset-y-0 rounded-full bg-yellow-400/45"
                style={{ left: `${progress.fraction * 100}%` }}
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(1 - progress.fraction, earn / COINS_FOR_FREE_DELIVERY) * 100}%` }}
                transition={{ delay: 0.6, duration: 0.6 }}
              />
            )}
          </div>
        </div>

        {/* Spend coins on delivery */}
        {canRedeem ? (
          <div
            className={`relative rounded-lg border-2 p-2.5 transition-colors ${
              useCoins
                ? "border-green-500 bg-green-50 dark:bg-green-950/40"
                : "border-dashed border-amber-400 bg-white/70 dark:bg-black/20"
            } ${deliveryAlreadyFree ? "opacity-60" : ""}`}
          >
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-sm font-bold text-foreground">
                  {useCoins ? "🎉 FREE delivery with coins" : `Use ${formatCoins(COINS_FOR_FREE_DELIVERY)} coins for FREE delivery`}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {deliveryAlreadyFree
                    ? "Delivery is already free with your coupon. Save your coins!"
                    : useCoins
                      ? `You save ₹${deliveryFee}. ${formatCoins(afterSpend)} coins left after this order.`
                      : `Save ₹${deliveryFee} on this order`}
                </span>
              </span>
              <Switch
                checked={useCoins}
                onCheckedChange={toggle}
                disabled={disabled || deliveryAlreadyFree}
                className="data-[state=checked]:bg-green-600"
                aria-label="Use coins for free delivery"
                data-testid="switch-use-coins"
              />
            </label>

            {/* Coins popping out when switched on */}
            <AnimatePresence>
              {burst > 0 && useCoins && (
                <motion.div key={burst} className="pointer-events-none absolute inset-0" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: 0.9, duration: 0.3 }}>
                  {Array.from({ length: 7 }, (_, i) => (
                    <motion.span
                      key={i}
                      className="absolute right-8 top-1/2"
                      initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
                      animate={{ x: (i - 3) * 22, y: [-10, -55 - (i % 3) * 14, -30], scale: 1, opacity: [1, 1, 0] }}
                      transition={{ duration: 0.9, ease: "easeOut", delay: i * 0.03 }}
                    >
                      <ExpressCoin size={18} />
                    </motion.span>
                  ))}
                  <motion.span
                    className="absolute right-4 top-0 text-sm font-black text-red-500"
                    initial={{ y: 0, opacity: 0 }}
                    animate={{ y: -26, opacity: [0, 1, 0] }}
                    transition={{ duration: 1.1 }}
                  >
                    −{formatCoins(COINS_FOR_FREE_DELIVERY)}
                  </motion.span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-amber-300 bg-white/60 p-2.5 dark:border-amber-800 dark:bg-black/20">
            <Lock className="h-4 w-4 shrink-0 text-amber-600" />
            <p className="text-xs text-amber-900 dark:text-amber-200">
              Collect <b className="tabular-nums">{formatCoins(progress.neededForNext)}</b> more coins to unlock <b>FREE delivery</b> (worth ₹{deliveryFee}).
            </p>
          </div>
        )}

        {/* What this order earns */}
        {earn > 0 && (
          <motion.div
            key={earn}
            className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-400 px-2.5 py-2 text-amber-950 shadow-sm"
            initial={{ scale: 0.92, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 15 }}
          >
            <ExpressCoin size={22} shine />
            <p className="text-sm font-bold">
              You'll earn <span className="font-black tabular-nums">+{formatCoins(earn)}</span> coins with this order
              {unlocksNext && <span className="block text-xs font-semibold">🎉 That unlocks FREE delivery on your next order!</span>}
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
}

export default CoinCheckoutCard;
