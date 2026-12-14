import { SMALL_ORDER_FEE_TIERS, smallOrderFeeFor } from "@shared/coupons";

const FIRST_TIER = SMALL_ORDER_FEE_TIERS[0];
const LAST_TIER = SMALL_ORDER_FEE_TIERS[SMALL_ORDER_FEE_TIERS.length - 1];

/**
 * Tells the customer, in Marathi, why a small order fee is charged and exactly how
 * much more to add to save it. Renders nothing once the cart is big enough.
 */
export function SmallOrderFeeNudge({ subtotal, className = "" }: { subtotal: number; className?: string }) {
  const fee = smallOrderFeeFor(subtotal);
  if (fee <= 0 || subtotal <= 0) return null;

  const tierIndex = SMALL_ORDER_FEE_TIERS.findIndex((tier) => subtotal < tier.below);
  const tier = SMALL_ORDER_FEE_TIERS[tierIndex];
  const addMore = Math.ceil(tier.below - subtotal);
  const feeAfter = SMALL_ORDER_FEE_TIERS[tierIndex + 1]?.fee ?? 0;
  const saving = fee - feeAfter;
  const addForAll = Math.ceil(LAST_TIER.below - subtotal);
  const progress = Math.min(100, Math.max(4, (subtotal / LAST_TIER.below) * 100));

  return (
    <div
      className={`mb-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 shadow-md dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100 ${className}`}
      data-testid="small-order-fee-nudge"
    >
      <p className="text-[13px] font-extrabold leading-snug">
        🎁 फक्त ₹{addMore} चे आणखी पदार्थ घाला, ₹{saving} वाचवा!
      </p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-amber-200 dark:bg-amber-900">
        <div className="h-full rounded-full bg-green-600 transition-all" style={{ width: `${progress}%` }} />
      </div>
      <p className="mt-1 text-[11px] font-medium leading-snug opacity-90">
        ₹{FIRST_TIER.below} पेक्षा कमी order वर ₹{FIRST_TIER.fee} Small Order Fee लागते.
        {feeAfter > 0
          ? ` ₹${addForAll} आणखी घातल्यास पूर्ण ₹${fee} वाचतील.`
          : ` ₹${LAST_TIER.below}+ order वर ही fee नाही.`}
      </p>
    </div>
  );
}

export default SmallOrderFeeNudge;
