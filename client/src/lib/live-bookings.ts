// Which of a customer's service bookings are still going on.
export interface LiveBooking {
  id: string;
  status: string | null;
  serviceType?: string | null;
  scheduledAt?: string | null;
  createdAt?: string | null;
  problem?: { name?: string | null } | null;
}

const LIVE = new Set(["pending", "accepted", "confirmed", "in_progress", "awaiting_otp", "awaiting_billing", "pending_payment"]);
// An old booking nobody ever closed must not stay on the home page forever.
const KEEP_MS = 3 * 24 * 60 * 60 * 1000;

export function liveBookings<T extends LiveBooking>(bookings: T[] | null | undefined, now = Date.now()): T[] {
  if (!Array.isArray(bookings)) return [];
  const time = (value?: string | null) => (value ? new Date(value).getTime() || 0 : 0);
  return bookings.filter((b) => LIVE.has(b.status || "pending") && now - Math.max(time(b.scheduledAt), time(b.createdAt)) < KEEP_MS);
}
