// The Shirur Express manager: main delivery partner, handles technician bookings
// from start to bill, and adds / removes shops. Rules shared by server and app.

/** Bookings the manager runs: he deals with the customer, the technician only does the work. */
export const MANAGED_SERVICE_TYPES = ["electrician", "plumber", "phone-hub"] as const;

export const isManagedService = (serviceType: string | null | undefined): boolean =>
  (MANAGED_SERVICE_TYPES as readonly string[]).includes(serviceType || "");

export const CLOSED_BOOKING_STATUSES = ["completed", "cancelled", "declined"];

/** Orders the manager can still take: nobody has picked them up yet. */
export const TAKEABLE_ORDER_STATUSES = ["pending", "paid", "accepted", "preparing", "ready_for_pickup"];
/** Kitchen steps the manager can set, and the statuses each one may follow (never backwards). */
export const KITCHEN_STEPS = [
  { status: "accepted", label: "Accept", after: ["pending", "paid"] },
  { status: "preparing", label: "Start preparing", after: ["pending", "paid", "accepted", "assigned"] },
  { status: "ready_for_pickup", label: "Ready for pickup", after: ["pending", "paid", "accepted", "assigned", "preparing"] },
] as const;
export const FINISHED_ORDER_STATUSES = ["delivered", "completed", "cancelled", "declined"];

/** What the manager ticks off on a booking, in this order (after a technician is assigned). */
export const BOOKING_STEPS = ["called", "visited", "task_shown"] as const;
export type BookingStep = (typeof BOOKING_STEPS)[number];

export type BookingVisit = {
  calledAt: string | null;
  visitedAt: string | null;
  taskShownAt: string | null;
  finishedAt: string | null;
};

const STEP_FIELD: Record<BookingStep, keyof BookingVisit> = {
  called: "calledAt",
  visited: "visitedAt",
  task_shown: "taskShownAt",
};

/** The next thing to do on a booking. */
export function nextBookingStep(booking: { status: string | null; providerId: string | null; visit: BookingVisit | null }):
  "assign" | BookingStep | "finish" | "collect_payment" | "done" {
  const status = booking.status || "pending";
  if (CLOSED_BOOKING_STATUSES.includes(status)) return "done";
  if (status === "pending_payment") return "collect_payment";
  if (!booking.providerId) return "assign";
  for (const step of BOOKING_STEPS) if (!booking.visit?.[STEP_FIELD[step]]) return step;
  return "finish";
}
