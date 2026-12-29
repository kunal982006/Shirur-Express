// Coupon pricing shared by the checkout page and the server.
// The server always re-checks the coupon and re-computes the total with these same
// functions, so what the customer sees at checkout is what they are charged.

/** Flat delivery fee on every order. */
export const DELIVERY_FEE = 20;
/** Flat convenience fee on every order. */
export const CONVENIENCE_FEE = 2;

/**
 * Extra fee on small carts, so every order still covers the rider's pay.
 * It starts at SMALL_ORDER_FEE_MAX and drops by ₹1 for every ₹10 of food, reaching 0 at
 * SMALL_ORDER_FREE_FROM — so every item the customer adds lowers it straight away.
 * With the usual 12% markup the order then always earns at least ₹40 for the rider.
 */
export const SMALL_ORDER_FEE_MAX = 20;
export const SMALL_ORDER_FREE_FROM = 200;

/** Small order fee for an item subtotal (0 once the cart reaches SMALL_ORDER_FREE_FROM). */
export function smallOrderFeeFor(subtotal: number): number {
  if (!(subtotal > 0) || subtotal >= SMALL_ORDER_FREE_FROM) return 0;
  const fee = SMALL_ORDER_FEE_MAX * (1 - subtotal / SMALL_ORDER_FREE_FROM);
  return Math.min(SMALL_ORDER_FEE_MAX, Math.max(1, Math.ceil(Math.round(fee * 100) / 100)));
}

export const COUPON_DISCOUNT_TYPES = ["percent", "flat", "free_delivery", "flat_free_delivery"] as const;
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
  /** Percent (1–100) for "percent", rupees for "flat" and "flat_free_delivery", unused for "free_delivery". */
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
  /** GST on the food after the item discount (only shops that charge GST). */
  gst: number;
  total: number;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Codes are stored and compared in upper case, without spaces. */
export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export const COUPON_CODE_PATTERN = /^[A-Z0-9_-]{3,30}$/;

/** Price an order, with or without a coupon. Does not check whether the coupon may be used. */
/** `deliveryFee` defaults to DELIVERY_FEE; G-Mart grocery orders pass GMART_DELIVERY_FEE. */
export function priceOrder(subtotalIn: number, coupon?: CouponRules | null, deliveryFeeIn: number = DELIVERY_FEE, gstPercent = 0): OrderPricing {
  const subtotal = round2(Math.max(0, subtotalIn));
  const deliveryFee = deliveryFeeIn;
  let convenienceFee = CONVENIENCE_FEE;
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
    } else if (coupon.discountType === "flat_free_delivery") {
      // The convenience fee goes too, so an order within the amount costs nothing.
      itemDiscount = Math.max(coupon.discountValue, 0);
      deliveryDiscount = deliveryFee;
      convenienceFee = 0;
    }
    itemDiscount = round2(Math.min(itemDiscount, subtotal));
  }

  const discount = round2(itemDiscount + deliveryDiscount);
  const gst = gstPercent > 0 ? round2(((subtotal - itemDiscount) * gstPercent) / 100) : 0;
  const total = round2(subtotal + gst + deliveryFee + convenienceFee + smallOrderFee - discount);
  return { subtotal, deliveryFee, convenienceFee, smallOrderFee, itemDiscount, deliveryDiscount, discount, gst, total };
}

const rupee = (n: number) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** Short customer-facing text, e.g. "20% off up to ₹100 on orders of ₹199+". */
export function describeCoupon(c: CouponRules): string {
  let text =
    c.discountType === "percent"
      ? `${c.discountValue}% off${c.maxDiscount ? ` up to ${rupee(c.maxDiscount)}` : ""}`
      : c.discountType === "flat"
        ? `${rupee(c.discountValue)} off`
        : c.discountType === "flat_free_delivery"
          ? `${rupee(c.discountValue)} off + free delivery`
        : "Free delivery";
  if (c.minOrderAmount > 0) text += ` on orders of ${rupee(c.minOrderAmount)}+`;
  return text;
}

export function scopeLabel(scope: CouponScope): string {
  return scope === "food" ? "Food orders" : scope === "grocery" ? "Grocery & cakes" : "All orders";
}
