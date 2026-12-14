import { SMALL_ORDER_FEE_TIERS, smallOrderFeeFor } from "@shared/coupons";

/**
 * One slim line telling the customer how much more to add to save the small order fee,
 * e.g. "Add ₹94 more to save ₹10". Renders nothing once the cart is big enough.
 */
export function SmallOrderFeeNudge({ subtotal, className = "" }: { subtotal: number; className?: string }) {
  const fee = smallOrderFeeFor(subtotal);
  if (fee <= 0 || subtotal <= 0) return null;

  const tierIndex = SMALL_ORDER_FEE_TIERS.findIndex((tier) => subtotal < tier.below);
  const addMore = Math.ceil(SMALL_ORDER_FEE_TIERS[tierIndex].below - subtotal);
  const saving = fee - (SMALL_ORDER_FEE_TIERS[tierIndex + 1]?.fee ?? 0);

  return (
    <p
      className={`mb-1.5 truncate rounded-lg bg-amber-100 px-3 py-1 text-center text-xs font-semibold text-amber-900 shadow-sm dark:bg-amber-950/70 dark:text-amber-200 ${className}`}
      data-testid="small-order-fee-nudge"
    >
      Add ₹{addMore} more to save ₹{saving}
    </p>
  );
}

export default SmallOrderFeeNudge;
