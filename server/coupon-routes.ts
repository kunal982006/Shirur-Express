// server/coupon-routes.ts
// Discount coupons: the admin creates them, customers apply them at checkout.
//
// The checkout only shows a preview. When an order is placed the server checks the
// coupon again and prices the order itself (placeOrderWithCoupon), inside a
// transaction that locks the coupon row, so a one-time code can't be used twice
// even by two orders placed at the same moment.

import type { Express, Response } from "express";
import { randomInt } from "crypto";
import { z } from "zod";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { db } from "./db";
import { coupons, couponRedemptions, type Coupon } from "@shared/schema";
import {
  COUPON_CODE_PATTERN, COUPON_DISCOUNT_TYPES, COUPON_SCOPES, describeCoupon, normalizeCouponCode,
  priceOrder, round2, type CouponRules, type OrderPricing, type OrderScope,
} from "@shared/coupons";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;
type CommerceOrderType = "grocery" | "restaurant" | "street_food";

/** A coupon that can't be used on this order. The message is shown to the customer. */
export class CouponError extends Error {
  readonly code = "COUPON_INVALID";
}

// A use counts while its order is live. An online order still waiting for payment holds
// its use for this long; after that it's treated as abandoned (it counts again if paid).
const PENDING_PAYMENT_HOLD_MINUTES = 30;

const ORDER_JOINS = sql`
  LEFT JOIN grocery_orders g ON r.order_type = 'grocery' AND g.id = r.order_id
  LEFT JOIN street_food_orders s ON r.order_type = 'street_food' AND s.id = r.order_id
  LEFT JOIN restaurant_orders ro ON r.order_type = 'restaurant' AND ro.id = r.order_id
`;
const USE_COUNTS = sql`
  COALESCE(g.id, s.id, ro.id) IS NOT NULL
  AND COALESCE(g.status, s.status, ro.status, 'pending') NOT IN ('cancelled', 'declined')
  AND NOT (
    COALESCE(g.status, s.status, ro.status) = 'payment_pending'
    AND COALESCE(g.created_at, s.created_at, ro.created_at) < NOW() - make_interval(mins => ${PENDING_PAYMENT_HOLD_MINUTES})
  )
`;

const money = (v: string | null | undefined) => (v == null ? null : parseFloat(v));

export function couponRules(c: Coupon): CouponRules {
  return {
    code: c.code,
    discountType: c.discountType,
    discountValue: money(c.discountValue) ?? 0,
    maxDiscount: money(c.maxDiscount),
    minOrderAmount: money(c.minOrderAmount) ?? 0,
  };
}

/** What a customer may see about a coupon. */
function publicCoupon(c: Coupon) {
  const rules = couponRules(c);
  return {
    ...rules,
    description: c.description || describeCoupon(rules),
    summary: describeCoupon(rules),
    appliesTo: c.appliesTo,
    endsAt: c.endsAt,
    firstOrderOnly: c.firstOrderOnly,
  };
}

async function countUses(ex: Executor, couponId: string, userId: string) {
  const result = await ex.execute(sql`
    SELECT count(*)::int AS uses, count(*) FILTER (WHERE r.user_id = ${userId})::int AS user_uses
    FROM coupon_redemptions r ${ORDER_JOINS}
    WHERE r.coupon_id = ${couponId} AND ${USE_COUNTS}
  `);
  const row = (result.rows[0] || {}) as { uses?: number; user_uses?: number };
  return { uses: Number(row.uses || 0), userUses: Number(row.user_uses || 0) };
}

async function hasPlacedOrder(ex: Executor, userId: string) {
  const result = await ex.execute(sql`
    SELECT (
      EXISTS (SELECT 1 FROM grocery_orders WHERE user_id = ${userId} AND status NOT IN ('cancelled', 'declined', 'payment_pending'))
      OR EXISTS (SELECT 1 FROM street_food_orders WHERE user_id = ${userId} AND status NOT IN ('cancelled', 'declined', 'payment_pending'))
      OR EXISTS (SELECT 1 FROM restaurant_orders WHERE user_id = ${userId} AND status NOT IN ('cancelled', 'declined', 'payment_pending'))
    ) AS has_order
  `);
  return Boolean((result.rows[0] as any)?.has_order);
}

const istDate = (d: Date) =>
  d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Throws CouponError when this customer can't use the coupon on an order of this kind and size. */
async function checkCoupon(ex: Executor, coupon: Coupon | undefined, userId: string, scope: OrderScope, subtotal: number) {
  if (!coupon) throw new CouponError("This coupon code is not valid.");
  if (!coupon.isActive) throw new CouponError("This coupon is no longer active.");
  const now = Date.now();
  if (coupon.startsAt && new Date(coupon.startsAt).getTime() > now) {
    throw new CouponError(`This coupon can be used from ${istDate(new Date(coupon.startsAt))}.`);
  }
  if (coupon.endsAt && new Date(coupon.endsAt).getTime() <= now) throw new CouponError("This coupon has expired.");
  if (coupon.appliesTo !== "all" && coupon.appliesTo !== scope) {
    throw new CouponError(`This coupon works only on ${coupon.appliesTo === "food" ? "restaurant and street food" : "grocery and cake"} orders.`);
  }

  const rules = couponRules(coupon);
  if (subtotal < rules.minOrderAmount) {
    throw new CouponError(`Add ₹${round2(rules.minOrderAmount - subtotal)} more to use this coupon (minimum order ₹${rules.minOrderAmount}).`);
  }

  if (coupon.maxTotalUses != null || coupon.maxUsesPerUser != null) {
    const { uses, userUses } = await countUses(ex, coupon.id, userId);
    if (coupon.maxUsesPerUser != null && userUses >= coupon.maxUsesPerUser) {
      throw new CouponError(coupon.maxUsesPerUser === 1 ? "You have already used this coupon." : "You have used this coupon the maximum number of times.");
    }
    if (coupon.maxTotalUses != null && uses >= coupon.maxTotalUses) {
      throw new CouponError(coupon.maxTotalUses === 1 ? "This coupon has already been used." : "This coupon has reached its usage limit.");
    }
  }

  if (coupon.firstOrderOnly && (await hasPlacedOrder(ex, userId))) {
    throw new CouponError("This coupon is only for your first order.");
  }
  return rules;
}

/** Item total from the order's items, the same way the checkout adds them up. */
export function itemsSubtotal(items: unknown): number {
  if (!Array.isArray(items)) return 0;
  return round2(items.reduce((sum: number, item: any) => sum + (parseFloat(item?.price) || 0) * (Number(item?.quantity) || 1), 0));
}

/**
 * Orders placed without a coupon keep the total the checkout sent, but never less than
 * what the server prices the items at (delivery, convenience and the small order charge).
 */
export function totalWithSmallOrderFee(clientTotal: unknown, subtotal: number): string {
  const floor = priceOrder(subtotal).total;
  const sent = Number(clientTotal);
  return round2(Math.max(Number.isFinite(sent) ? sent : 0, floor)).toFixed(2);
}

/** Same for grocery orders: a raised total is added to the platform fee so the amounts still add up. */
export function withSmallOrderFee<T extends Record<string, any>>(order: T): T {
  const subtotal = itemsSubtotal(order.items);
  const floor = priceOrder(subtotal).total;
  const sent = Number(order.total);
  if (Number.isFinite(sent) && sent >= floor) return order;
  const raised = round2(floor - (Number.isFinite(sent) ? sent : 0));
  return {
    ...order,
    total: floor.toFixed(2),
    platformFee: round2((Number(order.platformFee) || 0) + raised).toFixed(2),
  };
}

/** The coupon code sent with an order, or null. */
export function couponCodeFrom(body: any): string | null {
  const code = typeof body?.couponCode === "string" ? normalizeCouponCode(body.couponCode) : "";
  return code ? code : null;
}

/**
 * Inside an order's transaction: locks the coupon (so orders using it are placed one at a
 * time) and checks it. Throws CouponError when it can't be used, or gives nothing off.
 */
export async function lockAndCheckCoupon(tx: Tx, rawCode: string, userId: string, scope: OrderScope, subtotal: number) {
  const code = normalizeCouponCode(rawCode);
  await tx.execute(sql`SELECT id FROM coupons WHERE code = ${code} FOR UPDATE`);
  const [coupon] = await tx.select().from(coupons).where(eq(coupons.code, code));
  const rules = await checkCoupon(tx, coupon, userId, scope, subtotal);
  if (priceOrder(subtotal, rules).discount <= 0) throw new CouponError("This coupon gives no discount on this order.");
  return { coupon: coupon!, code, rules };
}

/** Inside an order's transaction: records that the coupon was used on the order. */
export async function recordCouponUse(tx: Tx, opts: {
  coupon: Coupon; code: string; userId: string; orderType: CommerceOrderType; orderId: string; discount: number;
}) {
  await tx.insert(couponRedemptions).values({
    couponId: opts.coupon.id,
    code: opts.code,
    userId: opts.userId,
    orderType: opts.orderType,
    orderId: opts.orderId,
    discountAmount: opts.discount.toFixed(2),
  });
  console.log(`[Coupon] ${opts.code} used on ${opts.orderType} order ${opts.orderId}: -₹${opts.discount}`);
}

/**
 * Checks the coupon, prices the order, saves the order (insertOrder) and records the use,
 * all in one transaction. Throws CouponError when the coupon can't be used.
 */
export async function placeOrderWithCoupon<T extends { id: string }>(opts: {
  code: string;
  userId: string;
  scope: OrderScope;
  orderType: CommerceOrderType;
  subtotal: number;
  insertOrder: (tx: Tx, pricing: OrderPricing, couponCode: string) => Promise<T>;
}): Promise<{ order: T; pricing: OrderPricing }> {
  return db.transaction(async (tx) => {
    const { coupon, code, rules } = await lockAndCheckCoupon(tx, opts.code, opts.userId, opts.scope, opts.subtotal);
    const pricing = priceOrder(opts.subtotal, rules);
    const order = await opts.insertOrder(tx, pricing, code);
    await recordCouponUse(tx, { coupon, code, userId: opts.userId, orderType: opts.orderType, orderId: order.id, discount: pricing.discount });
    return { order, pricing };
  });
}

// ---------------------------------------------------------------------------
// Admin input
// ---------------------------------------------------------------------------

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
const randomCode = (length: number) => Array.from({ length }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

const optionalMoney = z.union([z.number(), z.string(), z.null()]).optional()
  .transform((v) => (v === "" || v == null ? null : Number(v)))
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Must be a positive amount");
const optionalCount = z.union([z.number(), z.string(), z.null()]).optional()
  .transform((v) => (v === "" || v == null ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 1), "Must be a whole number of at least 1");
const optionalDate = z.union([z.string(), z.null()]).optional()
  .transform((v) => (v ? new Date(v) : null))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), "Invalid date");

const couponFields = {
  code: z.string().optional().transform((v) => (v ? normalizeCouponCode(v) : "")),
  description: z.string().max(200).optional().transform((v) => v?.trim() || null),
  discountType: z.enum(COUPON_DISCOUNT_TYPES),
  discountValue: optionalMoney,
  maxDiscount: optionalMoney,
  minOrderAmount: optionalMoney,
  appliesTo: z.enum(COUPON_SCOPES).default("all"),
  startsAt: optionalDate,
  endsAt: optionalDate,
  maxTotalUses: optionalCount,
  maxUsesPerUser: optionalCount,
  firstOrderOnly: z.boolean().default(false),
  isPublic: z.boolean().default(false),
  isActive: z.boolean().default(true),
};

const createSchema = z.object({
  ...couponFields,
  count: z.coerce.number().int().min(1).max(500).default(1),
  prefix: z.string().optional().transform((v) => (v ? normalizeCouponCode(v) : "")),
});

type CouponInput = z.infer<z.ZodObject<typeof couponFields>>;

/** Turns admin input into column values, or returns what's wrong with it. */
function couponValues(input: CouponInput): { values: Omit<typeof coupons.$inferInsert, "code"> } | { error: string } {
  const value = input.discountValue ?? 0;
  if (input.discountType === "percent" && (value <= 0 || value > 100)) return { error: "Percent off must be between 1 and 100." };
  if (input.discountType === "flat" && value <= 0) return { error: "Enter the amount to take off." };
  if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) return { error: "The end time must be after the start time." };
  return {
    values: {
      description: input.description,
      discountType: input.discountType,
      discountValue: (input.discountType === "free_delivery" ? 0 : value).toFixed(2),
      maxDiscount: input.discountType === "percent" && input.maxDiscount ? input.maxDiscount.toFixed(2) : null,
      minOrderAmount: (input.minOrderAmount ?? 0).toFixed(2),
      appliesTo: input.appliesTo,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      maxTotalUses: input.maxTotalUses,
      maxUsesPerUser: input.maxUsesPerUser,
      firstOrderOnly: input.firstOrderOnly,
      isPublic: input.isPublic,
      isActive: input.isActive,
    },
  };
}

const zodMessage = (err: z.ZodError) => err.errors.map((e) => `${e.path.join(".") || "input"}: ${e.message}`).join("; ");

// Wrong-code guesses per customer, so codes can't be found by trying many.
const failedAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_FAILED_ATTEMPTS = 15;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

export function registerCouponRoutes(app: Express, isLoggedIn: any, isAdmin: any) {
  // ---------------- Customer ----------------

  // Preview a coupon on the current cart.
  app.post("/api/coupons/validate", isLoggedIn, async (req: any, res: Response) => {
    const userId: string = req.userId;
    const attempts = failedAttempts.get(userId);
    if (attempts && attempts.resetAt > Date.now() && attempts.count >= MAX_FAILED_ATTEMPTS) {
      return res.status(429).json({ code: "COUPON_INVALID", message: "Too many tries. Please wait a few minutes and try again." });
    }
    try {
      const code = normalizeCouponCode(String(req.body?.code || ""));
      const scope: OrderScope = req.body?.scope === "grocery" ? "grocery" : "food";
      const subtotal = Math.max(0, Number(req.body?.subtotal) || 0);
      if (!code) throw new CouponError("Enter a coupon code.");

      const [coupon] = await db.select().from(coupons).where(eq(coupons.code, code));
      try {
        await checkCoupon(db, coupon, userId, scope, subtotal);
      } catch (err) {
        if (!coupon) {
          const entry = attempts && attempts.resetAt > Date.now() ? attempts : { count: 0, resetAt: Date.now() + ATTEMPT_WINDOW_MS };
          entry.count += 1;
          failedAttempts.set(userId, entry);
        }
        throw err;
      }
      const rules = couponRules(coupon!);
      res.json({ coupon: publicCoupon(coupon!), pricing: priceOrder(subtotal, rules) });
    } catch (error: any) {
      if (error instanceof CouponError) return res.status(400).json({ code: error.code, message: error.message });
      console.error("Coupon validate error:", error);
      res.status(500).json({ message: "Could not check the coupon. Please try again." });
    }
  });

  // Offers shown at checkout: public coupons, with whether this customer can use them now.
  app.get("/api/coupons/available", isLoggedIn, async (req: any, res: Response) => {
    try {
      const scope: OrderScope = req.query.scope === "grocery" ? "grocery" : "food";
      const subtotal = Math.max(0, Number(req.query.subtotal) || 0);
      const rows = await db.select().from(coupons)
        .where(sql`${coupons.isPublic} = true AND ${coupons.isActive} = true
          AND (${coupons.startsAt} IS NULL OR ${coupons.startsAt} <= NOW())
          AND (${coupons.endsAt} IS NULL OR ${coupons.endsAt} > NOW())
          AND ${coupons.appliesTo} IN ('all', ${scope})`)
        .orderBy(desc(coupons.createdAt))
        .limit(20);

      const offers = [];
      for (const coupon of rows) {
        try {
          // Check everything but the minimum order: an offer the cart is too small for is still shown.
          await checkCoupon(db, coupon, req.userId, scope, Number.MAX_SAFE_INTEGER);
        } catch {
          continue; // Used up or not for this customer
        }
        const rules = couponRules(coupon);
        offers.push({
          ...publicCoupon(coupon),
          eligible: subtotal >= rules.minOrderAmount,
          amountNeeded: round2(Math.max(0, rules.minOrderAmount - subtotal)),
          saving: priceOrder(subtotal, rules).discount,
        });
      }
      res.json(offers);
    } catch (error: any) {
      console.error("Coupon offers error:", error);
      res.status(500).json({ message: "Could not load offers." });
    }
  });

  // ---------------- Admin ----------------

  app.get("/api/admin/coupons", isAdmin, async (_req: any, res: Response) => {
    try {
      const [rows, usage] = await Promise.all([
        db.select().from(coupons).orderBy(desc(coupons.createdAt)),
        db.execute(sql`
          SELECT r.coupon_id, count(*)::int AS uses, COALESCE(sum(r.discount_amount), 0)::float AS total_discount
          FROM coupon_redemptions r ${ORDER_JOINS}
          WHERE ${USE_COUNTS}
          GROUP BY r.coupon_id
        `),
      ]);
      const usageById = new Map((usage.rows as any[]).map((u) => [u.coupon_id as string, u]));
      res.json(rows.map((c) => {
        const u = usageById.get(c.id);
        return { ...c, summary: describeCoupon(couponRules(c)), uses: Number(u?.uses || 0), totalDiscount: Number(u?.total_discount || 0) };
      }));
    } catch (error: any) {
      console.error("Admin coupons error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Create one coupon, or `count` coupons with random codes (each with the same rules).
  app.post("/api/admin/coupons", isAdmin, async (req: any, res: Response) => {
    try {
      const parsed = createSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: zodMessage(parsed.error) });
      const input = parsed.data;
      const result = couponValues(input);
      if ("error" in result) return res.status(400).json({ message: result.error });
      const values = { ...result.values, createdBy: req.userId };

      if (input.count === 1) {
        let code = input.code;
        if (!code) code = `${input.prefix}${randomCode(8)}`;
        if (!COUPON_CODE_PATTERN.test(code)) {
          return res.status(400).json({ message: "Code must be 3–30 letters, numbers, - or _." });
        }
        const [existing] = await db.select({ id: coupons.id }).from(coupons).where(eq(coupons.code, code));
        if (existing) return res.status(409).json({ message: `A coupon with the code ${code} already exists.` });
        const [created] = await db.insert(coupons).values({ ...values, code }).returning();
        return res.status(201).json({ coupons: [created] });
      }

      // Bulk: unique random codes, e.g. DIWALI-7KQ3MX
      const prefix = input.prefix ? `${input.prefix}${input.prefix.endsWith("-") ? "" : "-"}` : "";
      if (prefix.length > 20 || (prefix && !COUPON_CODE_PATTERN.test(prefix + "AAAAAA"))) {
        return res.status(400).json({ message: "Prefix must be up to 19 letters, numbers, - or _." });
      }
      const codes = new Set<string>();
      for (let round = 0; codes.size < input.count && round < 5; round++) {
        const candidates = new Set<string>();
        while (candidates.size < input.count - codes.size) {
          const c = prefix + randomCode(6);
          if (!codes.has(c)) candidates.add(c);
        }
        const taken = await db.select({ code: coupons.code }).from(coupons).where(inArray(coupons.code, Array.from(candidates)));
        const takenSet = new Set(taken.map((t) => t.code));
        candidates.forEach((c) => { if (!takenSet.has(c)) codes.add(c); });
      }
      const batchId = createId();
      const created = await db.insert(coupons)
        .values(Array.from(codes).map((code) => ({ ...values, code, batchId })))
        .onConflictDoNothing()
        .returning();
      res.status(201).json({ coupons: created, batchId });
    } catch (error: any) {
      console.error("Create coupon error:", error);
      res.status(500).json({ message: error.message || "Could not create the coupon." });
    }
  });

  app.patch("/api/admin/coupons/:id", isAdmin, async (req: any, res: Response) => {
    try {
      const [current] = await db.select().from(coupons).where(eq(coupons.id, req.params.id));
      if (!current) return res.status(404).json({ message: "Coupon not found." });

      // Just switching it on or off
      const keys = Object.keys(req.body || {});
      if (keys.length === 1 && keys[0] === "isActive" && typeof req.body.isActive === "boolean") {
        const [updated] = await db.update(coupons).set({ isActive: req.body.isActive }).where(eq(coupons.id, current.id)).returning();
        return res.json(updated);
      }

      const parsed = z.object(couponFields).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: zodMessage(parsed.error) });
      const result = couponValues(parsed.data);
      if ("error" in result) return res.status(400).json({ message: result.error });

      const code = parsed.data.code || current.code;
      if (!COUPON_CODE_PATTERN.test(code)) return res.status(400).json({ message: "Code must be 3–30 letters, numbers, - or _." });
      if (code !== current.code) {
        const [existing] = await db.select({ id: coupons.id }).from(coupons).where(eq(coupons.code, code));
        if (existing) return res.status(409).json({ message: `A coupon with the code ${code} already exists.` });
      }
      const [updated] = await db.update(coupons).set({ ...result.values, code }).where(eq(coupons.id, current.id)).returning();
      res.json(updated);
    } catch (error: any) {
      console.error("Update coupon error:", error);
      res.status(500).json({ message: error.message || "Could not update the coupon." });
    }
  });

  // Deletes the coupon. Orders that used it keep their code and discount.
  app.delete("/api/admin/coupons/:id", isAdmin, async (req: any, res: Response) => {
    try {
      const [deleted] = await db.delete(coupons).where(eq(coupons.id, req.params.id)).returning({ id: coupons.id });
      if (!deleted) return res.status(404).json({ message: "Coupon not found." });
      res.json({ ok: true });
    } catch (error: any) {
      console.error("Delete coupon error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Who used a coupon, on which orders.
  app.get("/api/admin/coupons/:id/redemptions", isAdmin, async (req: any, res: Response) => {
    try {
      const result = await db.execute(sql`
        SELECT r.id, r.order_type, r.order_id, r.discount_amount::float AS discount_amount, r.created_at,
               u.username, u.phone,
               COALESCE(g.status, s.status, ro.status) AS order_status,
               COALESCE(g.total, s.total_amount, ro.total_amount)::float AS order_total,
               (${USE_COUNTS}) AS counts
        FROM coupon_redemptions r
        ${ORDER_JOINS}
        LEFT JOIN users u ON u.id = r.user_id
        WHERE r.coupon_id = ${req.params.id}
        ORDER BY r.created_at DESC
        LIMIT 500
      `);
      res.json(result.rows);
    } catch (error: any) {
      console.error("Coupon redemptions error:", error);
      res.status(500).json({ message: error.message });
    }
  });
}
