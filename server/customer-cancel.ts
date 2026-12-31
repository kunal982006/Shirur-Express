// A customer cancels their own food or grocery order while the shop has not accepted it.
// Coins and coupon uses come back by themselves: both ignore cancelled orders.
// Refunds are not sent from here: the admin is told which payment to refund in Razorpay.

import type { Express, RequestHandler } from "express";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { groceryOrders, restaurantOrders, streetFoodOrders } from "@shared/schema";
import { CUSTOMER_CANCELLABLE_STATUSES, isPaidOnline } from "@shared/order-cancel";
import { sendPushNotification } from "./firebase";

const TABLES = { grocery: groceryOrders, restaurant: restaurantOrders, street_food: streetFoodOrders } as const;
type OrderType = keyof typeof TABLES;
const isOrderType = (v: string): v is OrderType => Object.prototype.hasOwnProperty.call(TABLES, v);

type Deps = {
  isLoggedIn: RequestHandler;
  broadcastOrderUpdate: (p: { orderId: string; status: string; orderType?: string; userId?: string }) => void;
  notifyAdmin: (p: { title: string; body: string; data?: Record<string, string>; pushType?: "ORDER_REQUEST" | "ORDER_UPDATE" }) => Promise<void>;
};

/** Shop and admin are told not to prepare it. Never throws. */
async function tellShopAndAdmin(type: OrderType, order: any, deps: Deps) {
  const number = String(order.id).slice(0, 8);
  const amount = order.totalAmount ?? order.total;
  const provider = order.providerId ? await storage.getServiceProvider(order.providerId).catch(() => undefined) : undefined;
  try {
    const shopUser: any = type === "street_food" ? await storage.getUserByUsername("streetfood_admin") : provider?.user;
    const tokens: string[] = Array.isArray(shopUser?.fcmTokens) ? shopUser.fcmTokens : shopUser?.fcmToken ? [shopUser.fcmToken] : [];
    await Promise.allSettled(Array.from(new Set(tokens)).map((token) => sendPushNotification(token, {
      type: "ORDER_UPDATE",
      title: "❌ Order cancelled by customer",
      body: `Order #${number} (₹${amount}) is cancelled. Please don't prepare it.`,
      data: { orderId: String(order.id), orderType: type, navigateTo: "/provider/dashboard" },
    })));
  } catch (err: any) {
    console.error("[Customer Cancel] Shop notification failed:", err?.message || err);
  }
  await deps.notifyAdmin({
    pushType: "ORDER_UPDATE",
    title: isPaidOnline(order) ? `❌ Order cancelled: refund ₹${amount}` : "❌ Order cancelled by customer",
    body: `Order #${number} from ${provider?.businessName || "the shop"}. ` +
      (isPaidOnline(order) ? `Paid online: refund it in Razorpay (${order.razorpayPaymentId || "see order"}).` : "Cash on delivery, no refund needed."),
    data: { orderId: String(order.id), orderType: type },
  }).catch((err: any) => console.error("[Customer Cancel] Admin notification failed:", err?.message || err));
}

export function registerCustomerCancel(app: Express, deps: Deps) {
  app.post("/api/customer/orders/:type/:id/cancel", deps.isLoggedIn, async (req, res) => {
    try {
      const { type, id } = req.params;
      if (!isOrderType(type)) return res.status(400).json({ message: "Unknown order type." });
      const userId = (req as any).userId as string;
      const table: any = TABLES[type];

      // One conditional update: if the shop accepts at the same moment, only one of the two wins.
      const [order]: any[] = await db.update(table)
        .set({ status: "cancelled" } as any)
        .where(and(eq(table.id, id), eq(table.userId, userId), isNull(table.riderId), inArray(table.status, [...CUSTOMER_CANCELLABLE_STATUSES])))
        .returning();
      if (!order) {
        const [current]: any[] = await db.select({ status: table.status }).from(table).where(and(eq(table.id, id), eq(table.userId, userId)));
        if (!current) return res.status(404).json({ message: "Order not found." });
        if (current.status === "cancelled") return res.json({ status: "cancelled", refund: false });
        return res.status(409).json({ message: "The shop has already accepted this order, so it can't be cancelled now." });
      }

      console.log(`[Customer Cancel] ${type} order ${id} cancelled by the customer.`);
      deps.broadcastOrderUpdate({ orderId: id, status: "cancelled", orderType: type, userId });
      res.json({ status: "cancelled", refund: isPaidOnline(order) });
      void tellShopAndAdmin(type, order, deps);
    } catch (error: any) {
      console.error("Customer cancel order error:", error);
      res.status(500).json({ message: "Could not cancel the order. Please try again." });
    }
  });
}
