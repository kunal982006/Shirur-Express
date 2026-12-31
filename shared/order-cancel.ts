// When a customer may cancel their own order: only while the shop has not accepted it yet.

/** Just placed: "pending" is cash on delivery, "paid" is an online order whose payment came in. */
export const CUSTOMER_CANCELLABLE_STATUSES = ["pending", "paid"] as const;

type CancelInfo = { status?: string | null; riderId?: string | null; razorpayPaymentId?: string | null };

export function canCustomerCancel(order: CancelInfo): boolean {
  return CUSTOMER_CANCELLABLE_STATUSES.includes(order.status as any) && !order.riderId;
}

/** Money was taken online, so a cancelled order needs a refund. */
export const isPaidOnline = (order: CancelInfo): boolean =>
  order.status === "paid" || !!order.razorpayPaymentId?.startsWith("pay_");
