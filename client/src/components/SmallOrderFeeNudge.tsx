import { Link } from "wouter";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SMALL_ORDER_FEE_TIERS, smallOrderFeeFor } from "@shared/coupons";

/**
 * Checkout only: one short line ("Add ₹44 more to save ₹7") with an "Add more" button
 * back to the shop's menu. Renders nothing once the cart is big enough.
 */
export function SmallOrderFeeNudge({ subtotal, menuPath, className = "" }: { subtotal: number; menuPath: string; className?: string }) {
  const fee = smallOrderFeeFor(subtotal);
  if (fee <= 0 || subtotal <= 0) return null;

  const tierIndex = SMALL_ORDER_FEE_TIERS.findIndex((tier) => subtotal < tier.below);
  const addMore = Math.ceil(SMALL_ORDER_FEE_TIERS[tierIndex].below - subtotal);
  const saving = fee - (SMALL_ORDER_FEE_TIERS[tierIndex + 1]?.fee ?? 0);

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-2.5 py-1.5 dark:bg-amber-950/40 ${className}`}
      data-testid="small-order-fee-nudge"
    >
      <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
        Add ₹{addMore} more to save ₹{saving}
      </span>
      <Button asChild size="sm" variant="outline" className="h-7 shrink-0 gap-1 border-amber-400 px-2.5 text-xs font-bold text-amber-900 dark:text-amber-200">
        <Link href={menuPath} data-testid="button-add-more">
          <Plus className="h-3.5 w-3.5" /> Add more
        </Link>
      </Button>
    </div>
  );
}

/** Menu page of the shop the cart is from, for the "Add more" button. */
export function menuPathForCart(items: { itemType?: string; providerId?: string }[]): string {
  const first = items.find((item) => item.providerId) ?? items[0];
  const id = first?.providerId;
  switch (first?.itemType) {
    case "restaurant": return id ? `/restaurants/${id}` : "/restaurants";
    case "street_food": return id ? `/street-food/${id}` : "/";
    case "cake": return id ? `/cake-shop-menu/${id}` : "/cake-shop";
    case "grocery": return "/grocery";
    default: return "/";
  }
}

export default SmallOrderFeeNudge;
