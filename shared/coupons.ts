// Coupon pricing shared by the checkout page and the server.
// The server always re-checks the coupon and re-computes the total with these same
// functions, so what the customer sees at checkout is what they are charged.

/** Flat delivery fee on every order. */
export const DELIVERY_FEE = 20;
/** Flat convenience fee on every order. */
export const CONVENIENCE_FEE = 2;

/**
 * Extra fee on small carts, so every order still covers the rider's pay.
 * Tiers are checked in order: the first one whose `below` the item subtotal is under applies.
 */
export const SMALL_ORDER_FEE_TIERS = [
  { below: 150, fee: 20 },
  { below: 250, fee: 10 },
] as const;

/** Small order fee for an item subtotal (0 once the cart is big enough). */
export function smallOrderFeeFor(subtotal: number): number {
  return SMALL_ORDER_FEE_TIERS.find((tier) => subtotal < tier.below)?.fee ?? 0;
}

/** How much more to add to the cart to lower the small order fee, and what it becomes then. */
export function smallOrderFeeNextStep(subtotal: number): { addMore: number; feeAfter: number } | null {
  const tierIndex = SMALL_ORDER_FEE_TIERS.findIndex((tier) => subtotal < tier.below);
  if (tierIndex < 0) return null;
  const tier = SMALL_ORDER_FEE_TIERS[tierIndex];
  return {
    addMore: Math.round((tier.below - subtotal + Number.EPSILON) * 100) / 100,
    feeAfter: SMALL_ORDER_FEE_TIERS[tierIndex + 1]?.fee ?? 0,
  };
}

export const COUPON_DISCOUNT_TYPES = ["percent", "flat", "free_delivery"] as const;
export type CouponDiscountType = typeof COUPON_DISCOUNT_TYPES[number];

/**
 * Which orders a coupon works on. "food" = restaurants and street food;
 * "grocery" = everything ordered through the grocery checkout (GMart, cakes).
 */
export const COUPON_SCOPES = ["all", "food", "grocery"] as const;
export type CouponScope = typeof COUPON_SCOPES[number];
export type OrderScope = Exclude<CouponScope, "all">;

/** The parts of a coupon that decide how much it takes off. */
export interface CouponRules {
  code: string;
  discountType: CouponDiscountType;
  /** Percent (1–100) for "percent", rupees for "flat", unused for "free_delivery". */
  discountValue: number;
  /** Largest discount a "percent" coupon can give, in rupees. null = no cap. */
  maxDiscount: number | null;
  /** Item subtotal needed to use the coupon, in rupees. */
  minOrderAmount: number;
}

export interface OrderPricing {
  subtotal: number;
  deliveryFee: number;
  convenienceFee: number;
  /** Extra fee on small carts (see SMALL_ORDER_FEE_TIERS). Coupons and coins don't waive it. */
  smallOrderFee: number;
  /** Taken off the items. */
  itemDiscount: number;
  /** Taken off the delivery fee. */
  deliveryDiscount: number;
  /** itemDiscount + deliveryDiscount. */
  discount: number;
  total: number;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Codes are stored and compared in upper case, without spaces. */
export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export const COUPON_CODE_PATTERN = /^[A-Z0-9_-]{3,30}$/;

/** Price an order, with or without a coupon. Does not check whether the coupon may be used. */
export function priceOrder(subtotalIn: number, coupon?: CouponRules | null): OrderPricing {
  const subtotal = round2(Math.max(0, subtotalIn));
  const deliveryFee = DELIVERY_FEE;
  const convenienceFee = CONVENIENCE_FEE;
  const smallOrderFee = smallOrderFeeFor(subtotal);
  let itemDiscount = 0;
  let deliveryDiscount = 0;

  if (coupon && subtotal >= coupon.minOrderAmount) {
    if (coupon.discountType === "percent") {
      itemDiscount = (subtotal * Math.min(Math.max(coupon.discountValue, 0), 100)) / 100;
      if (coupon.maxDiscount != null && coupon.maxDiscount > 0) itemDiscount = Math.min(itemDiscount, coupon.maxDiscount);
    } else if (coupon.discountType === "flat") {
      itemDiscount = Math.max(coupon.discountValue, 0);
    } else if (coupon.discountType === "free_delivery") {
      deliveryDiscount = deliveryFee;
    }
    itemDiscount = round2(Math.min(itemDiscount, subtotal));
  }

  const discount = round2(itemDiscount + deliveryDiscount);
  const total = round2(subtotal + deliveryFee + convenienceFee + smallOrderFee - discount);
  return { subtotal, deliveryFee, convenienceFee, smallOrderFee, itemDiscount, deliveryDiscount, discount, total };
}

const rupee = (n: number) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** Short customer-facing text, e.g. "20% off up to ₹100 on orders of ₹199+". */
export function describeCoupon(c: CouponRules): string {
  let text =
    c.discountType === "percent"
      ? `${c.discountValue}% off${c.maxDiscount ? ` up to ${rupee(c.maxDiscount)}` : ""}`
      : c.discountType === "flat"
        ? `${rupee(c.discountValue)} off`
        : "Free delivery";
  if (c.minOrderAmount > 0) text += ` on orders of ${rupee(c.minOrderAmount)}+`;
  return text;
}

export function scopeLabel(scope: CouponScope): string {
  return scope === "food" ? "Food orders" : scope === "grocery" ? "Grocery & cakes" : "All orders";
}
