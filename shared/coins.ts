// Express Coins, shared by the checkout page and the server.
//
// Every restaurant or street food order earns 1 coin per rupee of food (after any
// coupon discount on the items). 1000 coins buy free delivery on one food order.

import { round2, type OrderPricing } from "./coupons";

/** Coins needed for one free delivery. */
export const COINS_FOR_FREE_DELIVERY = 1000;

export type CoinOrderType = "restaurant" | "street_food";

/** Coins an order earns: one per rupee of food the customer pays for. */
export function coinsEarnedFor(pricing: Pick<OrderPricing, "subtotal" | "itemDiscount">): number {
  return Math.max(0, Math.floor(pricing.subtotal - pricing.itemDiscount + 1e-9));
}

/** Price after spending coins on the delivery fee. Does not check the balance. */
export function redeemCoinsForDelivery(pricing: OrderPricing): OrderPricing {
  const waived = round2(pricing.deliveryFee - pricing.deliveryDiscount);
  if (waived <= 0) return pricing;
  const deliveryDiscount = pricing.deliveryFee;
  const discount = round2(pricing.itemDiscount + deliveryDiscount);
  return { ...pricing, deliveryDiscount, discount, total: round2(pricing.total - waived) };
}

/** Where the balance stands against the next free delivery. */
export function coinProgress(balance: number) {
  const safe = Math.max(0, Math.floor(balance));
  const freeDeliveries = Math.floor(safe / COINS_FOR_FREE_DELIVERY);
  const towardNext = safe % COINS_FOR_FREE_DELIVERY;
  return {
    balance: safe,
    freeDeliveries,
    towardNext,
    neededForNext: COINS_FOR_FREE_DELIVERY - towardNext,
    /** 0–1 progress to the next free delivery (1 when one is ready). */
    fraction: freeDeliveries > 0 ? 1 : towardNext / COINS_FOR_FREE_DELIVERY,
  };
}

export const formatCoins = (n: number) => Math.max(0, Math.floor(n)).toLocaleString("en-IN");
