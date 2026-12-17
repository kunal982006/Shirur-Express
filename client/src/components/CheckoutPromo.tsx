// Shirur Express's own services, shown in the free space of the checkout when the
// order is big enough that the "add more" nudge is hidden. One card at a time,
// changing every few seconds. The cart is kept if the customer taps one.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation } from "wouter";
import { Cake, ChevronRight, Home as HomeIcon, Scissors, ShoppingBasket, Wrench, Zap, type LucideIcon } from "lucide-react";

type Promo = { href: string; icon: LucideIcon; kicker: string; title: string; sub: string; cta: string; bg: string; chip: string };

const PROMOS: Promo[] = [
  { href: "/electrician", icon: Zap, kicker: "Home services", title: "Fan or wiring problem?", sub: "Trusted electrician at your door", cta: "Book electrician", bg: "from-amber-500 to-orange-600", chip: "bg-amber-300 text-amber-950" },
  { href: "/cake-shop", icon: Cake, kicker: "Celebrations", title: "Birthday coming up?", sub: "Fresh cake, delivered home", cta: "See cakes", bg: "from-pink-500 to-rose-600", chip: "bg-pink-200 text-rose-900" },
  { href: "/plumber", icon: Wrench, kicker: "Home services", title: "Leaking tap or pipe?", sub: "A plumber comes to fix it", cta: "Book plumber", bg: "from-sky-500 to-blue-700", chip: "bg-sky-200 text-blue-950" },
  { href: "/beauty", icon: Scissors, kicker: "Beauty", title: "Salon at home", sub: "Facial, waxing, makeup & more", cta: "Explore beauty", bg: "from-fuchsia-500 to-purple-700", chip: "bg-fuchsia-200 text-purple-950" },
  { href: "/grocery", icon: ShoppingBasket, kicker: "Daily needs", title: "Groceries delivered", sub: "Daily needs from local stores", cta: "Shop groceries", bg: "from-emerald-500 to-green-700", chip: "bg-emerald-200 text-green-950" },
  { href: "/no-brokerage", icon: HomeIcon, kicker: "Properties", title: "Need a home in Shirur?", sub: "Rent or buy, no brokerage", cta: "See properties", bg: "from-violet-500 to-indigo-700", chip: "bg-violet-200 text-indigo-950" },
];

const CHANGE_EVERY_MS = 4500;

export default function CheckoutPromo({ className = "" }: { className?: string }) {
  const [, setLocation] = useLocation();
  const [index, setIndex] = useState(() => Math.floor(Math.random() * PROMOS.length));

  useEffect(() => {
    const id = window.setInterval(() => setIndex((i) => (i + 1) % PROMOS.length), CHANGE_EVERY_MS);
    return () => window.clearInterval(id);
  }, []);

  const promo = PROMOS[index];
  const Icon = promo.icon;

  return (
    <div className={`relative h-[92px] overflow-hidden rounded-2xl shadow-md ${className}`}>
      <AnimatePresence initial={false} mode="wait">
        <motion.button
          key={promo.href}
          type="button"
          onClick={() => setLocation(promo.href)}
          className={`absolute inset-0 flex items-center gap-3 bg-gradient-to-br ${promo.bg} px-3.5 text-left text-white`}
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -40 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          aria-label={`${promo.title}. ${promo.cta}`}
        >
          <span aria-hidden className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-white/15" />
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 ring-1 ring-white/30">
            <Icon className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-white/80">{promo.kicker}</span>
            <span className="block truncate text-[15px] font-extrabold leading-tight">{promo.title}</span>
            <span className="block truncate text-xs text-white/85">{promo.sub}</span>
          </span>
          <span className={`relative flex shrink-0 items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[11px] font-extrabold ${promo.chip}`}>
            {promo.cta.split(" ")[0]} <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </motion.button>
      </AnimatePresence>
      <div className="pointer-events-none absolute bottom-1.5 left-0 right-0 flex justify-center gap-1">
        {PROMOS.map((p, i) => (
          <span key={p.href} className={`h-1 rounded-full bg-white transition-all ${i === index ? "w-3.5 opacity-90" : "w-1 opacity-40"}`} />
        ))}
      </div>
    </div>
  );
}
