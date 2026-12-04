// 20-minute food delivery: the countdown customers see after ordering from a restaurant
// or a street food stall.
//
// The clock starts when the order is placed and counts down 20, 19, 18 … minutes.
// If the shop hasn't marked the food ready by the time 8 minutes are left, the
// countdown holds at 8 until it is ready (ready_at is set by a database trigger when
// the shop taps Ready, or when a rider picks the order up). Then it carries on from
// where it stopped. Scheduled orders and grocery orders don't get the countdown.

export const FAST_DELIVERY_MINUTES = 20;
/** The countdown waits here until the food is ready. */
export const HOLD_AT_MINUTES = 8;

const MINUTE = 60_000;
const TOTAL_MS = FAST_DELIVERY_MINUTES * MINUTE;
const HOLD_AFTER_MS = (FAST_DELIVERY_MINUTES - HOLD_AT_MINUTES) * MINUTE;

const FAST_ORDER_TYPES = new Set(["restaurant", "street_food"]);
const FINISHED = new Set(["delivered", "cancelled", "declined", "payment_pending"]);

export interface CountdownOrder {
  orderType?: string | null;
  status?: string | null;
  deliveryMode?: string | null;
  createdAt?: string | Date | null;
  readyAt?: string | Date | null;
  deliveredAt?: string | Date | null;
}

const ms = (d: string | Date | null | undefined) => (d ? new Date(d).getTime() : NaN);

/** Food orders for "now" (not scheduled) get the 20-minute countdown. */
export function hasFastDelivery(order: CountdownOrder): boolean {
  return FAST_ORDER_TYPES.has(order.orderType || "") && (order.deliveryMode || "now") !== "scheduled" && Number.isFinite(ms(order.createdAt));
}

export interface Countdown {
  /** Whole minutes to show: 20 … 1. */
  minutesLeft: number;
  /** Exact time left, for smooth progress rings. Never below 0. */
  remainingMs: number;
  /** 0 when just placed, 1 at the 20-minute mark. */
  progress: number;
  /** Waiting at 8 minutes for the shop to finish the food. */
  holding: boolean;
  /** Countdown ran out and the order hasn't arrived yet. */
  overdue: boolean;
}

/** Where the countdown is now. null when the order has no countdown or is finished. */
export function deliveryCountdown(order: CountdownOrder, nowMs: number): Countdown | null {
  if (!hasFastDelivery(order) || FINISHED.has(order.status || "")) return null;
  const placed = ms(order.createdAt);
  const elapsed = Math.max(0, nowMs - placed);
  const ready = ms(order.readyAt);

  let remainingMs: number;
  let holding = false;
  if (!Number.isFinite(ready)) {
    remainingMs = TOTAL_MS - elapsed;
    if (remainingMs <= HOLD_AT_MINUTES * MINUTE) {
      remainingMs = HOLD_AT_MINUTES * MINUTE;
      holding = true;
    }
  } else {
    // Time spent waiting at 8 minutes doesn't count.
    const heldFor = Math.max(0, Math.min(ready, nowMs) - (placed + HOLD_AFTER_MS));
    remainingMs = TOTAL_MS - (elapsed - heldFor);
  }

  const overdue = remainingMs <= 0;
  remainingMs = Math.max(0, remainingMs);
  return {
    minutesLeft: Math.max(1, Math.ceil(remainingMs / MINUTE)),
    remainingMs,
    progress: Math.min(1, Math.max(0, 1 - remainingMs / TOTAL_MS)),
    holding,
    overdue,
  };
}

/** Whole minutes from order to doorstep, for "Delivered in 17 minutes". */
export function deliveredInMinutes(order: CountdownOrder): number | null {
  const placed = ms(order.createdAt);
  const delivered = ms(order.deliveredAt);
  if (!Number.isFinite(placed) || !Number.isFinite(delivered) || delivered < placed) return null;
  return Math.max(1, Math.round((delivered - placed) / MINUTE));
}
