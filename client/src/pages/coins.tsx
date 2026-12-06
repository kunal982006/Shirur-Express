import { useEffect, useState } from "react";
import { animate, motion } from "framer-motion";
import { Link, useLocation } from "wouter";
import { ArrowLeft, Loader2, ShoppingBag, Truck, UtensilsCrossed, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCoinWallet, type CoinHistoryEntry } from "@/hooks/use-coins";
import { isCoinSoundMuted, playCoinPling, setCoinSoundMuted, unlockCoinSound } from "@/lib/coin-sound";
import { COINS_FOR_FREE_DELIVERY, coinProgress, formatCoins } from "@shared/coins";
import { DELIVERY_FEE } from "@shared/coupons";
import ExpressCoin from "@/components/coins/ExpressCoin";

export default function CoinsPage() {
  const [, setLocation] = useLocation();
  const { user, isLoading } = useAuth();
  const { data: wallet, isLoading: walletLoading } = useCoinWallet();
  const [muted, setMuted] = useState(isCoinSoundMuted);
  const [shown, setShown] = useState(0);

  const balance = wallet?.balance ?? 0;
  const progress = coinProgress(balance);

  // Balance counts up like a score when the page opens.
  useEffect(() => {
    if (!wallet) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShown(wallet.balance);
      return;
    }
    const controls = animate(0, wallet.balance, { duration: 1.2, ease: "easeOut", onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [wallet?.balance]);

  if (!isLoading && !user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <ExpressCoin size={88} spin shine className="mx-auto mb-4" />
        <h1 className="text-2xl font-black">Express Coins</h1>
        <p className="mt-2 text-muted-foreground">Sign in to collect coins on every food order and unlock free delivery.</p>
        <Button className="mt-6" onClick={() => setLocation("/login")}>Sign in</Button>
      </div>
    );
  }

  const toggleSound = () => {
    const next = !muted;
    setCoinSoundMuted(next);
    setMuted(next);
    if (!next) {
      unlockCoinSound();
      playCoinPling(4);
    }
  };

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 pb-28 pt-4">
      <div className="mb-3 flex items-center justify-between">
        <Button variant="ghost" className="-ml-2 h-8 px-2" onClick={() => (window.history.length > 1 ? window.history.back() : setLocation("/"))}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Back
        </Button>
        <Button variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={toggleSound} aria-pressed={!muted}>
          {muted ? <VolumeX className="mr-1.5 h-4 w-4" /> : <Volume2 className="mr-1.5 h-4 w-4" />}
          Coin sounds {muted ? "off" : "on"}
        </Button>
      </div>

      {/* Hero: balance */}
      <motion.div
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-400 via-yellow-400 to-orange-400 p-5 text-amber-950 shadow-[0_14px_40px_rgba(245,158,11,0.35)]"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
      >
        <div className="coin-rays pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-60" />
        <div className="relative flex items-center gap-4">
          <motion.div initial={{ scale: 0, rotate: -120 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 200, damping: 12 }}>
            <ExpressCoin size={84} spin shine />
          </motion.div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-900/80">Your Express Coins</p>
            {walletLoading ? (
              <Loader2 className="mt-2 h-8 w-8 animate-spin" />
            ) : (
              <p className="text-5xl font-black leading-none tabular-nums drop-shadow-[0_2px_0_rgba(255,255,255,0.5)]">{formatCoins(shown)}</p>
            )}
            <p className="mt-1 text-sm font-semibold text-amber-900/80">1 coin for every ₹1 of food</p>
          </div>
        </div>

        <div className="relative mt-5 rounded-2xl bg-white/45 p-3 backdrop-blur-sm">
          <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-1"><Truck className="h-4 w-4" /> Next free delivery</span>
            <span className="tabular-nums">
              {progress.freeDeliveries > 0 ? `${formatCoins(COINS_FOR_FREE_DELIVERY)} / ${formatCoins(COINS_FOR_FREE_DELIVERY)}` : `${formatCoins(progress.towardNext)} / ${formatCoins(COINS_FOR_FREE_DELIVERY)}`}
            </span>
          </div>
          <div className="h-3.5 overflow-hidden rounded-full bg-amber-900/20">
            <motion.div
              className="coin-sheen relative h-full rounded-full bg-gradient-to-r from-white via-yellow-100 to-white"
              initial={{ width: 0 }}
              animate={{ width: `${progress.fraction * 100}%` }}
              transition={{ duration: 1.2, ease: "easeOut", delay: 0.2 }}
            />
          </div>
          <p className="mt-2 text-sm font-bold">
            {progress.freeDeliveries > 0
              ? `🎉 ${progress.freeDeliveries} free deliver${progress.freeDeliveries === 1 ? "y" : "ies"} ready! Switch it on at checkout.`
              : `${formatCoins(progress.neededForNext)} more coins for a FREE delivery (worth ₹${DELIVERY_FEE})`}
          </p>
        </div>
      </motion.div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button asChild className="h-11 bg-green-600 font-bold text-white hover:bg-green-700">
          <Link href="/restaurants"><UtensilsCrossed className="mr-2 h-4 w-4" /> Restaurants</Link>
        </Button>
        <Button asChild variant="outline" className="h-11 font-bold">
          <Link href="/street-food"><ShoppingBag className="mr-2 h-4 w-4" /> Street food</Link>
        </Button>
      </div>

      {/* How it works */}
      <section className="mt-6">
        <h2 className="mb-2 text-lg font-extrabold">How it works</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            { icon: <UtensilsCrossed className="h-5 w-5" />, title: "Order food", text: "Restaurants and street food. Biryani for ₹130 earns 130 coins." },
            { icon: <ExpressCoin size={22} />, title: "Claim your coins", text: "Tap Claim after ordering and watch them land in your wallet." },
            { icon: <Truck className="h-5 w-5" />, title: `${formatCoins(COINS_FOR_FREE_DELIVERY)} = free delivery`, text: "Switch on coins at checkout to skip the delivery fee." },
          ].map((step, i) => (
            <motion.div
              key={step.title}
              className="rounded-2xl border bg-card p-3"
              initial={{ y: 16, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.15 + i * 0.1 }}
            >
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">{step.icon}</div>
              <p className="font-bold">{step.title}</p>
              <p className="text-xs text-muted-foreground">{step.text}</p>
            </motion.div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Coins from a cancelled or declined order are taken back, and coins spent on such an order are returned.
        </p>
      </section>

      {/* History */}
      <section className="mt-6">
        <h2 className="mb-2 text-lg font-extrabold">Coin history</h2>
        {walletLoading ? (
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
        ) : !wallet || wallet.history.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            No coins yet. Order food to start collecting!
          </div>
        ) : (
          <div className="space-y-2">
            {wallet.history.map((entry, i) => (
              <HistoryRow key={entry.id} entry={entry} index={i} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function HistoryRow({ entry, index }: { entry: CoinHistoryEntry; index: number }) {
  const earn = entry.kind === "earn";
  const date = new Date(entry.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const reversedText = earn ? "Order cancelled: coins taken back" : "Order cancelled: coins returned";
  return (
    <motion.div
      className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3"
      initial={{ x: -12, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ delay: Math.min(index, 10) * 0.04 }}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${earn ? "bg-amber-100 dark:bg-amber-900/40" : "bg-green-100 dark:bg-green-900/40"}`}>
          {earn ? <ExpressCoin size={22} /> : <Truck className="h-4 w-4 text-green-700" />}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {earn ? `Earned on ${entry.shopName || (entry.orderType === "street_food" ? "street food" : "restaurant")} order` : "Free delivery"}
          </p>
          <p className="text-xs text-muted-foreground">
            {entry.counts ? date : reversedText} · #{entry.orderId.slice(-6).toUpperCase()}
          </p>
        </div>
      </div>
      <span
        className={`shrink-0 text-base font-black tabular-nums ${
          !entry.counts ? "text-muted-foreground line-through" : earn ? "text-amber-600" : "text-green-700"
        }`}
      >
        {earn ? "+" : "−"}{formatCoins(entry.coins)}
      </span>
    </motion.div>
  );
}
