// Live order bar (like Blinkit / Swiggy): while a customer's order is on its way, a bar sits just
// above the bottom menu on every screen, showing the current status and, once the rider has
// picked it up, the arrival time. Tapping it opens the order tracking page.
import { groceryStage } from "@shared/grocery-status";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Bike, ChefHat, CheckCircle2, ChevronRight, PackageCheck, Receipt } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useCartStore } from "@/hooks/use-cart-store";
import api from "@/lib/api";
import { useDeliveryCountdown } from "@/hooks/use-delivery-countdown";
import type { Countdown } from "@shared/fast-delivery";

export interface ActiveOrder {
  id: string;
  orderType: string;
  status: string;
  shopName: string;
  etaMinutes: number | null;
  createdAt: string;
  deliveryMode?: string | null;
  readyAt?: string | null;
  serverNow?: number;
}

// Screens where the bar would get in the way (staff dashboards, checkout, the tracking page itself).
const HIDDEN_PREFIXES = [
  "/order/", "/checkout", "/order-success", "/admin", "/manager", "/provider", "/delivery-partner",
  "/rider", "/runner", "/print-bill", "/menu/", "/login", "/signup", "/invoice",
  "/restaurants/", // restaurant pages have their own floating menu button
];

// The last active orders are kept on this phone so the bar shows the moment the app opens,
// instead of waiting for the server. Only recent orders, and only for the same account.
const SAVED_KEY = "se_active_orders_v1";
const SAVED_MAX_AGE_MS = 3 * 60 * 60 * 1000;

function readActiveOrders(userId?: string): ActiveOrder[] | undefined {
  if (!userId) return undefined;
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY) || "null");
    if (!saved || saved.userId !== userId || Date.now() - saved.savedAt > SAVED_MAX_AGE_MS) return undefined;
    // serverNow is dropped: it was the server clock at save time, not now.
    return (saved.orders as ActiveOrder[])
      .filter((o) => Date.now() - new Date(o.createdAt).getTime() < SAVED_MAX_AGE_MS)
      .map((o) => ({ ...o, serverNow: undefined }));
  } catch {
    return undefined;
  }
}

function saveActiveOrders(userId: string | undefined, orders: ActiveOrder[]) {
  if (!userId) return;
  try { localStorage.setItem(SAVED_KEY, JSON.stringify({ userId, savedAt: Date.now(), orders })); } catch { /* storage unavailable */ }
}

export function describeOrder(o: ActiveOrder, countdown: Countdown | null) {
  // 20-minute delivery: the countdown is the headline, like Blinkit / Zomato.
  if (countdown) {
    const title = countdown.overdue ? "Arriving any moment" : `Arriving in ${countdown.minutesLeft} min`;
    if (o.status === "out_for_delivery") return { icon: Bike, title, sub: "Your delivery partner is on the way" };
    if (countdown.holding) return { icon: ChefHat, title, sub: `${o.shopName} is packing your order` };
    if (o.status === "pending" || o.status === "paid") return { icon: Receipt, title, sub: `Order placed at ${o.shopName}` };
    if (["ready_for_pickup", "assigned", "arrived_at_pickup"].includes(o.status)) return { icon: PackageCheck, title, sub: "Food is ready, being picked up" };
    return { icon: ChefHat, title, sub: `${o.shopName} is preparing your food` };
  }
  if (o.orderType === "grocery" && groceryStage(o.status) === "packaging") {
    return { icon: PackageCheck, title: "Packaging your order", sub: "Your groceries are being packed" };
  }
  switch (o.status) {
    case "pending":
    case "paid":
      return { icon: Receipt, title: "Order placed", sub: `Sent to ${o.shopName}` };
    case "accepted":
      return { icon: CheckCircle2, title: "Order accepted", sub: `${o.shopName} confirmed your order` };
    case "preparing":
      return { icon: ChefHat, title: "Preparing your order", sub: o.shopName };
    case "out_for_delivery":
      return {
        icon: Bike,
        title: o.etaMinutes ? `Arriving in ${o.etaMinutes} min` : "On the way",
        sub: "Your delivery partner is on the way",
      };
    default: // ready_for_pickup, assigned, arrived_at_pickup
      return { icon: PackageCheck, title: "Order ready", sub: "A delivery partner will pick it up shortly" };
  }
}

/** The customer's orders on their way right now, newest first. Shared by this bar and the home page. */
export function useActiveOrders(): ActiveOrder[] | undefined {
  const { user } = useAuth();
  const { data } = useQuery<ActiveOrder[]>({
    queryKey: ["/api/customer/active-orders"],
    queryFn: () => api.get("/customer/active-orders").then((r) => {
      saveActiveOrders(user?.id, r.data);
      return r.data;
    }),
    enabled: !!user?.id,
    // Reopening the app: show the order saved on this phone straight away, then refresh.
    initialData: () => readActiveOrders(user?.id),
    initialDataUpdatedAt: 0,
    // Status changes arrive instantly over the live stream; this keeps the arrival time fresh.
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  return user?.id ? data : undefined;
}

export function ActiveOrderBar() {
  const { user } = useAuth();
  const [location, setLocation] = useLocation();
  // A "View cart" bar takes the same spot while the cart has items.
  const cartCount = useCartStore((s: any) => s.items?.length || 0);
  // The home page shows live orders in a card at its top instead (LiveTrackCards).
  const hidden = cartCount > 0 || location === "/" || HIDDEN_PREFIXES.some((p) => location.startsWith(p));

  const data = useActiveOrders();

  const order = data?.[0];
  const countdown = useDeliveryCountdown(order, order?.serverNow);
  if (!user?.id || hidden || !data || !order) return null;
  const { icon: Icon, title, sub } = describeOrder(order, countdown);
  const more = data.length - 1;

  return (
    <button
      type="button"
      onClick={() => setLocation(`/order/${order.id}/track`)}
      className="fixed left-3 right-3 z-40 mx-auto max-w-md flex items-center gap-3 rounded-2xl bg-green-600 px-4 py-3 text-left text-white shadow-xl active:scale-[0.98] transition-transform md:bottom-4"
      style={{ bottom: "calc(4.5rem + env(safe-area-inset-bottom))" }}
      aria-label={`${title}. Track your order`}
    >
      {countdown && !countdown.overdue ? (
        <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-full bg-yellow-300 text-emerald-900 shadow-inner" aria-hidden>
          <span className="text-lg font-black leading-none tabular-nums">{countdown.minutesLeft}</span>
          <span className="text-[9px] font-bold uppercase leading-none">min</span>
        </span>
      ) : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20">
          <Icon className="h-5 w-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight truncate">{title}</span>
        <span className="block text-xs opacity-90 truncate">
          {sub}{more > 0 ? ` • +${more} more order${more > 1 ? "s" : ""}` : ""}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 opacity-90" />
    </button>
  );
}
