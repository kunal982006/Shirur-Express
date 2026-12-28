// server/coin-routes.ts
// Express Coins: every restaurant and street food order earns 1 coin per rupee of food;
// 1000 coins buy free delivery on one food order.
//
// The balance is never stored. It's added up from coin_transactions and the orders they
// belong to, so when an order is cancelled or declined its coins stop counting (and coins
// spent on it come back) without any extra bookkeeping.

import type { Express, Response } from "express";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "./db";
import { coinTransactions } from "@shared/schema";
import { COINS_FOR_FREE_DELIVERY, coinsEarnedFor, redeemCoinsForDelivery, type CoinOrderType } from "@shared/coins";
import { DELIVERY_FEE, priceOrder, type OrderPricing } from "@shared/coupons";
import { lockAndCheckCoupon, recordCouponUse, type Tx } from "./coupon-routes";

type Executor = typeof db | Tx;

/** Coins can't be used on this order. The message is shown to the customer. */
export class CoinError extends Error {
  readonly code = "COINS_INVALID";
}

// Coins spent on an online order still waiting for payment stay spent for this long;
// after that the order is treated as abandoned and they come back (like coupon uses).
const PENDING_PAYMENT_HOLD_MINUTES = 30;

const ORDER_JOINS = sql`
  LEFT JOIN street_food_orders s ON t.order_type = 'street_food' AND s.id = t.order_id
  LEFT JOIN restaurant_orders ro ON t.order_type = 'restaurant' AND ro.id = t.order_id
`;
const ORDER_STATUS = sql`COALESCE(s.status, ro.status, 'pending')`;
const ORDER_EXISTS = sql`COALESCE(s.id, ro.id) IS NOT NULL`;
// Earned coins count once the order is placed (COD) or paid (online).
const EARN_COUNTS = sql`(${ORDER_EXISTS} AND ${ORDER_STATUS} NOT IN ('cancelled', 'declined', 'payment_pending'))`;
// Spent coins count while the order is live, including while its payment is in progress.
const REDEEM_COUNTS = sql`(
  ${ORDER_EXISTS} AND ${ORDER_STATUS} NOT IN ('cancelled', 'declined')
  AND NOT (${ORDER_STATUS} = 'payment_pending'
    AND COALESCE(s.created_at, ro.created_at) < NOW() - make_interval(mins => ${PENDING_PAYMENT_HOLD_MINUTES}))
)`;
const COUNTS = sql`(CASE WHEN t.kind = 'earn' THEN ${EARN_COUNTS} ELSE ${REDEEM_COUNTS} END)`;

export async function coinBalance(ex: Executor, userId: string): Promise<number> {
  const result = await ex.execute(sql`
    SELECT
      COALESCE(SUM(t.coins) FILTER (WHERE t.kind = 'earn' AND ${EARN_COUNTS}), 0)::int AS earned,
      COALESCE(SUM(t.coins) FILTER (WHERE t.kind = 'redeem' AND ${REDEEM_COUNTS}), 0)::int AS spent
    FROM coin_transactions t ${ORDER_JOINS}
    WHERE t.user_id = ${userId}
  `);
  const row = (result.rows[0] || {}) as { earned?: number; spent?: number };
  // Can dip below zero if an order whose coins were already spent is cancelled later.
  return Math.max(0, Number(row.earned || 0) - Number(row.spent || 0));
}

/**
 * Records the coins an order earns. Called after the order is saved; it never fails the
 * order (a missed row is logged). Safe to call twice for the same order.
 */
export async function recordCoinEarning(orderType: CoinOrderType, order: { id: string; userId: string }, pricing: Pick<OrderPricing, "subtotal" | "itemDiscount">) {
  const coins = coinsEarnedFor(pricing);
  if (coins <= 0) return;
  try {
    await db.insert(coinTransactions)
      .values({ userId: order.userId, kind: "earn", coins, orderType, orderId: order.id })
      .onConflictDoNothing();
  } catch (error: any) {
    console.error(`[Coins] Could not record ${coins} coins for ${orderType} order ${order.id}:`, error?.message || error);
  }
}

/**
 * Places a food order whose price the server sets: with a coupon, with coins spent on the
 * delivery fee, or both. Everything runs in one transaction; the customer's row is locked
 * while coins are checked and spent, so the same coins can't pay for two orders.
 * Throws CouponError or CoinError when either can't be used.
 */
export async function placeFoodOrder<T extends { id: string }>(opts: {
  userId: string;
  orderType: CoinOrderType;
  subtotal: number;
  couponCode: string | null;
  useCoins: boolean;
  /** GST % the shop charges (0 for most shops). */
  gstPercent?: number;
  insertOrder: (tx: Tx, pricing: OrderPricing, extras: { couponCode: string | null; coinsRedeemed: number }) => Promise<T>;
}): Promise<{ order: T; pricing: OrderPricing }> {
  return db.transaction(async (tx) => {
    const coupon = opts.couponCode
      ? await lockAndCheckCoupon(tx, opts.couponCode, opts.userId, "food", opts.subtotal)
      : null;
    let pricing = priceOrder(opts.subtotal, coupon?.rules, undefined, opts.gstPercent ?? 0);
    const couponDiscount = pricing.discount;

    let coinsRedeemed = 0;
    if (opts.useCoins) {
      await tx.execute(sql`SELECT id FROM users WHERE id = ${opts.userId} FOR UPDATE`);
      if (pricing.deliveryDiscount >= pricing.deliveryFee) {
        throw new CoinError("Delivery is already free on this order, so your coins were not used.");
      }
      const balance = await coinBalance(tx, opts.userId);
      if (balance < COINS_FOR_FREE_DELIVERY) {
        throw new CoinError(`You need ${COINS_FOR_FREE_DELIVERY} Express Coins for free delivery. You have ${balance}.`);
      }
      pricing = redeemCoinsForDelivery(pricing);
      coinsRedeemed = COINS_FOR_FREE_DELIVERY;
    }

    const order = await opts.insertOrder(tx, pricing, { couponCode: coupon?.code ?? null, coinsRedeemed });
    if (coupon) {
      await recordCouponUse(tx, { ...coupon, userId: opts.userId, orderType: opts.orderType, orderId: order.id, discount: couponDiscount });
    }
    if (coinsRedeemed) {
      await tx.insert(coinTransactions).values({
        userId: opts.userId, kind: "redeem", coins: coinsRedeemed, orderType: opts.orderType, orderId: order.id,
      });
      console.log(`[Coins] ${coinsRedeemed} coins spent on free delivery for ${opts.orderType} order ${order.id}`);
    }
    return { order, pricing };
  });
}

async function walletFor(userId: string) {
  const [balance, unclaimed, history] = await Promise.all([
    coinBalance(db, userId),
    db.execute(sql`
      SELECT t.id, t.coins, t.order_type, t.order_id, t.created_at, sp.business_name AS shop_name
      FROM coin_transactions t ${ORDER_JOINS}
      LEFT JOIN service_providers sp ON sp.id = COALESCE(s.provider_id, ro.provider_id)
      WHERE t.user_id = ${userId} AND t.kind = 'earn' AND t.claimed_at IS NULL
        AND t.created_at > NOW() - INTERVAL '30 days' AND ${EARN_COUNTS}
      ORDER BY t.created_at
    `),
    db.execute(sql`
      SELECT t.id, t.kind, t.coins, t.order_type, t.order_id, t.created_at,
             sp.business_name AS shop_name, ${ORDER_STATUS} AS order_status, ${COUNTS} AS counts,
             (COALESCE(s.payment_method, ro.payment_method) = 'online'
               AND COALESCE(s.razorpay_payment_id, ro.razorpay_payment_id) IS NULL) AS unpaid_online
      FROM coin_transactions t ${ORDER_JOINS}
      LEFT JOIN service_providers sp ON sp.id = COALESCE(s.provider_id, ro.provider_id)
      WHERE t.user_id = ${userId}
      ORDER BY t.created_at DESC
      LIMIT 30
    `),
  ]);
  return {
    balance,
    coinsForFreeDelivery: COINS_FOR_FREE_DELIVERY,
    deliveryFee: DELIVERY_FEE,
    unclaimed: (unclaimed.rows as any[]).map((r) => ({
      id: r.id as string,
      coins: Number(r.coins),
      orderType: r.order_type as CoinOrderType,
      orderId: r.order_id as string,
      shopName: (r.shop_name as string | null) ?? null,
      createdAt: r.created_at,
    })),
    history: (history.rows as any[])
      // Online orders that were never paid (payment dismissed or still open) aren't worth showing.
      .filter((r) => r.counts || !r.unpaid_online)
      .map((r) => ({
        id: r.id as string,
        kind: r.kind as "earn" | "redeem",
        coins: Number(r.coins),
        orderType: r.order_type as CoinOrderType,
        orderId: r.order_id as string,
        shopName: (r.shop_name as string | null) ?? null,
        orderStatus: r.order_status as string,
        counts: Boolean(r.counts),
        createdAt: r.created_at,
      })),
  };
}

export function registerCoinRoutes(app: Express, isLoggedIn: any) {
  app.get("/api/coins/wallet", isLoggedIn, async (req: any, res: Response) => {
    try {
      res.json(await walletFor(req.userId));
    } catch (error: any) {
      console.error("Coin wallet error:", error);
      res.status(500).json({ message: "Could not load your Express Coins." });
    }
  });

  // The customer tapped "Claim" on the coins popup. Coins already count before this;
  // claiming only stops the popup from showing them again.
  app.post("/api/coins/claim", isLoggedIn, async (req: any, res: Response) => {
    try {
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((id: unknown): id is string => typeof id === "string").slice(0, 100)
        : [];
      if (ids.length > 0) {
        await db.update(coinTransactions)
          .set({ claimedAt: new Date() })
          .where(and(
            eq(coinTransactions.userId, req.userId),
            eq(coinTransactions.kind, "earn"),
            isNull(coinTransactions.claimedAt),
            inArray(coinTransactions.id, ids),
          ));
      }
      res.json(await walletFor(req.userId));
    } catch (error: any) {
      console.error("Coin claim error:", error);
      res.status(500).json({ message: "Could not claim your coins. Please try again." });
    }
  });
}
