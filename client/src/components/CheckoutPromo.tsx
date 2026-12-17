// Shirur Express's own services, shown as photo banners in the free space of the
// checkout (orders big enough that the "add more" nudge is hidden). One banner at a
// time, changing every few seconds. Everything written here is true in the app today:
// keep it that way when editing. The cart is kept if the customer taps one.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation } from "wouter";
import { ChevronRight, Lightbulb, Zap } from "lucide-react";
import { markReturnToCheckout } from "@/lib/promo-return";

type Promo = {
  href: string;
  kicker: string;
  title: string;
  facts: string[];
  cta: string;
  image?: string; // real photo from the app; the electrician banner is drawn instead
  bg: string;     // left panel colour, fading into the photo
  fade: string;
  chip: string;
};

const PROMOS: Promo[] = [
  {
    href: "/electrician",
    kicker: "Electrician",
    title: "Light gone at night? Don't sit in the dark.",
    facts: ["Local electricians", "Call back in 5 min"],
    cta: "Book",
    bg: "bg-[#0b1736]",
    fade: "from-[#0b1736]",
    chip: "bg-yellow-300 text-slate-900",
  },
  {
    href: "/electrician",
    kicker: "Appliance repair",
    title: "AC, fridge or washing machine broke down?",
    facts: ["Fixed at your doorstep, not at a shop"],
    cta: "Book",
    image: "/images/promo/technician.jpg",
    bg: "bg-[#0f2a5c]",
    fade: "from-[#0f2a5c]",
    chip: "bg-sky-300 text-slate-900",
  },
  {
    href: "/beauty",
    kicker: "Beauty parlour",
    title: "A little me-time for Aai, at home.",
    facts: ["Facial · Waxing", "Home service +₹50"],
    cta: "Explore",
    image: "https://res.cloudinary.com/bjpfhxj7/image/upload/w_420,h_420,c_fill,q_auto,f_auto/v1795229344/shirur-express/salon-menu/fc-3.jpg",
    bg: "bg-[#5b1238]",
    fade: "from-[#5b1238]",
    chip: "bg-pink-200 text-rose-950",
  },
  {
    href: "/no-brokerage",
    kicker: "No brokerage",
    title: "Your new home in Shirur. Keep the brokerage.",
    facts: ["0% brokerage", "Talk to the owner"],
    cta: "See homes",
    image: "https://res.cloudinary.com/mlijtrrb/image/upload/f_auto,q_auto,c_fill,w_420,h_420/v1795031144/cr3jbi7b3vvknv7tuzps.jpg",
    bg: "bg-[#2e1a5e]",
    fade: "from-[#2e1a5e]",
    chip: "bg-violet-200 text-indigo-950",
  },
  {
    href: "/cake-shop",
    kicker: "Cakes",
    title: "Make their birthday a little sweeter.",
    facts: ["Fresh from Shirur bakeries"],
    cta: "Order",
    image: "https://res.cloudinary.com/mlijtrrb/image/upload/f_auto,q_auto,c_fill,w_420,h_420/v1789733770/ltj64qawe3sgxdxjoi4r.png",
    bg: "bg-[#4a1d12]",
    fade: "from-[#4a1d12]",
    chip: "bg-amber-200 text-amber-950",
  },
];

const CHANGE_EVERY_MS = 5000;

// Drawn picture for the electrician banner: a glowing bulb lighting up a dark room.
function NightLight() {
  return (
    <div className="absolute inset-y-0 right-0 flex w-[42%] items-center justify-center overflow-hidden" aria-hidden>
      <div className="absolute h-36 w-36 rounded-full bg-yellow-300/40 blur-2xl" />
      <div className="absolute h-20 w-20 rounded-full bg-yellow-200/60 blur-xl" />
      <Lightbulb className="relative h-14 w-14 fill-yellow-200 text-yellow-100 drop-shadow-[0_0_12px_rgba(253,224,71,0.9)]" strokeWidth={1.5} />
      <Zap className="absolute right-4 top-3 h-5 w-5 fill-yellow-300 text-yellow-300" />
    </div>
  );
}

export default function CheckoutPromo({ className = "" }: { className?: string }) {
  const [, setLocation] = useLocation();
  const [index, setIndex] = useState(() => Math.floor(Math.random() * PROMOS.length));

  useEffect(() => {
    const id = window.setInterval(() => setIndex((i) => (i + 1) % PROMOS.length), CHANGE_EVERY_MS);
    return () => window.clearInterval(id);
  }, []);

  const promo = PROMOS[index];

  return (
    <div className={`relative h-[160px] overflow-hidden rounded-2xl shadow-lg ${className}`}>
      <AnimatePresence initial={false} mode="wait">
        <motion.button
          key={index}
          type="button"
          onClick={() => { markReturnToCheckout(promo.href); setLocation(promo.href); }}
          className={`absolute inset-0 ${promo.bg} text-left text-white`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          aria-label={`${promo.title} ${promo.cta}`}
        >
          {promo.image ? (
            <>
              <img src={promo.image} alt="" loading="lazy" className="absolute inset-y-0 right-0 h-full w-[46%] object-cover" />
              <span className={`absolute inset-y-0 left-[54%] w-[20%] bg-gradient-to-r ${promo.fade} to-transparent`} aria-hidden />
            </>
          ) : (
            <NightLight />
          )}
          <span className="relative flex h-full w-[64%] flex-col justify-center py-2.5 pl-3.5 pr-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/70">{promo.kicker}</span>
            <span className="mt-0.5 line-clamp-2 text-[17px] font-extrabold leading-[1.2]">{promo.title}</span>
            <span className="mt-1 line-clamp-1 text-[11px] font-medium text-white/80">{promo.facts.join(" · ")}</span>
            <span className={`mt-1.5 inline-flex w-fit items-center gap-0.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${promo.chip}`}>
              {promo.cta} <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </span>
        </motion.button>
      </AnimatePresence>
      <div className="pointer-events-none absolute bottom-1.5 right-2 flex gap-1">
        {PROMOS.map((p, i) => (
          <span key={i} className={`h-1 rounded-full bg-white transition-all ${i === index ? "w-3.5 opacity-90" : "w-1 opacity-50"}`} />
        ))}
      </div>
    </div>
  );
}
