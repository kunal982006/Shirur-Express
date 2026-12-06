// "Share Snap": after an order is delivered, the customer can share one premium snap
// (blurred lights + a "NOW SERVING · <name>'s dinner · Shirur Express" sticker) to Snapchat.
// The image is drawn in the app; the server only checks the order and allows one share per order.

import type { Express, RequestHandler } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { sendPushNotification } from "./firebase";
import { groceryOrders, restaurantOrders, snapShares, streetFoodOrders } from "@shared/schema";
import { SHARE_SNAP_ENABLED } from "@shared/feature-flags";

const TABLES = [restaurantOrders, streetFoodOrders, groceryOrders] as const;
// Wait a little after delivery: the customer is opening the bag first.
const PROMPT_DELAY_MS = 10 * 60 * 1000;

/** The customer's delivered order, from whichever order table holds it. */
async function findDeliveredOrder(orderId: string, userId: string) {
  for (const t of TABLES) {
    const [o] = await db.select({ id: t.id, status: t.status, deliveredAt: t.deliveredAt })
      .from(t).where(and(eq(t.id, orderId), eq(t.userId, userId))).limit(1);
    if (o) return o.status === "delivered" ? o : null;
  }
  return null;
}

/** "rahul_patil" → "Rahul". Empty when the username isn't a name (the app then writes "My dinner"). */
export function snapFirstName(username: string | null | undefined): string {
  const first = (username || "").trim().split(/[\s._-]+/)[0] || "";
  if (!/^[A-Za-z]{2,15}$/.test(first)) return "";
  return first[0].toUpperCase() + first.slice(1).toLowerCase();
}

export function registerSnapShareRoutes(app: Express, isLoggedIn: RequestHandler) {
  // Paused (shared/feature-flags.ts): the snap page shows nothing to share.
  app.use("/api/snap-share", (_req, res, next) => {
    if (SHARE_SNAP_ENABLED) return next();
    res.status(404).json({ message: "Snap sharing is not available right now." });
  });
  app.get("/api/snap-share/:orderId", isLoggedIn, async (req: any, res) => {
    try {
      const order = await findDeliveredOrder(req.params.orderId, req.userId);
      if (!order) return res.status(404).json({ message: "This order isn't delivered yet." });
      const [shared] = await db.select().from(snapShares).where(eq(snapShares.orderId, order.id)).limit(1);
      const user = await storage.getUser(req.userId);
      res.json({
        orderId: order.id,
        name: snapFirstName(user?.username),
        deliveredAt: order.deliveredAt,
        shared: !!shared,
      });
    } catch (error: any) {
      console.error("Snap share error:", error?.message || error);
      res.status(500).json({ message: "Couldn't load your snap." });
    }
  });

  // Called once the snap was handed to Snapchat. One share per order.
  app.post("/api/snap-share/:orderId", isLoggedIn, async (req: any, res) => {
    try {
      const order = await findDeliveredOrder(req.params.orderId, req.userId);
      if (!order) return res.status(404).json({ message: "This order isn't delivered yet." });
      const inserted = await db.insert(snapShares).values({ orderId: order.id, userId: req.userId })
        .onConflictDoNothing().returning();
      if (!inserted.length) return res.status(409).json({ message: "This snap was already shared." });
      res.json({ shared: true });
    } catch (error: any) {
      console.error("Snap share save error:", error?.message || error);
      res.status(500).json({ message: "Couldn't save your share." });
    }
  });
}

/** After delivery, invite the customer to share their snap. Never throws. */
export function scheduleSnapPrompt(order: { id: string; userId?: string | null }) {
  if (!SHARE_SNAP_ENABLED) return; // paused: no "share a snap" notification after delivery
  if (!order?.id || !order.userId) return;
  const timer = setTimeout(async () => {
    try {
      const user: any = await storage.getUser(order.userId!);
      const tokens: string[] = Array.from(new Set(
        (Array.isArray(user?.fcmTokens) ? user.fcmTokens : [user?.fcmToken]).filter(Boolean),
      ));
      const title = "Your order has been delivered 🛍️";
      const body = "Share a snap with your friends & explore Shirur Express ✨";
      for (const token of tokens) {
        await sendPushNotification(token, {
          type: "ORDER_UPDATE",
          title,
          body,
          data: { type: "SHARE_SNAP", title, body, orderId: order.id, navigateTo: `/share-snap/${order.id}` },
        }).catch(() => {});
      }
    } catch (err: any) {
      console.error("[Snap Prompt]", err?.message || err);
    }
  }, PROMPT_DELAY_MS);
  timer.unref?.();
}
