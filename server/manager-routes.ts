// Manager panel (/manager) and the admin's "Manager" section.
// A manager is a user with role "manager" plus a delivery partner profile, so the
// normal rider steps (picked up, delivered) work for him. The profile's is_active
// switch turns the whole account on or off. He never gets user lists or analytics:
// customer details only come along with an order or a booking.

import type { Express, NextFunction, Request, Response } from "express";
import bcrypt from "bcrypt";
import { and, desc, eq, inArray, isNull, notInArray, or, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { db, pool } from "./db";
import { storage } from "./storage";
import { attachSettlements } from "./rider-settlement";
import { sendPushNotification } from "./firebase";
import {
  bookings, deliveryPartners, groceryOrders, groceryProducts, invoices, restaurantOrders,
  serviceCategories, serviceProviders, streetFoodOrders, users, type User,
} from "@shared/schema";
import {
  BOOKING_STEPS, KITCHEN_STEPS, CLOSED_BOOKING_STATUSES, FINISHED_ORDER_STATUSES, MANAGED_SERVICE_TYPES,
  TAKEABLE_ORDER_STATUSES, isManagedService, nextBookingStep, type BookingStep, type BookingVisit,
} from "@shared/manager";

type AuthedRequest = Request & { userId?: string; user?: User };
type Guard = (req: any, res: Response, next: NextFunction) => unknown;
type OrderType = "grocery" | "restaurant" | "street_food";

const ORDER_TABLES = { grocery: groceryOrders, restaurant: restaurantOrders, street_food: streetFoodOrders } as const;
const isOrderType = (v: string): v is OrderType => v in ORDER_TABLES;

// ---------- who is the manager ----------

export async function isActiveManager(user: Pick<User, "id" | "role"> | undefined): Promise<boolean> {
  if (!user || user.role !== "manager") return false;
  const partner = await storage.getDeliveryPartnerByUserId(user.id);
  return !!partner && partner.isActive !== false;
}

async function activeManagers() {
  const rows = await db.select({ user: users }).from(users)
    .innerJoin(deliveryPartners, eq(deliveryPartners.userId, users.id))
    .where(and(eq(users.role, "manager"), sql`${deliveryPartners.isActive} is distinct from false`))
    .orderBy(users.createdAt);
  return rows.map((r) => r.user);
}

/** Phone and name technicians call instead of the customer. Null when no manager is working. */
let contact: { name: string; phone: string } | null = null;
export const managerContact = () => contact;
export async function refreshManagerContact() {
  try {
    const manager = (await activeManagers()).find((m) => m.phone);
    contact = manager ? { name: manager.username, phone: manager.phone! } : null;
  } catch (e: any) {
    console.error("[Manager] Could not read the manager's contact:", e?.message);
  }
}

/** Rings every active manager for a new order or a booking he handles. Never throws. */
export async function notifyManagers(payload: { title: string; body: string; data?: Record<string, string> }) {
  try {
    for (const manager of await activeManagers()) {
      const tokens = Array.isArray(manager.fcmTokens) && manager.fcmTokens.length ? manager.fcmTokens : manager.fcmToken ? [manager.fcmToken] : [];
      for (const token of Array.from(new Set(tokens))) {
        await sendPushNotification(token, { type: "ORDER_REQUEST", ...payload, data: { ...payload.data, navigateTo: "/manager" } });
      }
    }
  } catch (e: any) {
    console.error("[Manager] Notification failed (non-critical):", e?.message);
  }
}

async function pushToCustomer(userId: string, title: string, body: string, bookingId: string) {
  try {
    const customer = await storage.getUser(userId);
    if (customer?.fcmToken) await sendPushNotification(customer.fcmToken, { type: "ORDER_UPDATE", title, body, data: { bookingId } });
  } catch (e: any) {
    console.error("[Manager] Customer notification failed (non-critical):", e?.message);
  }
}

export async function ensureManagerTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS booking_visits (
      booking_id TEXT PRIMARY KEY,
      manager_id VARCHAR NOT NULL,
      called_at TIMESTAMPTZ,
      visited_at TIMESTAMPTZ,
      task_shown_at TIMESTAMPTZ,
      finished_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS removed_vendors (
      id SERIAL PRIMARY KEY,
      provider_id TEXT NOT NULL,
      business_name TEXT NOT NULL,
      removed_by VARCHAR NOT NULL,
      removed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      restored_at TIMESTAMPTZ,
      data JSONB NOT NULL
    );
  `);
}

// ---------- helpers ----------

const STEP_COLUMN: Record<BookingStep, string> = { called: "called_at", visited: "visited_at", task_shown: "task_shown_at" };

async function loadVisits(ids: string[]): Promise<Map<string, BookingVisit & { managerId: string }>> {
  if (ids.length === 0) return new Map();
  const { rows } = await pool.query(`SELECT * FROM booking_visits WHERE booking_id = ANY($1)`, [ids]);
  return new Map(rows.map((r: any) => [r.booking_id, {
    managerId: r.manager_id, calledAt: r.called_at, visitedAt: r.visited_at, taskShownAt: r.task_shown_at, finishedAt: r.finished_at,
  }]));
}

/** Phone-only sign-ups have a made-up address that is of no use to anyone. */
const realEmail = (email: string | null | undefined) => (email && !email.endsWith(".invalid") ? email : null);

const personColumns = { columns: { id: true, username: true, phone: true, email: true } } as const;
const orderRelations = {
  user: personColumns,
  rider: { columns: { id: true, username: true, phone: true } },
  provider: { columns: { id: true, businessName: true, address: true, contactPhone: true }, with: { user: { columns: { phone: true } } } },
} as const;

async function ordersForManager(managerId: string, finished: boolean) {
  const recent = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const whereFor = (t: any) => finished
    ? inArray(t.status, FINISHED_ORDER_STATUSES)
    : and(notInArray(t.status, [...FINISHED_ORDER_STATUSES, "payment_pending"]), or(gte(t.createdAt, recent), eq(t.riderId, managerId)));
  const options = (t: any) => ({ where: whereFor(t), with: orderRelations, orderBy: [desc(t.createdAt)], limit: 100 }) as any;
  const [grocery, restaurant, streetFood] = await Promise.all([
    db.query.groceryOrders.findMany(options(groceryOrders)),
    db.query.restaurantOrders.findMany(options(restaurantOrders)),
    db.query.streetFoodOrders.findMany(options(streetFoodOrders)),
  ]) as any[][];

  // Grocery orders only store product ids.
  const productIds = Array.from(new Set(grocery.flatMap((o) => (Array.isArray(o.items) ? o.items : []).map((i: any) => i.productId)).filter(Boolean))) as string[];
  const names = new Map(productIds.length
    ? (await db.select({ id: groceryProducts.id, name: groceryProducts.name }).from(groceryProducts).where(inArray(groceryProducts.id, productIds))).map((p) => [p.id, p.name] as const)
    : []);

  const all = [
    ...grocery.map((o) => ({ ...o, orderType: "grocery" })),
    ...restaurant.map((o) => ({ ...o, orderType: "restaurant" })),
    ...streetFood.map((o) => ({ ...o, orderType: "street_food" })),
  ].sort((a, b) => +new Date(b.createdAt || 0) - +new Date(a.createdAt || 0)).slice(0, finished ? 100 : 300);

  return (await attachSettlements(all)).map((o: any) => ({
    id: o.id,
    orderType: o.orderType,
    status: o.status,
    createdAt: o.createdAt,
    deliveredAt: o.deliveredAt,
    amount: o.totalAmount ?? o.total,
    isCod: o.paymentMethod === "cod",
    deliveryMode: o.deliveryMode,
    scheduledDeliveryTime: o.scheduledDeliveryTime,
    deliveryAddress: o.deliveryAddress,
    items: (Array.isArray(o.items) ? o.items : []).map((i: any) => ({
      name: names.get(i.productId) || i.name || "Item", quantity: i.quantity, price: i.price,
    })),
    customer: { name: o.user?.username || "Customer", phone: o.user?.phone || null, email: realEmail(o.user?.email) },
    shop: { name: o.provider?.businessName || "Shop", address: o.provider?.address || null, phone: o.provider?.contactPhone || o.provider?.user?.phone || null },
    rider: o.rider ? { name: o.rider.username, phone: o.rider.phone, isMe: o.rider.id === managerId, accepted: !!o.riderAcceptedAt } : null,
    // What to pay at the shop's counter. Earnings are deliberately not sent.
    payShop: o.settlement ? { amount: o.settlement.restaurantBill, missingPrices: o.settlement.missingPrices } : null,
  }));
}

async function bookingsForManager(finished: boolean) {
  const rows: any[] = await db.query.bookings.findMany({
    where: and(
      inArray(bookings.serviceType, [...MANAGED_SERVICE_TYPES]),
      finished
        ? inArray(bookings.status, CLOSED_BOOKING_STATUSES)
        : or(isNull(bookings.status), notInArray(bookings.status, CLOSED_BOOKING_STATUSES)),
    ),
    with: {
      user: personColumns,
      provider: { columns: { id: true, businessName: true, address: true, contactPhone: true }, with: { user: { columns: { phone: true } } } },
      problem: true, serviceOffering: true, invoice: true,
    },
    orderBy: [desc(bookings.createdAt)],
    limit: 100,
  } as any);
  const visits = await loadVisits(rows.map((b) => b.id));
  return rows.map((b) => {
    const visit = visits.get(b.id) || null;
    return {
      id: b.id,
      serviceType: b.serviceType,
      status: b.status || "pending",
      createdAt: b.createdAt,
      scheduledAt: b.scheduledAt,
      preferredTimeSlots: b.preferredTimeSlots,
      isUrgent: !!b.isUrgent,
      problem: b.serviceOffering?.name || b.problem?.name || null,
      notes: b.notes,
      address: b.userAddress,
      estimatedCost: b.estimatedCost,
      providerId: b.providerId,
      customer: { name: b.user?.username || "Customer", phone: b.userPhone || b.user?.phone || null, email: realEmail(b.user?.email) },
      technician: b.provider ? { id: b.provider.id, name: b.provider.businessName, phone: b.provider.contactPhone || b.provider.user?.phone || null } : null,
      invoice: b.invoice ? { id: b.invoice.id, total: b.invoice.totalAmount, paymentStatus: b.invoice.paymentStatus } : null,
      visit,
      next: nextBookingStep({ status: b.status, providerId: b.providerId, visit }),
    };
  });
}

class ManagerError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const handle = (fn: (req: AuthedRequest, res: Response) => Promise<unknown>) => async (req: AuthedRequest, res: Response) => {
  try {
    await fn(req, res);
  } catch (error: any) {
    if (error instanceof ManagerError) return res.status(error.status).json({ message: error.message });
    if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors[0]?.message || "Please check the details." });
    console.error(`[Manager] ${req.method} ${req.path} failed:`, error?.message || error);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};

/** Everything that belongs to a shop. Kept as JSON when it is removed, so the admin can bring it back. */
const VENDOR_TABLES = ["restaurant_menu_items", "street_food_items", "cake_products", "service_offerings", "provider_offers"];

async function removeVendor(providerId: string, removedBy: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [vendor] } = await client.query(
      `SELECT p.id, p.business_name, c.slug, row_to_json(p) AS row FROM service_providers p
       LEFT JOIN service_categories c ON c.id = p.category_id WHERE p.id = $1 FOR UPDATE OF p`, [providerId]);
    if (!vendor) throw new ManagerError(404, "This vendor is already removed.");
    if (String(vendor.slug || "").startsWith("grocery")) throw new ManagerError(403, "G-Mart can only be changed by the admin.");

    const { rows: [busy] } = await client.query(
      `SELECT (SELECT count(*) FROM restaurant_orders WHERE provider_id = $1 AND status <> ALL($2))
            + (SELECT count(*) FROM street_food_orders WHERE provider_id = $1 AND status <> ALL($2))
            + (SELECT count(*) FROM grocery_orders WHERE provider_id = $1 AND status <> ALL($2))
            + (SELECT count(*) FROM bookings WHERE provider_id = $1 AND status <> ALL($2)) AS n`,
      [providerId, [...FINISHED_ORDER_STATUSES, "payment_pending"]]);
    if (Number(busy.n) > 0) throw new ManagerError(409, `${vendor.business_name} still has ${busy.n} order(s) or booking(s) open. Finish them first.`);

    const data: Record<string, unknown[]> = { service_providers: [vendor.row] };
    for (const table of VENDOR_TABLES) {
      const { rows } = await client.query(`DELETE FROM ${table} t WHERE provider_id = $1 RETURNING row_to_json(t) AS row`, [providerId]);
      data[table] = rows.map((r: any) => r.row);
    }
    await client.query(`DELETE FROM service_providers WHERE id = $1`, [providerId]);
    await client.query(`INSERT INTO removed_vendors (provider_id, business_name, removed_by, data) VALUES ($1, $2, $3, $4)`,
      [providerId, vendor.business_name, removedBy, JSON.stringify(data)]);
    await client.query("COMMIT");
    return vendor.business_name as string;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

async function restoreVendor(removedId: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [removed] } = await client.query(`SELECT * FROM removed_vendors WHERE id = $1 AND restored_at IS NULL FOR UPDATE`, [removedId]);
    if (!removed) throw new ManagerError(404, "This vendor is already back.");
    for (const table of ["service_providers", ...VENDOR_TABLES]) {
      const rows = removed.data[table];
      if (rows?.length) await client.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(rows)]);
    }
    await client.query(`UPDATE removed_vendors SET restored_at = NOW() WHERE id = $1`, [removedId]);
    await client.query("COMMIT");
    return removed.business_name as string;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const signOutEverywhere = (userId: string) => pool.query(`DELETE FROM session WHERE sess->>'userId' = $1`, [userId]);

const loginId = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_.]{2,29}$/, "Login ID: 3-30 small letters or numbers, no spaces, starting with a letter.");
const password = z.string().min(8, "Password must be at least 8 characters.").max(72);
const phone = z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number.");
const money = z.coerce.number().min(0).max(1_000_000);

// ---------- routes ----------

export function registerManagerRoutes(app: Express, deps: {
  isAdmin: Guard;
  isManager: Guard;
  /** Gives a booking to a technician and rings them (same as the admin's Assign Provider). */
  assignTechnician: (bookingId: string, providerId: string) => Promise<{ status: number; body: any }>;
  broadcastOrderUpdate: (p: { orderId: string; status: string; orderType?: string; riderId?: string; userId?: string }) => void;
  broadcastAdminRefresh: () => void;
  notifyAdminOfRiderResponse: (type: OrderType, order: any, riderId: string, accepted: boolean) => Promise<void>;
  clearVendorCaches: () => void;
}) {
  const { isAdmin, isManager } = deps;

  // ----- deliveries -----
  app.get("/api/manager/orders", isManager, handle(async (req, res) => {
    res.json(await ordersForManager(req.userId!, req.query.history === "1"));
  }));

  // "I'll deliver": only works while the order has no rider, so two people can't both take it.
  app.post("/api/manager/orders/:type/:id/take", isManager, handle(async (req, res) => {
    const { type, id } = req.params;
    if (!isOrderType(type)) throw new ManagerError(400, "Unknown order type.");
    const table: any = ORDER_TABLES[type];
    const [order]: any[] = await db.update(table)
      // A new order becomes accepted; one already being prepared keeps its place.
      .set({ riderId: req.userId, status: sql`case when ${table.status} in ('pending', 'paid') then 'accepted' else ${table.status} end`, riderAcceptedAt: new Date() } as any)
      .where(and(eq(table.id, id), isNull(table.riderId), inArray(table.status, TAKEABLE_ORDER_STATUSES)))
      .returning();
    if (!order) throw new ManagerError(409, "This order is already taken or finished.");
    deps.broadcastOrderUpdate({ orderId: id, status: order.status, orderType: type, riderId: req.userId, userId: order.userId });
    void deps.notifyAdminOfRiderResponse(type, order, req.userId!, true);
    res.json({ message: "Order is yours. Go and pick it up." });
  }));

  // Too many orders at once: hand one back before pickup, the admin gives it to another partner.
  app.post("/api/manager/orders/:type/:id/release", isManager, handle(async (req, res) => {
    const { type, id } = req.params;
    if (!isOrderType(type)) throw new ManagerError(400, "Unknown order type.");
    const table: any = ORDER_TABLES[type];
    const [order]: any[] = await db.update(table)
      .set({ riderId: null, riderAcceptedAt: null, status: sql`case when ${table.status} in ('assigned', 'arrived_at_pickup') then 'ready_for_pickup' else ${table.status} end` } as any)
      .where(and(eq(table.id, id), eq(table.riderId, req.userId!), inArray(table.status, ["assigned", "arrived_at_pickup", ...TAKEABLE_ORDER_STATUSES])))
      .returning();
    if (!order) throw new ManagerError(409, "This order can't be handed back now.");
    deps.broadcastOrderUpdate({ orderId: id, status: order.status, orderType: type, userId: order.userId });
    await deps.notifyAdminOfRiderResponse(type, order, req.userId!, false);
    res.json({ message: "Handed back. The admin will give it to another partner." });
  }));

  // Accept / Start preparing / Ready for pickup, like the admin's order controls.
  app.post("/api/manager/orders/:type/:id/status", isManager, handle(async (req, res) => {
    const { type, id } = req.params;
    if (!isOrderType(type)) throw new ManagerError(400, "Unknown order type.");
    const step = KITCHEN_STEPS.find((s) => s.status === req.body?.status);
    if (!step) throw new ManagerError(400, "Unknown order step.");
    const table: any = ORDER_TABLES[type];
    const [order]: any[] = await db.update(table).set({ status: step.status } as any)
      .where(and(eq(table.id, id), inArray(table.status, [...step.after]))).returning();
    if (!order) throw new ManagerError(409, "This order has already moved ahead.");
    deps.broadcastOrderUpdate({ orderId: id, status: step.status, orderType: type, riderId: order.riderId || undefined, userId: order.userId });
    deps.broadcastAdminRefresh();
    res.json({ message: `${step.label}: saved.` });
  }));

  // ----- bookings -----
  app.get("/api/manager/bookings", isManager, handle(async (req, res) => {
    res.json(await bookingsForManager(req.query.history === "1"));
  }));

  app.get("/api/manager/technicians", isManager, handle(async (_req, res) => {
    const rows = await db.select({
      id: serviceProviders.id, name: serviceProviders.businessName, isAvailable: serviceProviders.isAvailable,
      address: serviceProviders.address, phone: sql<string | null>`coalesce(${serviceProviders.contactPhone}, ${users.phone})`, category: serviceCategories.name,
    }).from(serviceProviders)
      .innerJoin(serviceCategories, eq(serviceProviders.categoryId, serviceCategories.id))
      .leftJoin(users, eq(serviceProviders.userId, users.id))
      .where(inArray(serviceCategories.slug, ["electrician", "plumber"]))
      .orderBy(serviceProviders.businessName);
    res.json(rows);
  }));

  const openBooking = async (id: string) => {
    const [booking] = await db.select().from(bookings).where(eq(bookings.id, id));
    if (!booking || !isManagedService(booking.serviceType)) throw new ManagerError(404, "Booking not found.");
    if (CLOSED_BOOKING_STATUSES.includes(booking.status || "")) throw new ManagerError(409, `This booking is already ${booking.status}.`);
    const visit = (await loadVisits([id])).get(id) || null;
    return { booking, next: nextBookingStep({ status: booking.status, providerId: booking.providerId, visit }) };
  };

  app.post("/api/manager/bookings/:id/assign", isManager, handle(async (req, res) => {
    const { providerId } = z.object({ providerId: z.string().min(1) }).parse(req.body);
    const { booking, next } = await openBooking(req.params.id);
    if (!["assign", ...BOOKING_STEPS].includes(next)) throw new ManagerError(409, "The work has started. The technician can't be changed now.");
    const [technician] = await db.select({ slug: serviceCategories.slug }).from(serviceProviders)
      .innerJoin(serviceCategories, eq(serviceProviders.categoryId, serviceCategories.id)).where(eq(serviceProviders.id, providerId));
    if (!technician || !["electrician", "plumber"].includes(technician.slug)) throw new ManagerError(400, "Choose a technician.");
    const result = await deps.assignTechnician(booking.id, providerId);
    // Assigning resets the status to pending; a booking already confirmed with the customer stays confirmed.
    if (result.status === 200 && ["accepted", "in_progress"].includes(booking.status || "")) {
      await db.update(bookings).set({ status: booking.status }).where(eq(bookings.id, booking.id));
    }
    deps.broadcastAdminRefresh();
    res.status(result.status).json({ message: result.body.message });
  }));

  // Called the customer -> reached the site -> showed the technician the work. Strictly in this order.
  app.post("/api/manager/bookings/:id/step", isManager, handle(async (req, res) => {
    const { step } = z.object({ step: z.enum(BOOKING_STEPS) }).parse(req.body);
    const { booking, next } = await openBooking(req.params.id);
    if (next !== step) throw new ManagerError(409, "Please finish the earlier step first.");
    const column = STEP_COLUMN[step];
    await pool.query(
      `INSERT INTO booking_visits (booking_id, manager_id, ${column}) VALUES ($1, $2, NOW())
       ON CONFLICT (booking_id) DO UPDATE SET manager_id = $2, ${column} = COALESCE(booking_visits.${column}, NOW())`,
      [booking.id, req.userId]);
    // "accepted" can still be cancelled by the customer; from the visit on it can't.
    const status = step === "called" ? "accepted" : "in_progress";
    if (!(step === "called" && booking.status === "in_progress")) {
      await db.update(bookings).set({ status }).where(and(eq(bookings.id, booking.id), notInArray(bookings.status, CLOSED_BOOKING_STATUSES)));
    }
    if (step === "called") {
      void pushToCustomer(booking.userId, "✅ Booking Confirmed!", `Your ${booking.serviceType} booking is confirmed. Our manager will come with the technician.`, booking.id);
    }
    deps.broadcastAdminRefresh();
    res.json({ message: "Saved." });
  }));

  // Work done: makes the final bill. The customer pays the manager now, or later in the app.
  app.post("/api/manager/bookings/:id/finish", isManager, handle(async (req, res) => {
    const input = z.object({
      serviceCharge: money,
      spareParts: z.array(z.object({ part: z.string().trim().min(1, "Write the part's name.").max(60), cost: money })).max(40).default([]),
      payment: z.enum(["cash", "online", "later"]),
    }).parse(req.body);
    const { booking, next } = await openBooking(req.params.id);
    if (next !== "finish") throw new ManagerError(409, "Please finish the earlier steps first.");
    const partsTotal = input.spareParts.reduce((sum, p) => sum + p.cost, 0);
    const total = input.serviceCharge + partsTotal;
    if (total <= 0) throw new ManagerError(400, "Enter the bill amount.");
    const paid = input.payment !== "later";

    await db.transaction(async (tx) => {
      // Claiming the booking first means a double tap can't make two bills.
      const [claimed] = await tx.update(bookings)
        .set({ status: paid ? "completed" : "pending_payment", ...(paid ? { paymentMethod: input.payment === "cash" ? "cod" : "online" } : {}) })
        .where(and(eq(bookings.id, booking.id), notInArray(bookings.status, [...CLOSED_BOOKING_STATUSES, "pending_payment"])))
        .returning({ id: bookings.id });
      if (!claimed) throw new ManagerError(409, "The bill is already made.");
      const [invoice] = await tx.insert(invoices).values({
        bookingId: booking.id, providerId: booking.providerId!, userId: booking.userId,
        sparePartsDetails: input.spareParts, sparePartsTotal: partsTotal.toFixed(2),
        serviceCharge: input.serviceCharge.toFixed(2), totalAmount: total.toFixed(2),
        paymentStatus: paid ? "completed" : "pending",
        razorpayPaymentId: paid ? (input.payment === "cash" ? "COD" : "MANAGER_CONFIRMED") : null,
      }).returning({ id: invoices.id });
      await tx.update(bookings).set({ invoiceId: invoice.id }).where(eq(bookings.id, booking.id));
    });
    await pool.query(`UPDATE booking_visits SET finished_at = NOW() WHERE booking_id = $1`, [booking.id]);
    void pushToCustomer(booking.userId, "🧾 Work completed", paid ? `Your bill of ₹${total} is paid. Thank you!` : `Your bill is ₹${total}. Please pay the manager or pay in the app.`, booking.id);
    deps.broadcastAdminRefresh();
    res.json({ message: "Bill is ready. Tap Print Bill." });
  }));

  // The bill was left unpaid and the customer has now paid the manager.
  app.post("/api/manager/bookings/:id/payment", isManager, handle(async (req, res) => {
    const { payment } = z.object({ payment: z.enum(["cash", "online"]) }).parse(req.body);
    const { booking, next } = await openBooking(req.params.id);
    if (next !== "collect_payment" || !booking.invoiceId) throw new ManagerError(409, "There is no unpaid bill on this booking.");
    await db.update(bookings).set({ paymentMethod: payment === "cash" ? "cod" : "online" }).where(eq(bookings.id, booking.id));
    if (payment === "cash") await storage.payInvoiceByCod(booking.invoiceId);
    else await storage.adminConfirmInvoicePayment(booking.invoiceId);
    deps.broadcastAdminRefresh();
    res.json({ message: "Payment saved." });
  }));

  app.post("/api/manager/bookings/:id/cancel", isManager, handle(async (req, res) => {
    const { booking, next } = await openBooking(req.params.id);
    if (next === "collect_payment") throw new ManagerError(409, "The bill is already made. Ask the admin to cancel it.");
    await db.update(bookings).set({ status: "cancelled" }).where(and(eq(bookings.id, booking.id), notInArray(bookings.status, CLOSED_BOOKING_STATUSES)));
    void pushToCustomer(booking.userId, "❌ Booking Cancelled", `Your ${booking.serviceType} booking has been cancelled.`, booking.id);
    deps.broadcastAdminRefresh();
    res.json({ message: "Booking cancelled." });
  }));

  // ----- vendors (adding, phone and location use the admin's own routes) -----
  app.delete("/api/manager/vendors/:id", isManager, handle(async (req, res) => {
    const name = await removeVendor(req.params.id, req.userId!);
    deps.clearVendorCaches();
    res.json({ message: `${name} removed.` });
  }));

  // ----- admin: Manager section -----
  app.get("/api/admin/managers", isAdmin, handle(async (_req, res) => {
    const managers = await pool.query(`
      SELECT u.id, u.username, u.phone, u.created_at AS "createdAt", COALESCE(d.is_active, true) AS active,
        (SELECT count(*)::int FROM (
          SELECT rider_id, delivered_at, status FROM restaurant_orders UNION ALL
          SELECT rider_id, delivered_at, status FROM street_food_orders UNION ALL
          SELECT rider_id, delivered_at, status FROM grocery_orders) o
          WHERE o.rider_id = u.id AND o.status = 'delivered'
            AND (o.delivered_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date) AS "deliveredToday",
        (SELECT count(*)::int FROM (
          SELECT rider_id, status FROM restaurant_orders UNION ALL
          SELECT rider_id, status FROM street_food_orders UNION ALL
          SELECT rider_id, status FROM grocery_orders) o
          WHERE o.rider_id = u.id AND o.status <> ALL($1)) AS "deliveringNow",
        (SELECT count(*)::int FROM booking_visits v WHERE v.manager_id = u.id
            AND (v.finished_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date) AS "jobsToday"
      FROM users u JOIN delivery_partners d ON d.user_id = u.id
      WHERE u.role = 'manager' ORDER BY u.created_at`, [FINISHED_ORDER_STATUSES]);
    const removed = await pool.query(`
      SELECT r.id, r.business_name AS "businessName", r.removed_at AS "removedAt", u.username AS "removedBy"
      FROM removed_vendors r LEFT JOIN users u ON u.id = r.removed_by
      WHERE r.restored_at IS NULL ORDER BY r.removed_at DESC LIMIT 50`);
    res.json({ managers: managers.rows, openBookings: await bookingsForManager(false), removedVendors: removed.rows });
  }));

  app.post("/api/admin/managers", isAdmin, handle(async (req, res) => {
    const input = z.object({ username: loginId, phone, password }).parse(req.body);
    if (await storage.getUserByUsername(input.username)) throw new ManagerError(400, "This login ID is already used. Choose another.");
    const hash = await bcrypt.hash(input.password, 10);
    await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({
        username: input.username, phone: input.phone, password: hash, role: "manager",
        email: `manager_${input.username}@shirurexpress.invalid`,
      }).returning({ id: users.id });
      await tx.insert(deliveryPartners).values({ userId: user.id, vehicleType: "bike", isOnline: true });
    });
    await refreshManagerContact();
    res.status(201).json({ message: `Manager account ready. Login ID: ${input.username}` });
  }));

  app.patch("/api/admin/managers/:id", isAdmin, handle(async (req, res) => {
    const input = z.object({ active: z.boolean().optional(), password: password.optional(), phone: phone.optional() }).parse(req.body);
    const user = await storage.getUser(req.params.id);
    if (user?.role !== "manager") throw new ManagerError(404, "Manager not found.");
    if (input.active !== undefined) await db.update(deliveryPartners).set({ isActive: input.active }).where(eq(deliveryPartners.userId, user.id));
    if (input.phone) await db.update(users).set({ phone: input.phone }).where(eq(users.id, user.id));
    if (input.password) await db.update(users).set({ password: await bcrypt.hash(input.password, 10) }).where(eq(users.id, user.id));
    // A new password or a switched-off account signs him out of every phone.
    if (input.password || input.active === false) await signOutEverywhere(user.id);
    if (input.active === false) await db.update(users).set({ fcmToken: null, fcmTokens: [] }).where(eq(users.id, user.id));
    await refreshManagerContact();
    res.json({ message: "Saved." });
  }));

  app.post("/api/admin/removed-vendors/:id/restore", isAdmin, handle(async (req, res) => {
    const name = await restoreVendor(Number(req.params.id) || 0);
    deps.clearVendorCaches();
    res.json({ message: `${name} is back in the app.` });
  }));
}
