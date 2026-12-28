// Top of the home page: a tracking card for every order or booking that is live right now.
// Nothing shows when the customer has none, so there is no idle "Track an order" button.
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { CalendarCheck, ChevronRight, IndianRupee, Wrench, type LucideIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useDeliveryCountdown } from "@/hooks/use-delivery-countdown";
import api from "@/lib/api";
import { describeOrder, useActiveOrders, type ActiveOrder } from "@/components/ActiveOrderBar";
import { liveBookings, type LiveBooking } from "@/lib/live-bookings";

const MAX_CARDS = 2;

function TrackCard({ icon: Icon, minutes, title, sub, step, onClick }: {
  icon: LucideIcon; minutes?: number; title: string; sub: string; step: number; onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: -14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      onClick={onClick}
      aria-label={`${title}. ${sub}. Track`}
      className="block w-full rounded-2xl bg-gradient-to-r from-[#0B6B2B] to-[#16A34A] px-3 py-2.5 text-left text-white shadow-md active:scale-[0.99]"
      data-testid="live-track-card"
    >
      <span className="flex items-center gap-3">
        {minutes != null ? (
          <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-full bg-yellow-300 text-emerald-900" aria-hidden>
            <span className="text-base font-black leading-none tabular-nums">{minutes}</span>
            <span className="text-[8px] font-bold uppercase leading-none">min</span>
          </span>
        ) : (
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/20"><Icon className="h-5 w-5" /></span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-extrabold leading-tight">{title}</span>
          <span className="mt-0.5 block truncate text-[11px] text-white/90">{sub}</span>
        </span>
        <span className="inline-flex shrink-0 items-center rounded-full bg-white py-1 pl-2.5 pr-1.5 text-[11px] font-bold text-[#0B6B2B]">
          Track <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </span>
      <span className="mt-2 grid grid-cols-4 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((n) => <span key={n} className={`h-1 rounded-full ${n <= step ? "bg-yellow-300" : "bg-white/25"}`} />)}
      </span>
    </motion.button>
  );
}

function orderStep(status: string): number {
  if (status === "out_for_delivery") return 4;
  if (["preparing", "ready_for_pickup", "assigned", "arrived_at_pickup"].includes(status)) return 3;
  return status === "accepted" ? 2 : 1;
}

function OrderTrackCard({ order }: { order: ActiveOrder }) {
  const [, navigate] = useLocation();
  const countdown = useDeliveryCountdown(order, order.serverNow);
  const { icon, title, sub } = describeOrder(order, countdown);
  return (
    <TrackCard
      icon={icon}
      minutes={countdown && !countdown.overdue ? countdown.minutesLeft : undefined}
      title={title}
      sub={sub}
      step={orderStep(order.status)}
      onClick={() => navigate(`/order/${order.id}/track`)}
    />
  );
}

const BOOKING_TEXT: Record<string, { title: string; step: number; icon: LucideIcon }> = {
  pending: { title: "Booking received", step: 1, icon: CalendarCheck },
  accepted: { title: "Booking accepted", step: 2, icon: CalendarCheck },
  confirmed: { title: "Booking confirmed", step: 2, icon: CalendarCheck },
  in_progress: { title: "Work in progress", step: 3, icon: Wrench },
  awaiting_otp: { title: "Share the OTP with the technician", step: 3, icon: Wrench },
  awaiting_billing: { title: "Work done, bill is being made", step: 3, icon: Wrench },
  pending_payment: { title: "Bill ready, payment pending", step: 4, icon: IndianRupee },
};

function BookingTrackCard({ booking }: { booking: LiveBooking }) {
  const [, navigate] = useLocation();
  const { title, step, icon } = BOOKING_TEXT[booking.status || "pending"] || BOOKING_TEXT.pending;
  const service = (booking.serviceType || "service").replace(/[-_]/g, " ");
  const what = booking.problem?.name || service.charAt(0).toUpperCase() + service.slice(1);
  return <TrackCard icon={icon} title={title} sub={what} step={step} onClick={() => navigate("/my-bookings?tab=services")} />;
}

export function LiveTrackCards() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const orders = useActiveOrders() || [];
  const { data } = useQuery<LiveBooking[]>({
    queryKey: ["/api/customer/my-bookings"],
    queryFn: () => api.get("/customer/my-bookings").then((r) => r.data),
    enabled: !!user?.id,
    refetchOnMount: "always", // a booking made a moment ago must show at once
    refetchInterval: 60 * 1000,
  });
  if (!user?.id) return null;

  const cards = [
    ...orders.map((order) => <OrderTrackCard key={order.id} order={order} />),
    ...liveBookings(data).map((booking) => <BookingTrackCard key={booking.id} booking={booking} />),
  ];
  if (!cards.length) return null;
  const more = cards.length - MAX_CARDS;
  return (
    <section aria-label="Your live orders and bookings" className="space-y-1.5">
      {cards.slice(0, MAX_CARDS)}
      {more > 0 && (
        <button className="w-full py-0.5 text-center text-xs font-bold text-primary" onClick={() => navigate("/my-bookings")}>
          +{more} more · See all
        </button>
      )}
    </section>
  );
}
