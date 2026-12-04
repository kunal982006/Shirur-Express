// The 20-minute delivery countdown on the order tracking page, like Blinkit / Zomato:
// a big ring with the minutes left that ticks down 20, 19, 18 …
import { Zap } from "lucide-react";
import { FAST_DELIVERY_MINUTES, HOLD_AT_MINUTES, type Countdown } from "@shared/fast-delivery";

function headline(status: string, c: Countdown) {
  if (c.overdue) return { title: "Arriving any moment", sub: "Your delivery partner is almost at your door" };
  if (status === "out_for_delivery") return { title: `Arriving in ${c.minutesLeft} min`, sub: "Your order is on the way" };
  if (c.holding) return { title: "Packing your order", sub: `The restaurant is finishing your food. The timer continues from ${HOLD_AT_MINUTES} min as soon as it's ready.` };
  if (status === "pending" || status === "paid") return { title: `Arriving in ${c.minutesLeft} min`, sub: "Order placed! Sending it to the restaurant" };
  if (["ready_for_pickup", "assigned", "arrived_at_pickup"].includes(status)) return { title: `Arriving in ${c.minutesLeft} min`, sub: "Food is ready. Your delivery partner is picking it up" };
  return { title: `Arriving in ${c.minutesLeft} min`, sub: "The restaurant is preparing your food" };
}

export function DeliveryCountdownCard({ countdown, status, etaMinutes }: { countdown: Countdown; status: string; etaMinutes?: number | null }) {
  const { title, sub } = headline(status, countdown);
  const size = 132;
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  // The ring empties as the minutes run down.
  const left = 1 - countdown.progress;
  const ringColor = countdown.holding ? "#fbbf24" : "#ffffff";

  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 via-green-600 to-emerald-800 p-5 text-white shadow-xl">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" aria-hidden />
      <div className="pointer-events-none absolute -bottom-12 -left-8 h-36 w-36 rounded-full bg-black/10" aria-hidden />

      <div className="relative flex items-center justify-between">
        <span className="inline-flex items-center gap-1 rounded-full bg-yellow-300 px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-emerald-900 shadow">
          <Zap className="h-3.5 w-3.5 fill-emerald-900" /> {FAST_DELIVERY_MINUTES}-min delivery
        </span>
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/80" aria-hidden>
          <span className="h-2 w-2 rounded-full bg-yellow-300 animate-pulse" /> Live
        </span>
      </div>

      <div className="relative mt-4 flex items-center gap-5">
        <div className="relative shrink-0" style={{ width: size, height: size }} role="timer" aria-live="polite" aria-label={`${countdown.minutesLeft} minutes left`}>
          <svg width={size} height={size} className="-rotate-90">
            <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.18)" strokeWidth={stroke} fill="none" />
            <circle
              cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ringColor} strokeWidth={stroke} strokeLinecap="round"
              strokeDasharray={circumference} strokeDashoffset={circumference * (1 - left)}
              style={{ transition: "stroke-dashoffset 1s linear, stroke 0.4s" }}
              className={countdown.holding ? "animate-pulse" : ""}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {countdown.overdue ? (
              <span className="text-3xl font-black leading-none">🛵</span>
            ) : (
              <>
                <span key={countdown.minutesLeft} className="text-5xl font-black leading-none tabular-nums animate-in zoom-in-75 duration-300">
                  {countdown.minutesLeft}
                </span>
                <span className="mt-1 text-xs font-bold uppercase tracking-widest text-white/80">min</span>
              </>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <p className="text-2xl font-extrabold leading-tight">{title}</p>
          <p className="mt-1.5 text-sm leading-snug text-white/85">{sub}</p>
          {status === "out_for_delivery" && etaMinutes ? (
            <p className="mt-2 text-xs text-white/70">Delivery partner is about {etaMinutes} min away</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function DeliveredFastBadge({ minutes }: { minutes: number }) {
  const fast = minutes <= FAST_DELIVERY_MINUTES;
  return (
    <p className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${fast ? "bg-yellow-300 text-emerald-900" : "bg-green-100 text-green-700"}`}>
      <Zap className={`h-4 w-4 ${fast ? "fill-emerald-900" : ""}`} /> Delivered in {minutes} minute{minutes === 1 ? "" : "s"}
    </p>
  );
}
