import { CLOSED_BOOKING_STATUSES } from "./manager";

/** The customer has a bill to pay. It may be made before the work is done. */
export const hasBillToPay = (booking: { status?: string | null; invoice?: { paymentStatus?: string | null } | null }): boolean =>
  !!booking.invoice && !CLOSED_BOOKING_STATUSES.includes(booking.status || "") && (booking.invoice.paymentStatus || "pending") === "pending";
