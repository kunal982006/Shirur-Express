import { gstPercentOf } from "@shared/gst";
import { registerAnalyticsRoutes } from "./analytics-routes";
import { registerBillRoutes } from "./bill-routes";
import { GMART_HOURS_TEXT, GMART_MAINTENANCE_TEXT, isGmartUnderMaintenance, isWithinGmartHours } from "@shared/gmart-hours";
import { CouponError, couponCodeFrom, itemsSubtotal, placeOrderWithCoupon, registerCouponRoutes } from "./coupon-routes";
import { CoinError, placeFoodOrder, recordCoinEarning, registerCoinRoutes } from "./coin-routes";
import { isAddOnCategory, ADD_ON_ONLY_MESSAGE } from "@shared/add-ons";
import { isCallRequest } from "@shared/call-request";
import { registerReviewPromptRoutes } from "./review-prompt";
import { registerSnapShareRoutes } from "./snap-share";
import { registerQrLandingRoutes } from "./qr-landing";
import { registerTechnicianApplicationRoutes } from "./technician-applications";
import { registerGroceryCatalogSync } from "./grocery-catalog-sync";
import { registerGmartAiRoutes } from "./gmart-ai/routes";
import { gmartCustomerPrice, withCustomerPrice, GMART_DELIVERY_FEE } from "@shared/grocery-pricing";
import { GMART_BEST_SELLERS } from "@shared/gmart-best-sellers";
import { priceOrder } from "@shared/coupons";
import { searchGroceryProducts, browseGroceryTile, searchGroceryShelf, groceryShelfCounts } from "./grocery-search";
import { registerGroceryPhotoReview } from "./grocery-photo-review";
import { attachSettlements, registerSettlementRoutes } from "./rider-settlement";
// server/routes.ts (FIXED FOR DATE BUG)

import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import {
  ensureManagerTables, isActiveManager, managerContact, notifyManagers, refreshManagerContact, registerManagerRoutes,
} from "./manager-routes";
import { isManagedService } from "@shared/manager";
import bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import { uploadToCloudinary } from './cloudinary';
import multer from 'multer';

const upload = multer({ storage: multer.memoryStorage() });

import { storage } from "./storage";
import { EKADASHI_ENDS_AT, EKADASHI_ITEMS, currentUpvasDay, isEkadashiLive } from "@shared/ekadashi";
import { locationFromMapsLink } from "./maps-link";
import { BookingBillError, bookingBillSchema, finishBilledBooking, hasPaidBill, notifyBill, saveBookingBill } from "./booking-bill";
import { forgetShopClosure, startShopReopening } from "./shop-closures";
import { registerCustomerCancel } from "./customer-cancel";
import { registerSharePages } from "./share-pages";
import { arrivalMinutesForOrder, markLiveStatusCapable, pushOrderStatusToCustomer, refreshArrivalTimesForRider } from "./order-status-push";
import { FOOD_COLLECTIONS, getFoodCollection, getFoodCollectionSlugs, getIstMinutes, isNonVegDish, orderFoodCollectionFeed } from "@shared/food-collections";
import { PINNED_DISHES, PINNED_ROW_SLUGS, findPinnedIndex, findSpecialtyTag, isExtraFor, rotationRank } from "./food-highlights";
import { CHOICE_TITLES, displayName, matchShirurOrdering, pickExtras, type OrderingCard, type OrderingEntry, type OrderingTab } from "./shirur-ordering";
import { LOCAL_FAVOURITES, LOCAL_FAVOURITE_FIGURES, liveFigure, withoutPortion } from "./local-favourites";
import { db } from "./db";
import { eq, ne, and, or, inArray, ilike, gt, desc, asc, count, gte, sql, aliasedTable, isNull, isNotNull } from "drizzle-orm";
import {
  insertBookingSchema,
  insertGroceryOrderSchema,
  insertRentalPropertySchema,
  insertStreetFoodOrderSchema, // NAYA IMPORT
  insertServiceProviderSchema,
  insertInvoiceSchema, // NAYA IMPORT
  invoices,
  type InsertInvoice,
  insertServiceOfferingSchema, // NAYA IMPORT
  serviceProviders, // NAYA IMPORT
  insertRestaurantOrderSchema, // NAYA IMPORT
  groceryProducts, // NAYA IMPORT
  cakeProducts, // Fix: Import this
  streetFoodItems, // Product search support
  restaurantMenuItems, // Product search support
  serviceOfferings, // Beauty Parlor service combo support
  insertDeliveryPartnerSchema, // DELIVERY PARTNER IMPORT
  deliveryPartners, // DELIVERY PARTNER TABLE
  restaurantOrders, // FOR RIDER QUERIES
  providerOffers, // OFFERS CAROUSEL
  insertProviderOfferSchema, // OFFERS CAROUSEL
  users, // FOR FCM DEBUG ENDPOINT
  bookings, // FOR NOTIFICATIONS
  groceryOrders, // FOR NOTIFICATIONS
  streetFoodOrders, // FOR NOTIFICATIONS
  serviceCategories, // FOR ADMIN DASHBOARD
  appSettings, // PLATFORM TOGGLE
  adminPromotionalOffers, // ADMIN PROMOS
  insertAdminPromotionalOfferSchema, // ADMIN PROMOS
  insertQrOrderSchema, // QR WALK-IN ORDERS
  qrOrders, // QR WALK-IN ORDERS
  insertPhoneListingSchema, // PHONE LISTINGS
  phoneListings, // PHONE LISTINGS
  type User,
} from "@shared/schema";
import { isComboDishOffNow } from "@shared/offers";
import { displayDeliveryAddress } from "@shared/delivery-address";

import { razorpayInstance, verifyPaymentSignature, verifyWebhookSignature } from "./razorpay-client";

// NAYA IMPORT: z for validation
import { z } from "zod";

import { sendPushNotification, verifyPhoneIdToken } from "./firebase";
import { setOrderStateResolver, stopRingsForToken } from "./ring-repeat";
import { importGmartProducts } from "./import-gmart-products";
import { trackLead, trackPurchase, isConversionsApiConfigured } from "./facebook-conversions";

// ===== PERFORMANCE: In-memory cache for read-heavy public endpoints =====
const apiCache = new Map<string, { data: any; expiry: number }>();

function getCachedOrFetch<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
  const cached = apiCache.get(key);
  if (cached && Date.now() < cached.expiry) {
    return Promise.resolve(cached.data as T);
  }
  return fetcher().then(data => {
    apiCache.set(key, { data, expiry: Date.now() + ttlMs });
    return data;
  });
}
// ========================================================================

// ===== ADMIN NOTIFICATION HELPER =====
// Sends a copy of every order/booking notification to the admin (main_branch) account
async function notifyAdmin(payload: {
  title: string;
  body: string;
  data?: Record<string, string>;
  /** ORDER_REQUEST rings like a new order (default); ORDER_UPDATE is a normal notification. */
  pushType?: 'ORDER_REQUEST' | 'ORDER_UPDATE';
}) {
  // Open admin panels refresh their order and booking lists right away.
  broadcastAdminRefresh();
  // The manager is rung for new deliveries and for the bookings he handles, nothing else.
  const { orderType, type, serviceType } = payload.data || {};
  if (payload.pushType !== 'ORDER_UPDATE' && !type &&
    (isCommerceOrderType(orderType) || (orderType === 'service' && isManagedService(serviceType)))) {
    void notifyManagers({ title: payload.title, body: payload.body, data: payload.data });
  }
  try {
    const adminUser = await storage.getUserByUsername('main_branch');
    if (!adminUser) return;

    const allTokens: string[] = [];
    if (adminUser.fcmTokens && Array.isArray(adminUser.fcmTokens)) {
      allTokens.push(...adminUser.fcmTokens);
    } else if (adminUser.fcmToken) {
      allTokens.push(adminUser.fcmToken);
    }
    const uniqueTokens = Array.from(new Set(allTokens));
    if (uniqueTokens.length === 0) return;

    console.log(`[FCM Admin] Sending notification to main_branch (${uniqueTokens.length} device(s))`);
    for (const deviceToken of uniqueTokens) {
      await sendPushNotification(deviceToken, {
        type: payload.pushType || 'ORDER_REQUEST',
        title: `👑 ${payload.title}`,
        body: payload.body,
        data: { ...payload.data, navigateTo: '/admin' },
      });
    }
  } catch (err: any) {
    console.error('[FCM Admin] Notification failed (non-critical):', err?.message);
  }
}
// =====================================================================

// ===== REAL-TIME SSE ORDER EVENT BROADCASTER =====
type SseClient = { res: Response; userId?: string };
const orderSseClients = new Set<SseClient>();

export function broadcastOrderUpdate(payload: {
  orderId: string;
  status: string;
  orderType?: string;
  riderId?: string;
  userId?: string;
}) {
  const data = JSON.stringify({
    ...payload,
    timestamp: Date.now(),
  });
  console.log(`[SSE Broadcast] Order ${payload.orderId} status changed to '${payload.status}' — notifying ${orderSseClients.size} live client(s)`);

  // Update the customer's live order-status notification (fire and forget).
  void pushOrderStatusToCustomer(payload);

  orderSseClients.forEach((client) => {
    try {
      client.res.write(`event: order_update\ndata: ${data}\n\n`);
    } catch (err) {
      orderSseClients.delete(client);
    }
  });
}

/** Tells open admin panels that a delivery partner accepted or turned down an order. Only the order id. */
function broadcastRiderResponse(payload: { orderId: string; accepted: boolean }) {
  const data = JSON.stringify({ ...payload, timestamp: Date.now() });
  orderSseClients.forEach((client) => {
    try {
      client.res.write(`event: rider_response\ndata: ${data}\n\n`);
    } catch (err) {
      orderSseClients.delete(client);
    }
  });
}

/** Tells open admin panels that a new order or booking arrived. Carries no order details. */
function broadcastAdminRefresh() {
  const data = JSON.stringify({ timestamp: Date.now() });
  orderSseClients.forEach((client) => {
    try {
      client.res.write(`event: admin_refresh\ndata: ${data}\n\n`);
    } catch (err) {
      orderSseClients.delete(client);
    }
  });
}
// =================================================

// Custom request types
interface CustomRequest extends Request {
  provider?: {
    id: string;
    userId: string;
    categoryId: string;
  };
  userId?: string;
}
interface AuthRequest extends Request {
  userId?: string;
  user?: User;
}
interface DeliveryPartnerRequest extends Request {
  userId?: string;
  deliveryPartner?: {
    id: string;
    userId: string;
    vehicleType: string;
    isOnline: boolean | null;
  };
}

// Middleware: Check if user is logged in
const isLoggedIn = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Aap logged in nahi hain." });
  }
  req.userId = req.session.userId;
  next();
};

// Middleware: Check if user is a provider
const isProvider = async (req: CustomRequest, res: Response, next: NextFunction) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Aap logged in nahi hain." });
  }
  const provider = await storage.getProviderByUserId(req.session.userId);
  if (!provider) {
    return res.status(403).json({ message: "Aap ek service provider nahi hain." });
  }
  req.provider = provider;
  req.userId = req.session.userId;
  next();
};

// Middleware: Check if user is a delivery partner
const isDeliveryPartner = async (req: DeliveryPartnerRequest, res: Response, next: NextFunction) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "You are not logged in." });
  }
  const partner = await storage.getDeliveryPartnerByUserId(req.session.userId);
  if (!partner) {
    return res.status(403).json({ message: "You are not registered as a delivery partner." });
  }
  req.deliveryPartner = partner;
  req.userId = req.session.userId;
  next();
};

// Middleware: Check if user is an admin
const isAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Not logged in." });
  }
  const user = await storage.getUser(req.session.userId);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ message: "Admin access required." });
  }
  req.userId = req.session.userId;
  req.user = user;
  next();
};

// Middleware: the Shirur Express manager (account switched on by the admin)
const isManager = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Not logged in." });
  }
  const user = await storage.getUser(req.session.userId);
  if (!user || !(await isActiveManager(user))) {
    return res.status(403).json({ message: "Manager access required." });
  }
  req.userId = user.id;
  req.user = user;
  next();
};

// Vendor tools shared by the admin and the manager.
const isAdminOrManager = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const user = req.session.userId ? await storage.getUser(req.session.userId) : undefined;
  return user?.role === "manager" ? isManager(req, res, next) : isAdmin(req, res, next);
};

// While a manager is working, he runs electrician / plumber jobs: the technician can't
// confirm, cancel or bill them from their own app.
const technicianRunsJob = async (req: Request, res: Response, next: NextFunction) => {
  if (!managerContact()) return next();
  const booking = await storage.getBooking(req.params.id).catch(() => undefined);
  if (!booking || !isManagedService(booking.serviceType)) return next();
  res.status(409).json({ message: "The Shirur Express manager is handling this job. Please call the manager." });
};

/** A coupon can bring an order to ₹0. Razorpay can't take ₹0, so it is placed at once as cash with nothing to collect. */
function nothingToPay(total: number): { paymentMethod?: "cod"; status?: "pending" } {
  return total <= 0 ? { paymentMethod: "cod", status: "pending" } : {};
}

const commerceOrderTypes = ["grocery", "restaurant", "street_food"] as const;
type CommerceOrderType = typeof commerceOrderTypes[number];

function isCommerceOrderType(value: unknown): value is CommerceOrderType {
  return typeof value === "string" && commerceOrderTypes.includes(value as CommerceOrderType);
}

const commerceOrderTables = {
  grocery: groceryOrders,
  restaurant: restaurantOrders,
  street_food: streetFoodOrders,
} as const;

// An online order that has not been matched to a payment yet is either still waiting
// ("payment_pending") or was cancelled because the customer's app reported the payment as
// dismissed/failed. Both can still turn out to be paid (a UPI payment that completes late,
// an app that was closed before it could report back), so both stay eligible for confirmation.
const UNSETTLED_PAYMENT_STATUSES = ["payment_pending", "cancelled"];

async function getCommerceOrder(orderType: CommerceOrderType, orderId: string) {
  if (orderType === "street_food") return storage.getStreetFoodOrder(orderId);
  if (orderType === "restaurant") return storage.getRestaurantOrder(orderId);
  return storage.getGroceryOrder(orderId);
}

// Lets ring-repeat.ts tell whether an order is still waiting: the iPhone keeps ringing while
// this fingerprint (status + assigned rider) stays the same as when the first ring went out.
setOrderStateResolver(async (orderType, orderId) => {
  let order: any;
  if (isCommerceOrderType(orderType)) order = await getCommerceOrder(orderType, orderId);
  else if (orderType === "service") order = await storage.getBooking(orderId);
  else if (orderType === "qr_walkin") order = await storage.getQrOrder(orderId);
  else return null;
  if (!order) return null;
  return `${order.status ?? ""}|${order.riderId ?? ""}`;
});

// ===== PLATFORM SERVICES TOGGLE (in-memory for fast checks) =====
let servicesEnabled = true;
let groceryEnabled = false; // Grocery service temporarily closed
/** The admin's switch is on, it is within G-Mart's daily hours and no maintenance is going on. */
const isGroceryOpen = () => groceryEnabled && isWithinGmartHours() && !isGmartUnderMaintenance();

// ===== FOOD PAUSE (technical update) =====
// Food orders (street food + restaurants) are paused until this time and reopen on their own.
// Every order attempt during the pause is logged here and sent to the admin as a push alert.
const FOOD_PAUSE_UNTIL = new Date("2026-11-21T15:00:00+05:30");
const FOOD_PAUSE_MESSAGE =
  "Food ordering is paused until 3:00 PM today for a technical update. Please order again after 3 PM. Sorry for the inconvenience!";
const isFoodPaused = () => Date.now() < FOOD_PAUSE_UNTIL.getTime();

type FoodPauseAttempt = {
  at: string;
  orderType: string;
  userId: string;
  name: string;
  phone: string;
  amount: string;
  items: string;
};
const foodPauseAttempts: FoodPauseAttempt[] = [];

async function recordFoodPauseAttempt(userId: string, orderType: string, body: any) {
  const user = await storage.getUser(userId).catch(() => undefined);
  const items = Array.isArray(body?.items)
    ? body.items.map((i: any) => `${i.quantity}x ${i.name}`).join(", ")
    : "";
  const attempt: FoodPauseAttempt = {
    at: new Date().toISOString(),
    orderType,
    userId,
    name: (user as any)?.fullName || (user as any)?.name || user?.username || "Unknown",
    phone: (user as any)?.phone || "N/A",
    amount: String(body?.totalAmount ?? body?.total ?? ""),
    items,
  };
  foodPauseAttempts.unshift(attempt);
  if (foodPauseAttempts.length > 500) foodPauseAttempts.length = 500;
  console.log(`[Food Pause] Blocked ${orderType} order attempt by ${attempt.name} (${attempt.phone}) ₹${attempt.amount}`);
  void notifyAdmin({
    title: "Order attempt while food is paused",
    body: `${attempt.name} • 📞 ${attempt.phone} • ₹${attempt.amount || "?"} • ${items || orderType}`,
    data: { orderType, type: "food_pause_attempt" },
  });
}

// Technicians (electricians, plumbers, parlours) never get a customer's phone number: they call
// Shirur Express, and the call is forwarded to the customer. That keeps customers from being
// asked to book directly next time.
const SHIRUR_EXPRESS_CALL_NUMBER = "7840940113";
const PHONE_IN_TEXT = /(?:\+?91[\s-]*)?(?:\d[\s-]*){9}\d/g;
const hidePhoneNumbers = (text: string | null | undefined) => (text ? text.replace(PHONE_IN_TEXT, "[number hidden]") : text);
// Many usernames are the customer's phone number or email.
const customerDisplayName = (name: string | null | undefined) =>
  !name || /\d{6,}|@/.test(name) ? "Customer" : name;
/** The number a technician calls: the manager for the jobs he runs, otherwise Shirur Express. */
const technicianCallNumber = (serviceType: string | null | undefined) =>
  (isManagedService(serviceType) && managerContact()?.phone) || SHIRUR_EXPRESS_CALL_NUMBER;

function bookingForTechnician<T extends Record<string, any>>(booking: T) {
  const { userPhone, user, ...rest } = booking as any;
  return {
    ...rest,
    userAddress: hidePhoneNumbers(rest.userAddress),
    notes: hidePhoneNumbers(rest.notes),
    user: user ? { id: user.id, username: customerDisplayName(user.username) } : user,
    callNumber: technicianCallNumber(rest.serviceType),
    // Set while a manager is working: he talks to the customer and makes the bill.
    managerName: isManagedService(rest.serviceType) ? managerContact()?.name ?? null : null,
  };
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Share links for dishes and salon services (/s/...): link previews + open the app or the store.
  registerSharePages(app);

  const httpServer = createServer(app);

  // --- Load services_enabled and grocery_enabled from DB on startup ---
  try {
    const setting = await db.query.appSettings.findFirst({
      where: eq(appSettings.key, 'services_enabled'),
    });
    if (setting) {
      servicesEnabled = setting.value === 'true';
    } else {
      // Seed default setting
      await db.insert(appSettings).values({
        key: 'services_enabled',
        value: 'true',
      });
    }

    const grocerySetting = await db.query.appSettings.findFirst({
      where: eq(appSettings.key, 'grocery_enabled'),
    });
    if (grocerySetting) {
      groceryEnabled = grocerySetting.value === 'true';
    } else {
      await db.insert(appSettings).values({
        key: 'grocery_enabled',
        value: 'false',
      });
    }

    console.log(`✅ Platform services status loaded: ${servicesEnabled ? 'OPEN' : 'CLOSED'}, Grocery: ${groceryEnabled ? 'OPEN' : 'CLOSED'}`);
  } catch (e: any) {
    console.error('⚠️ Could not load platform settings:', e.message);
  }

  // --- HEALTH CHECK ROUTE ---
  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "OK", timestamp: new Date() });
  });

  // --- ONE QR FOR BOTH STORES (printed on shop posters: never change this path) ---
  // iPhone/iPad → App Store, everything else → Play Store.
  app.get("/get-app", (req, res) => {
    const ua = String(req.headers["user-agent"] || "");
    const isApple = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua));
    res.set("Cache-Control", "no-store");
    res.redirect(302, isApple
      ? "https://apps.apple.com/in/app/shirur-express/id6758577647"
      : "https://play.google.com/store/apps/details?id=com.shirurexpress.app");
  });

  registerQrLandingRoutes(app, isAdmin as any);
  registerTechnicianApplicationRoutes(app, isAdmin as any, upload);
  registerGroceryCatalogSync(app, isAdmin as any);
  registerGroceryPhotoReview(app, isAdmin as any);
  registerCustomerCancel(app, { isLoggedIn: isLoggedIn as any, broadcastOrderUpdate, notifyAdmin });

  // --- ANDROID APP UPDATE POPUP ---
  // Set these on Render only AFTER that version is live on the Play Store (0 = popup off).
  // latest: older apps see a dismissible popup; min: older apps get a popup without "Later".
  app.get("/api/app-version", (_req, res) => {
    res.json({
      // Without the env var, ask apps older than 1.5.1 (code 18) to update: that version is on
      // the Play Store and is the first that opens the page a notification points to.
      latestVersionCode: Number(process.env.ANDROID_LATEST_VERSION_CODE) || 18,
      minVersionCode: Number(process.env.ANDROID_MIN_VERSION_CODE) || 0,
    });
  });

  // --- DIGITAL ASSET LINKS (Android App Links) ---
  // ANDROID_SHA256_FINGERPRINTS: comma-separated SHA-256 certs for com.shirurexpress.app
  // (Play Console → App integrity → App signing key certificate).
  app.get("/.well-known/assetlinks.json", (_req: Request, res: Response) => {
    const appFingerprints = (process.env.ANDROID_SHA256_FINGERPRINTS || "")
      .split(",")
      .map((f) => f.trim().toUpperCase())
      .filter(Boolean);
    const assetlinks = [
      ...(appFingerprints.length
        ? [{
            relation: ["delegate_permission/common.handle_all_urls"],
            target: {
              namespace: "android_app",
              package_name: "com.shirurexpress.app",
              sha256_cert_fingerprints: appFingerprints
            }
          }]
        : []),
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.onrender.shirur_express.twa",
          sha256_cert_fingerprints: [
            "5C:FC:35:97:A6:87:42:02:A2:25:20:85:81:C4:A6:56:8B:64:EC:5F:8C:33:FC:BD:F8:94:C0:3A:0B:BD:8C:76"
          ]
        }
      }
    ];
    res.setHeader("Content-Type", "application/json");
    res.json(assetlinks);
  });

  // --- AUTHENTICATION ROUTES (No Change) ---

  console.log("Registering Grocery Routes..."); // DEBUG LOG
  app.post("/api/grocery-orders", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      // --- PLATFORM KILL SWITCH ---
      if (!servicesEnabled) {
        return res.status(503).json({ message: "Services are currently closed. Please try again during business hours." });
      }
      const userId = req.userId!;
      const orderData = insertGroceryOrderSchema.parse(req.body);

      // G-Mart items are priced here, not by the app: customers pay MRP, and the store's
      // own price is kept as storePrice for settling with G-Mart. G-Mart orders have their
      // own delivery fee.
      const productIds = Array.isArray(orderData.items) ? (orderData.items as any[]).map((i) => i?.productId).filter(Boolean) : [];
      const storeRows = productIds.length
        ? await db.select().from(groceryProducts).where(inArray(groceryProducts.id, productIds as string[]))
        : [];
      const byId = new Map(storeRows.map((p) => [p.id, p]));
      const isGmartOrder = storeRows.length > 0;
      if (isGmartOrder) {
        // A cart filled earlier must not become an order while the store is closed.
        if (isGmartUnderMaintenance()) {
          return res.status(503).json({ message: `${GMART_MAINTENANCE_TEXT} Your cart is saved.` });
        }
        if (!isWithinGmartHours()) {
          return res.status(503).json({ message: `G-Mart is closed right now. It is open every day from ${GMART_HOURS_TEXT}. Your cart is saved.` });
        }
        const store = await storage.getServiceProvider(storeRows[0].providerId);
        if (!groceryEnabled || store?.isAvailable === false) {
          return res.status(503).json({ message: "G-Mart is closed right now. Please try again later." });
        }
        orderData.items = (orderData.items as any[]).map((item) => {
          const p = byId.get(item?.productId);
          return p ? { ...item, price: gmartCustomerPrice(p), storePrice: Number(p.price) || 0 } : item;
        });
      }
      const orderDeliveryFee = isGmartOrder ? GMART_DELIVERY_FEE : undefined;

      // SERVER-SIDE: Enforce ₹50 minimum order for grocery
      const GROCERY_MIN_ORDER = 50;
      const orderTotal = parseFloat(orderData.total || '0');
      const orderSubtotal = parseFloat(orderData.subtotal || '0');
      // Also recalculate from items as a failsafe
      const itemsTotal = Array.isArray(orderData.items)
        ? orderData.items.reduce((sum: number, item: any) => sum + (parseFloat(item.price) || 0) * (item.quantity || 1), 0)
        : 0;
      const effectiveTotal = Math.max(orderTotal, orderSubtotal, itemsTotal);

      if (effectiveTotal < GROCERY_MIN_ORDER) {
        return res.status(400).json({ message: `Minimum order amount is ₹${GROCERY_MIN_ORDER}. Your order total is ₹${effectiveTotal.toFixed(2)}.` });
      }

      // For online payment, create with 'payment_pending' status so it doesn't show in admin/provider panels
      const initialStatus = orderData.paymentMethod === 'online' ? 'payment_pending' : 'pending';
      const couponCode = couponCodeFrom(req.body);
      const order = couponCode
        ? (await placeOrderWithCoupon({
            code: couponCode, userId, scope: "grocery", orderType: "grocery", subtotal: itemsSubtotal(orderData.items), deliveryFee: orderDeliveryFee,
            insertOrder: async (tx, pricing, code) => {
              const [created] = await tx.insert(groceryOrders).values({
                items: orderData.items, deliveryAddress: orderData.deliveryAddress, providerId: orderData.providerId,
                paymentMethod: orderData.paymentMethod, deliveryMode: orderData.deliveryMode,
                scheduledDeliveryTime: orderData.scheduledDeliveryTime, userId, status: initialStatus,
                subtotal: pricing.subtotal.toFixed(2), platformFee: (pricing.convenienceFee + pricing.smallOrderFee).toFixed(2),
                deliveryFee: pricing.deliveryFee.toFixed(2), total: pricing.total.toFixed(2),
                ...nothingToPay(pricing.total), couponCode: code, discountAmount: pricing.discount.toFixed(2),
              }).returning();
              return created;
            },
          })).order
        : await storage.createGroceryOrder({
            ...orderData,
            ...(isGmartOrder ? (() => {
              const pricing = priceOrder(itemsSubtotal(orderData.items), null, orderDeliveryFee);
              return {
                subtotal: pricing.subtotal.toFixed(2),
                platformFee: (pricing.convenienceFee + pricing.smallOrderFee).toFixed(2),
                deliveryFee: pricing.deliveryFee.toFixed(2),
                total: pricing.total.toFixed(2),
              };
            })() : {}),
            userId, status: initialStatus,
          } as any);
      
      if (orderData.paymentMethod === 'cod' || order.paymentMethod === 'cod') {
        await sendOrderNotifications(order, 'grocery', order.id);
      }

      res.status(201).json(order);
    } catch (error: any) {
      if (error instanceof CouponError) return res.status(400).json({ code: error.code, message: error.message });
      console.error("Create grocery order error:", error);
      res.status(400).json({ message: error.message || "Error creating grocery order" });
    }
  });

  console.log("Registering Street Food Routes..."); // DEBUG LOG
  app.post("/api/street-food-orders", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      // --- PLATFORM KILL SWITCH ---
      if (!servicesEnabled) {
        return res.status(503).json({ message: "Services are currently closed. Please try again during business hours." });
      }
      const userId = req.userId!;
      if (isFoodPaused()) {
        await recordFoodPauseAttempt(userId, "street_food", req.body);
        return res.status(503).json({ code: "FOOD_PAUSED", message: FOOD_PAUSE_MESSAGE, until: FOOD_PAUSE_UNTIL.toISOString() });
      }
      // Validate body
      const orderData = insertStreetFoodOrderSchema.parse(req.body);

      // Dishes with a daily cut-off (e.g. Idli Wada Mix until 1 PM) cannot be ordered after it.
      await getFoodCollectionItems();
      const expired = ((orderData.items as any[]) || [])
        .map((item) => timeLimitedDishes.get(item.productId))
        .find((dish) => dish && getIstMinutes() >= dish.untilMinute);
      if (expired) {
        const hour = Math.floor(expired.untilMinute / 60);
        const label = `${hour % 12 || 12}:${String(expired.untilMinute % 60).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
        return res.status(400).json({ message: `${expired.name} is available only until ${label}.` });
      }

      // Add-on dishes (single idli, single wada…) need a main dish in the same order.
      const orderedIds = ((orderData.items as any[]) || []).map((item) => item?.productId).filter((id): id is string => typeof id === "string");
      if (orderedIds.length > 0) {
        const ordered = await db.select({ category: streetFoodItems.category }).from(streetFoodItems).where(inArray(streetFoodItems.id, orderedIds));
        if (ordered.length > 0 && ordered.every((row) => isAddOnCategory(row.category))) {
          return res.status(400).json({ message: ADD_ON_ONLY_MESSAGE });
        }
      }

      // Assign a static runner ID for MVP (e.g., "runner-1")
      const orderWithRunner = { ...orderData, runnerId: "runner-1" };

      // For online payment, create with 'payment_pending' status so it doesn't show in admin/provider panels
      const initialStatus = orderData.paymentMethod === 'online' ? 'payment_pending' : 'pending';
      // With a coupon or coins the server prices the order; otherwise it keeps the checkout's total.
      const couponCode = couponCodeFrom(req.body);
      const useCoins = req.body?.useCoins === true;
      const subtotal = itemsSubtotal(orderData.items);
      let itemDiscount = 0;
      let order;
      if (couponCode || useCoins) {
        const placed = await placeFoodOrder({
          userId, orderType: "street_food", subtotal, couponCode, useCoins,
          insertOrder: async (tx, pricing, extras) => {
            const [created] = await tx.insert(streetFoodOrders).values({
              ...(orderWithRunner as any), userId, status: initialStatus,
              ...nothingToPay(pricing.total), totalAmount: pricing.total.toFixed(2), couponCode: extras.couponCode, discountAmount: pricing.discount.toFixed(2),
              coinsRedeemed: extras.coinsRedeemed,
            }).returning();
            return created;
          },
        });
        order = placed.order;
        itemDiscount = placed.pricing.itemDiscount;
      } else {
        order = await storage.createStreetFoodOrder({ ...orderWithRunner, userId, status: initialStatus } as any);
      }
      await recordCoinEarning("street_food", { id: order.id, userId }, { subtotal, itemDiscount });
      console.log("Created Street Food Order:", order); // DEBUG LOG
      apiCache.delete('food_collections'); // counters pick up the new order on the next fetch

      // Ringing system for Street Food Admin and Main Admin
      if (orderData.paymentMethod === 'cod' || order.paymentMethod === 'cod') {
        await sendOrderNotifications(order, 'street_food', order.id);
      }

      res.status(201).json(order);
    } catch (error: any) {
      if (error instanceof CouponError || error instanceof CoinError) return res.status(400).json({ code: error.code, message: error.message });
      // FIXED: Safe error logging to prevent crash
      console.error("Create street food order error:", error instanceof Error ? error.message : String(error));
      res.status(400).json({ message: error.message || "Error creating order" });
    }
  });

  // Email/password signup is replaced by phone OTP signup (/api/auth/phone/*),
  // so every new account has a verified phone number.
  app.post("/api/auth/signup", (_req: Request, res: Response) => {
    res.status(410).json({ message: "Please sign up with your phone number and OTP." });
  });

  // =========================================
  // PHONE + SMS OTP AUTH (Firebase Phone Auth)
  // The client sends the SMS and checks the OTP via Firebase, then posts the
  // resulting ID token here. The server verifies it with firebase-admin, so a
  // phone number is only trusted once Google has confirmed it.
  // =========================================
  const VERIFIED_PHONE_TTL_MS = 10 * 60 * 1000;

  const getRecentlyVerifiedPhone = (req: Request): string | null => {
    const { verifiedPhone, verifiedPhoneAt } = req.session;
    if (!verifiedPhone || !verifiedPhoneAt) return null;
    if (Date.now() - verifiedPhoneAt > VERIFIED_PHONE_TTL_MS) return null;
    return verifiedPhone;
  };

  const establishSession = async (req: Request, res: Response, user: User, status: number, message: string) => {
    const deliveryPartner = await storage.getDeliveryPartnerByUserId(user.id);
    if (user.role === "manager" && deliveryPartner?.isActive === false) {
      return res.status(403).json({ message: "This account is switched off. Please contact the admin." });
    }
    req.session.userId = user.id;
    req.session.userRole = user.role || 'customer';
    delete req.session.verifiedPhone;
    delete req.session.verifiedPhoneAt;
    req.session.save((err) => {
      if (err) {
        console.error("Session save error after phone auth:", err);
        return res.status(500).json({ message: "Verified, but session could not be established." });
      }
      const { password: _, ...userWithoutPassword } = user;
      res.status(status).json({
        status: "logged_in",
        user: { ...userWithoutPassword, isDeliveryPartner: !!deliveryPartner },
        message,
      });
    });
  };

  // Step 1: OTP verified on the client -> log in, or ask for signup details / account choice
  // Signup screen: is this number already registered? Then the app offers Login instead.
  // Limited per IP so it can't be used to check lists of numbers.
  const phoneCheckHits = new Map<string, { count: number; resetAt: number }>();
  app.post("/api/auth/phone/check", async (req: Request, res: Response) => {
    try {
      const ip = req.ip || "unknown";
      const now = Date.now();
      const hit = phoneCheckHits.get(ip);
      if (!hit || hit.resetAt < now) phoneCheckHits.set(ip, { count: 1, resetAt: now + 60 * 60 * 1000 });
      else if (++hit.count > 20) return res.status(429).json({ message: "Too many tries. Please try again later." });
      if (phoneCheckHits.size > 10000) phoneCheckHits.clear();

      const phone = String(req.body?.phone || "").replace(/\D/g, "").slice(-10);
      if (!/^[6-9]\d{9}$/.test(phone)) return res.status(400).json({ message: "Enter a valid 10-digit mobile number." });
      const [found] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone)).limit(1);
      res.json({ registered: !!found });
    } catch (error: any) {
      console.error("Phone check error:", error);
      res.json({ registered: false });
    }
  });

  app.post("/api/auth/phone/verify", async (req: Request, res: Response) => {
    try {
      const { idToken } = req.body;
      if (!idToken || typeof idToken !== 'string') {
        return res.status(400).json({ message: "Missing verification token." });
      }

      const result = await verifyPhoneIdToken(idToken);
      if (!result.success) {
        return res.status(401).json({ message: result.error });
      }
      const phone = result.phone;

      const matchedUsers = await db.query.users.findMany({ where: eq(users.phone, phone) });

      if (matchedUsers.length === 1) {
        if (!matchedUsers[0].isVerified) {
          await storage.updateUser(matchedUsers[0].id, { isVerified: true } as any);
        }
        return establishSession(req, res, matchedUsers[0], 200, "Logged in successfully!");
      }

      req.session.verifiedPhone = phone;
      req.session.verifiedPhoneAt = Date.now();
      req.session.save((err) => {
        if (err) {
          console.error("Session save error after phone verify:", err);
          return res.status(500).json({ message: "Could not continue. Please try again." });
        }
        if (matchedUsers.length === 0) {
          return res.json({ status: "new_user", phone });
        }
        res.json({
          status: "select_account",
          phone,
          accounts: matchedUsers.map((u) => ({ id: u.id, username: u.username, role: u.role || 'customer' })),
        });
      });
    } catch (error: any) {
      console.error("Phone verify error:", error);
      res.status(500).json({ message: "Error verifying phone number." });
    }
  });

  // Step 2a: new number -> create a customer account with just a name (email optional)
  app.post("/api/auth/phone/complete-signup", async (req: Request, res: Response) => {
    try {
      const phone = getRecentlyVerifiedPhone(req);
      if (!phone) {
        return res.status(401).json({ message: "Phone verification expired. Please request a new OTP." });
      }

      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (name.length < 2) {
        return res.status(400).json({ message: "Name must be at least 2 characters." });
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ message: "Invalid email address." });
      }

      const phoneCount = await storage.countUsersByPhone(phone);
      if (phoneCount >= 5) {
        return res.status(400).json({ message: "This phone number already has 5 accounts. Cannot create more." });
      }

      // email is required + unique in the schema; phone-only users get a
      // non-deliverable placeholder (.invalid is a reserved TLD).
      let finalEmail = email || `phone_${phone}_${randomBytes(3).toString('hex')}@shirurexpress.invalid`;
      if (email && await storage.getUserByEmail(email)) {
        return res.status(400).json({ message: "This email is already used by another account. Leave it empty or use a different one." });
      }

      let username = name;
      if (await storage.getUserByUsername(username)) {
        username = `${name}_${randomBytes(2).toString('hex')}`;
      }

      // Phone users never type a password; store an unguessable one so the
      // NOT NULL column is satisfied and password login can't be used.
      const hashedPassword = await bcrypt.hash(randomBytes(32).toString('hex'), 10);

      const user = await storage.createUser({
        username,
        email: finalEmail,
        password: hashedPassword,
        role: "customer",
        phone,
      });
      await storage.updateUser(user.id, { isVerified: true } as any);

      trackLead({
        email: email || undefined,
        phone,
        externalId: user.id,
        clientIpAddress: req.ip,
        clientUserAgent: req.headers['user-agent'],
      }).catch(() => {});

      return establishSession(req, res, { ...user, isVerified: true }, 201, "Account created successfully!");
    } catch (error: any) {
      console.error("Phone signup error:", error);
      res.status(500).json({ message: error.message || "Error creating account." });
    }
  });

  // Step 2b: number has several accounts -> log into the chosen one
  app.post("/api/auth/phone/select-account", async (req: Request, res: Response) => {
    try {
      const phone = getRecentlyVerifiedPhone(req);
      if (!phone) {
        return res.status(401).json({ message: "Phone verification expired. Please request a new OTP." });
      }
      const { userId } = req.body;
      const user = userId ? await storage.getUser(userId) : undefined;
      if (!user || user.phone !== phone) {
        return res.status(403).json({ message: "This account does not belong to the verified phone number." });
      }
      return establishSession(req, res, user, 200, "Logged in successfully!");
    } catch (error: any) {
      console.error("Phone select-account error:", error);
      res.status(500).json({ message: "Error logging in." });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const { username, password } = req.body;
      if (!username || !password) {
        return res.status(400).json({ message: "Username/Phone and password are required." });
      }

      const input = username.trim();
      let matchedUsers: User[] = [];

      // Check if input is a 10-digit phone number
      if (/^\d{10}$/.test(input)) {
        matchedUsers = await db.query.users.findMany({ where: eq(users.phone, input) });
      } else if (input.includes('@')) {
        // Find all accounts with this base email (handles user@gmail.com and user+2@gmail.com)
        const baseEmail = input.toLowerCase().replace(/\+\d+@/, '@');
        matchedUsers = await db.query.users.findMany({
          where: or(
            eq(users.email, baseEmail),
            ilike(users.email, baseEmail.replace('@', '+%@'))
          )
        });
      } else {
        // Fallback: Check if input is a username (for admin/legacy accounts)
        const u = await storage.getUserByUsername(input.toLowerCase());
        if (u) matchedUsers = [u];
      }

      if (matchedUsers.length === 0) {
        await bcrypt.compare("dummyPassword", "$2b$10$abcdefghijklmnopqrstuv");
        return res.status(401).json({ message: "Invalid username or password" });
      }

      let validUser = null;
      for (const u of matchedUsers) {
        const validPassword = await bcrypt.compare(password, u.password);
        if (validPassword) {
          validUser = u;
          break;
        }
      }

      if (!validUser) {
        return res.status(401).json({ message: "Invalid username or password" });
      }

      const user = validUser;
      if (user.role === "manager" && !(await isActiveManager(user))) {
        return res.status(403).json({ message: "This account is switched off. Please contact the admin." });
      }

      // Check for delivery partner profile
      const deliveryPartner = await storage.getDeliveryPartnerByUserId(user.id);

      req.session.userId = user.id;
      req.session.userRole = user.role || 'customer';
      req.session.save((err) => {
        if (err) {
          console.error("Session save error after login:", err);
          return res.status(500).json({ message: "Login successful, but session could not be established." });
        }
        const { password: _, ...userWithoutPassword } = user;
        // Include isDeliveryPartner flag in the response
        res.json({
          user: {
            ...userWithoutPassword,
            isDeliveryPartner: !!deliveryPartner
          },
          message: "Logged in successfully!"
        });
      });
    } catch (error: any) {
      console.error("Login error:", error);
      res.status(500).json({ message: error.message || "Error during login" });
    }
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    req.session.destroy((err) => {
      if (err) {
        console.error("Session destroy error:", err);
        return res.status(500).json({ message: "Logout failed" });
      }
      res.clearCookie("connect.sid");
      res.json({ message: "Logged out successfully" });
    });
  });

  app.get("/api/auth/me", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ user: null, message: "Not authenticated" });
      }
      const user = await storage.getUser(userId);
      if (!user) {
        req.session.destroy(() => {
          res.clearCookie("connect.sid");
          return res.status(404).json({ user: null, message: "Authenticated user not found, session cleared." });
        });
        return;
      }
      const { password: _, ...userWithoutPassword } = user;
      res.json({ user: userWithoutPassword });
    } catch (error: any) {
      console.error("GET /api/auth/me error:", error);
      res.status(500).json({ user: null, message: error.message || "Error fetching user data" });
    }
  });

  app.delete("/api/auth/profile", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;

      // Delete user and all associated data from the DB transactionally
      await storage.deleteUser(userId);

      // Log the user out since they no longer exist
      (req as any).logout((err: any) => {
        if (err) {
          console.error("Logout error during account deletion:", err);
          // Even if passport fails to log out the memory session, the DB data is gone. 
          // So still 200 OK.
        }
        res.json({ message: "Account deleted successfully" });
      });
    } catch (error: any) {
      console.error("DELETE /api/auth/profile error:", error);
      res.status(500).json({ message: "Error deleting account. " + (error.message || "") });
    }
  });

  app.patch("/api/auth/profile", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const { username, email, phone, address } = req.body;

      // Basic validation
      if (!username && !email && !phone && !address) {
        return res.status(400).json({ message: "No updates provided" });
      }

      // Check duplicates if changing username/email
      if (username) {
        const existing = await storage.getUserByUsername(username.toLowerCase());
        if (existing && existing.id !== userId) {
          return res.status(400).json({ message: "Username already taken" });
        }
      }
      if (email) {
        const existing = await storage.getUserByEmail(email);
        if (existing && existing.id !== userId) {
          return res.status(400).json({ message: "Email already taken" });
        }
      }

      const updates: any = {};
      if (username) updates.username = username.toLowerCase();
      if (email) updates.email = email;
      if (phone) updates.phone = phone;
      if (address) updates.address = address;

      const updatedUser = await storage.updateUser(userId, updates);

      const { password: _, ...userWithoutPassword } = updatedUser;
      res.json({ user: userWithoutPassword, message: "Profile updated successfully" });

    } catch (error: any) {
      console.error("Profile update error:", error);
      res.status(500).json({ message: error.message || "Error updating profile" });
    }
  });

  // NAYA: Save FCM Token
  app.post("/api/users/fcm-token", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const { token, liveStatus } = req.body;
      if (!token) return res.status(400).json({ message: "Token is required" });

      await storage.updateUserFcmToken(userId, token);
      // The Android app can show the pinned live order-status notification.
      if (liveStatus === true) markLiveStatusCapable(token);
      res.json({ message: "FCM token updated" });
    } catch (error: any) {
      console.error("FCM Token save error:", error);
      res.status(500).json({ message: "Error saving FCM token" });
    }
  });

  // iOS app was opened on this device: stop re-ringing it (see server/ring-repeat.ts).
  app.post("/api/users/push-ack", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const { token } = req.body;
      if (typeof token !== "string" || !token) return res.status(400).json({ message: "Token is required" });
      const user = await storage.getUser(req.userId!);
      const owned = user?.fcmToken === token || (Array.isArray(user?.fcmTokens) && user!.fcmTokens!.includes(token));
      if (!owned) return res.status(403).json({ message: "Token does not belong to this user" });
      res.json({ stopped: stopRingsForToken(token) });
    } catch (error: any) {
      console.error("Push ack error:", error);
      res.status(500).json({ message: "Error acknowledging push" });
    }
  });

  // --- PROVIDER PROFILE ROUTES (No Change) ---
  app.post("/api/provider/profile", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const providerData = insertServiceProviderSchema.parse(req.body);
      const { categoryId } = req.body;
      const provider = await storage.createServiceProvider({ ...providerData, userId, categoryId });
      
      // Update user role to provider so they can access the dashboard
      await storage.updateUser(userId, { role: "provider" });
      req.session.userRole = "provider";
      req.session.save((err) => {
        if (err) {
          console.error("Session save error updating role to provider:", err);
          return res.status(500).json({ message: "Profile created, but failed to update session." });
        }
        res.status(201).json(provider);
      });
    } catch (error: any) {
      console.error("Create provider profile error:", error);
      res.status(400).json({ message: error.message || "Error creating provider profile" });
    }
  });

  app.get("/api/provider/profile", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const provider = await storage.getProviderByUserId(userId);
      if (!provider) {
        return res.status(404).json({ message: "Provider profile not found" });
      }
      const fullProfile = await storage.getServiceProvider(provider.id);
      if (!fullProfile) {
        return res.status(404).json({ message: "Could not retrieve full provider profile." });
      }
      // Ensure category is included if not already (though storage.ts should handle it)
      // If storage.ts update is preferred, I will do that instead.
      // But let's stick to the user's specific instruction if possible, but here it's a function call.
      // I will update storage.ts as it is the underlying implementation.
      res.json(fullProfile);
    } catch (error: any) {
      console.error("Get provider profile error:", error);
      res.status(500).json({ message: error.message || "Error fetching provider profile" });
    }
  });

  // --- RENTAL PROPERTY ROUTES (NEW) ---
  app.get("/api/provider/rental-properties", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const properties = await storage.getProviderRentalProperties(userId);
      res.json(properties);
    } catch (error: any) {
      console.error("Get provider rental properties error:", error);
      res.status(500).json({ message: error.message || "Error fetching rental properties" });
    }
  });

  app.get("/api/user/rental-properties", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      // Using the same backend method as provider since it just filters by ownerId
      const properties = await storage.getProviderRentalProperties(userId);
      res.json(properties);
    } catch (error: any) {
      console.error("Get user rental properties error:", error);
      res.status(500).json({ message: error.message || "Error fetching rental properties" });
    }
  });

  app.get("/api/rental-properties", async (req: Request, res: Response) => {
    try {
      const { propertyType, listingType, minRent, maxRent, bedrooms, locality } = req.query;

      const filters = {
        propertyType: propertyType as string | undefined,
        listingType: listingType as string | undefined,
        locality: locality as string | undefined,
        minRent: minRent ? parseInt(minRent as string) : undefined,
        maxRent: maxRent ? parseInt(maxRent as string) : undefined,
        bedrooms: bedrooms && bedrooms !== 'all' ? parseInt(bedrooms as string) : undefined,
      };

      const properties = await storage.getRentalProperties(filters);
      res.json(properties);
    } catch (error: any) {
      console.error("Search rental properties error:", error);
      res.status(500).json({ message: error.message || "Error searching rental properties" });
    }
  });

  app.post("/api/rental-properties", async (req: Request, res: Response) => {
    try {
      const sessionUserId = (req.session as any)?.userId;
      let userId = sessionUserId;
      if (!userId) {
        const phone = req.body.contactPhone;
        if (!phone) {
          return res.status(401).json({ message: "Please log in or provide a valid contact phone number." });
        }
        const existingUser = await storage.getUserByPhone(phone);
        userId = existingUser?.id || `owner_${phone.replace(/[^0-9]/g, "")}`;
      }
      const propertyData = insertRentalPropertySchema.parse(req.body);
      const property = await storage.createRentalProperty({ ...propertyData, ownerId: userId });
      res.status(201).json(property);
    } catch (error: any) {
      console.error("Create rental property error:", error);
      res.status(400).json({ message: error.message || "Error creating rental property" });
    }
  });

  app.get("/api/rental-properties/:id", async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const property = await storage.getRentalProperty(id);
      if (!property) {
        return res.status(404).json({ message: "Property not found" });
      }
      res.json(property);
    } catch (error: any) {
      console.error("Get rental property error:", error);
      res.status(500).json({ message: error.message || "Error fetching property" });
    }
  });

  app.delete("/api/rental-properties/:id", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const userId = req.userId!;
      const property = await storage.getRentalProperty(id);
      const user = await storage.getUser(userId);

      if (!property) {
        return res.status(404).json({ message: "Property not found" });
      }
      if (property.ownerId !== userId && user?.role !== 'admin') {
        return res.status(403).json({ message: "Access denied" });
      }

      await storage.deleteRentalProperty(id);
      res.json({ message: "Property deleted successfully" });
    } catch (error: any) {
      console.error("Delete rental property error:", error);
      res.status(500).json({ message: error.message || "Error deleting property" });
    }
  });

  app.patch("/api/rental-properties/:id", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const userId = req.userId!;
      const updates = req.body;
      const property = await storage.getRentalProperty(id);
      const user = await storage.getUser(userId);

      if (!property) {
        return res.status(404).json({ message: "Property not found" });
      }
      if (property.ownerId !== userId && user?.role !== 'admin') {
        return res.status(403).json({ message: "Access denied" });
      }

      const updatedProperty = await storage.updateRentalProperty(id, updates);
      res.json(updatedProperty);
    } catch (error: any) {
      console.error("Update rental property error:", error);
      res.status(500).json({ message: error.message || "Error updating property" });
    }
  });

  app.patch("/api/provider/profile", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      // A shop may change only its own listing details here; rating, verification, display
      // order, category and owner stay with the admin.
      const body = req.body || {};
      const updates: Record<string, any> = {};
      if (Array.isArray(body.specializations)) {
        updates.specializations = body.specializations.filter((s: unknown) => typeof s === "string").map((s: string) => s.trim()).filter(Boolean).slice(0, 30);
      }
      if (body.description !== undefined) {
        if (body.description !== null && typeof body.description !== "string") return res.status(400).json({ message: "Description must be text." });
        const text = (body.description || "").trim();
        if (text.length > 500) return res.status(400).json({ message: "Keep the description under 500 characters." });
        updates.description = text || null;
      }
      if (body.latitude !== undefined || body.longitude !== undefined) {
        const lat = Number(body.latitude);
        const lng = Number(body.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(400).json({ message: "Pick a location on the map." });
        // Shirur and nearby villages: a pin far away is almost always a mistake (e.g. set from home).
        if (lat < 18.4 || lat > 19.3 || lng < 73.9 || lng > 74.9) {
          return res.status(400).json({ message: "That location is outside Shirur. Set the pin exactly on your shop." });
        }
        updates.latitude = lat.toFixed(8);
        updates.longitude = lng.toFixed(8);
      }
      if (Object.keys(updates).length === 0) return res.status(400).json({ message: "Nothing to update." });

      const updatedProfile = await storage.updateServiceProvider(providerId, updates as any);
      if (updates.latitude) apiCache.delete('homepage_popular');
      if (!updatedProfile) {
        return res.status(404).json({ message: "Profile not found." });
      }
      res.json(updatedProfile);
    } catch (error: any) {
      console.error("Update provider profile error:", error);
      res.status(500).json({ message: error.message || "Error updating provider profile" });
    }
  });

  app.patch(
    "/api/provider/profile/image",
    isProvider,
    upload.single("image"),
    async (req: CustomRequest, res: Response) => {
      try {
        const providerId = req.provider!.id;
        const file = req.file;

        if (!file) {
          return res.status(400).json({ message: "Koi image file nahi mili." });
        }
        const imageUrl = await uploadToCloudinary(file.buffer);
        const updatedProfile = await storage.updateServiceProvider(providerId, {
          profileImageUrl: imageUrl,
        });

        res.json({ message: "Profile image updated!", profile: updatedProfile });
      } catch (error: any) {
        console.error("Profile image upload error:", error);
        const errorMessage = error.message || "Error uploading image";
        if (errorMessage.includes("api_key") || errorMessage.includes("cloud_name")) {
          return res.status(500).json({ message: "Server configuration error: Cloudinary keys missing." });
        }
        res.status(500).json({ message: errorMessage });
      }
    }
  );


  app.post("/api/upload", upload.array("images", 15), async (req: Request, res: Response) => {
    try {
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) {
        return res.status(400).json({ message: "No files uploaded" });
      }

      const uploadPromises = files.map(file => uploadToCloudinary(file.buffer));
      const urls = await Promise.all(uploadPromises);

      res.json({ urls });
    } catch (error: any) {
      console.error("Upload error:", error);
      const errorMessage = error.message || "Upload failed";
      if (errorMessage.includes("api_key") || errorMessage.includes("cloud_name")) {
        return res.status(500).json({ message: "Server configuration error: Cloudinary keys missing." });
      }
      res.status(500).json({ message: errorMessage });
    }
  });

  app.post(
    "/api/provider/profile/gallery",
    isProvider,
    upload.array("images", 5),
    async (req: CustomRequest, res: Response) => {
      try {
        const providerId = req.provider!.id;
        const files = req.files as Express.Multer.File[];

        if (!files || files.length === 0) {
          return res.status(400).json({ message: "Koi image files nahi mili." });
        }

        const uploadPromises = files.map(file => uploadToCloudinary(file.buffer));
        const imageUrls = await Promise.all(uploadPromises);

        const currentProfile = await storage.getServiceProvider(providerId);
        const existingGallery = currentProfile?.galleryImages || [];
        const updatedGallery = [...existingGallery, ...imageUrls];

        const updatedProfile = await storage.updateServiceProvider(providerId, {
          galleryImages: updatedGallery,
        });

        res.json({ message: "Gallery images updated!", profile: updatedProfile });
      } catch (error: any) {
        console.error("Gallery image upload error:", error);
        res.status(500).json({ message: error.message || "Error uploading gallery images" });
      }
    }
  );

  // --- DELETE PROVIDER PROFILE IMAGES (Refactored to POST for reliable body handling) ---
  app.post("/api/provider/profile/image/delete", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      console.log(`[ProfileImageDelete] ID: ${providerId}`);
      
      const updatedProfile = await storage.updateServiceProvider(providerId, {
        profileImageUrl: null as any,
      });
      res.json({ message: "Profile banner removed", profile: updatedProfile });
    } catch (error: any) {
      console.error("Delete profile image error:", error);
      res.status(500).json({ message: error.message || "Error removing profile banner" });
    }
  });

  app.post("/api/provider/profile/gallery/delete", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { imageUrl, index } = req.body;
      
      console.log(`[GalleryDelete] ID: ${providerId}, Target: ${imageUrl || "ALL"}, Index: ${index}`);

      const currentProfile = await storage.getServiceProvider(providerId);
      if (!currentProfile) {
        return res.status(404).json({ message: "Provider profile nahi mila." });
      }

      const existingGallery = currentProfile.galleryImages || [];
      let updatedGallery: string[] = [...existingGallery];

      let deleted = false;

      // 1. Try URL-based deletion (Ultra-Robust)
      if (typeof imageUrl === 'string' && imageUrl.trim().length > 0) {
        const targetUrl = imageUrl.trim();
        const initialCount = updatedGallery.length;
        
        updatedGallery = updatedGallery.filter(url => {
          if (!url) return false;
          const trimmedUrl = url.trim();
          
          if (trimmedUrl === targetUrl) return false;
          try {
            if (decodeURIComponent(trimmedUrl) === decodeURIComponent(targetUrl)) return false;
          } catch (e) {}

          const getPublicPart = (u: string) => {
             const parts = u.split('upload/');
             if (parts.length > 1) return parts[1].split('?')[0];
             return u.split('/').pop()?.split('?')[0] || u; 
          };

          const targetPublic = getPublicPart(targetUrl);
          const currentPublic = getPublicPart(trimmedUrl);
          if (targetPublic === currentPublic && targetPublic.length > 5) return false;
          
          if (trimmedUrl.includes(targetUrl) || targetUrl.includes(trimmedUrl)) {
             if (Math.abs(trimmedUrl.length - targetUrl.length) < 50) return false;
          }

          return true;
        });

        if (updatedGallery.length < initialCount) {
          deleted = true;
          console.log(`[GalleryDelete] Image deleted by URL match.`);
        }
      }

      // 2. Fallback: Try Index-based deletion
      if (!deleted && typeof index === 'number' && index >= 0 && index < existingGallery.length) {
        console.log(`[GalleryDelete] URL match failed. Falling back to Index: ${index}`);
        updatedGallery = existingGallery.filter((_: any, i: number) => i !== index);
        deleted = true;
      }

      // 3. Special Case: Clear all
      if (imageUrl === "" || imageUrl === null) {
        updatedGallery = [];
        deleted = true;
      }

      if (!deleted && imageUrl !== "" && imageUrl !== null) {
          return res.status(400).json({ 
            message: "Image gallery mein nahi mili. Ho sakta hai pehle hi delete ho gayi ho.",
            debug: { target: imageUrl?.substring(0, 30), index, galleryCount: existingGallery.length }
          });
      }

      const updatedProfile = await storage.updateServiceProvider(providerId, {
        galleryImages: updatedGallery,
      });

      res.json({ 
        message: (imageUrl === "" || imageUrl === null) ? "Photo gallery cleared!" : "Gallery image removed!", 
        profile: updatedProfile 
      });
    } catch (error: any) {
      console.error("Delete gallery image error:", error);
      res.status(500).json({ message: error.message || "Error removing gallery image" });
    }
  });

  // --- PROVIDER AVAILABILITY TOGGLE (Shop Open/Close) ---
  app.patch("/api/provider/availability", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { isAvailable } = req.body;

      if (typeof isAvailable !== 'boolean') {
        return res.status(400).json({ message: "isAvailable must be a boolean value" });
      }

      const updatedProfile = await storage.updateServiceProvider(providerId, { isAvailable });
      await forgetShopClosure(providerId);

      if (!updatedProfile) {
        return res.status(404).json({ message: "Provider profile not found" });
      }

      console.log(`[AVAILABILITY] Provider ${providerId} set to ${isAvailable ? 'OPEN' : 'CLOSED'}`);

      res.json({
        message: isAvailable ? "Your shop is now OPEN for orders!" : "Your shop is now CLOSED. Customers cannot place orders.",
        isAvailable: updatedProfile.isAvailable
      });
    } catch (error: any) {
      console.error("Toggle availability error:", error);
      res.status(500).json({ message: error.message || "Error updating availability" });
    }
  });

  app.get("/api/provider/my-bookings", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const bookings = await storage.getProviderBookings(providerId);
      // No customer phone numbers (or full account details) for the technician.
      await refreshManagerContact();
      res.json(bookings.map(bookingForTechnician));
    } catch (error: any) {
      console.error("Get provider bookings error:", error);
      res.status(500).json({ message: error.message || "Error fetching provider bookings" });
    }
  });

  app.get("/api/customer/my-bookings", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const bookings: any[] = await storage.getUserBookings(userId);
      // No technician / shop account details (phone, login) for the customer.
      res.json(bookings.map((b) => (b.provider ? { ...b, provider: { ...b.provider, user: undefined, contactPhone: undefined } } : b)));
    } catch (error: any) {
      console.error("Get customer bookings error:", error);
      res.status(500).json({ message: error.message || "Error fetching customer bookings" });
    }
  });

  // --- GLOBAL FUZZY SEARCH (Elastic Search Engine) ---
  app.get("/api/search", async (req: Request, res: Response) => {
    try {
      const { q } = req.query;
      if (!q || typeof q !== 'string') {
        return res.status(400).json({ message: "Search query 'q' is required" });
      }

      console.log(`[Search] Query: "${q}"`);
      const results = await storage.searchGlobal(q);
      console.log(`[Search] Results — ${results.menuItems?.length || 0} menu items, ${results.streetFood?.length || 0} street food, ${results.services?.length || 0} services${results.didYouMean ? `, didYouMean: "${results.didYouMean}"` : ''}`);
      res.json(results);
    } catch (error: any) {
      console.error("Global search error:", error);
      res.status(500).json({ message: error.message || "Search failed" });
    }
  });

  app.get("/api/search/suggestions", async (req: Request, res: Response) => {
    try {
      const { q } = req.query;
      if (!q || typeof q !== 'string') {
        return res.json({ suggestions: [], didYouMean: null });
      }
      const result = await storage.searchSuggestions(q);
      res.json(result);
    } catch (error: any) {
      console.error("Search suggestions error:", error);
      res.status(500).json({ message: "Error fetching suggestions" });
    }
  });

  // --- CUSTOMER NOTIFICATIONS (Aggregated Timeline) ---
  app.get("/api/customer/notifications", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;

      // Fetch all sources in parallel
      const [userBookings, groceryOrdersList, streetFoodOrdersList, restaurantOrdersList] = await Promise.all([
        db.select().from(bookings).where(eq(bookings.userId, userId)).orderBy(desc(bookings.createdAt)).limit(20),
        db.select().from(groceryOrders).where(eq(groceryOrders.userId, userId)).orderBy(desc(groceryOrders.createdAt)).limit(20),
        db.select().from(streetFoodOrders).where(eq(streetFoodOrders.userId, userId)).orderBy(desc(streetFoodOrders.createdAt)).limit(20),
        db.select().from(restaurantOrders).where(eq(restaurantOrders.userId, userId)).orderBy(desc(restaurantOrders.createdAt)).limit(20),
      ]);

      // Map each to a unified notification shape
      const notifications = [
        ...userBookings.map(b => ({
          id: b.id,
          type: 'booking' as const,
          category: b.serviceType,
          title: `${b.serviceType?.charAt(0).toUpperCase()}${b.serviceType?.slice(1)} Booking`,
          status: b.status || 'pending',
          amount: b.estimatedCost,
          address: b.userAddress,
          createdAt: b.createdAt,
        })),
        ...groceryOrdersList.map(o => ({
          id: o.id,
          type: 'grocery_order' as const,
          category: 'grocery',
          title: 'Grocery Order',
          status: o.status || 'pending',
          amount: o.total,
          address: o.deliveryAddress,
          createdAt: o.createdAt,
        })),
        ...streetFoodOrdersList.map(o => ({
          id: o.id,
          type: 'street_food_order' as const,
          category: 'street_food',
          title: 'Street Food Order',
          status: o.status || 'pending',
          amount: o.totalAmount,
          address: o.deliveryAddress,
          createdAt: o.createdAt,
        })),
        ...restaurantOrdersList.map(o => ({
          id: o.id,
          type: 'restaurant_order' as const,
          category: 'restaurant',
          title: 'Restaurant Order',
          status: o.status || 'pending',
          amount: o.totalAmount,
          address: o.deliveryAddress,
          createdAt: o.createdAt,
        })),
      ];

      // Sort by date descending and limit to 50
      notifications.sort((a, b) => {
        const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return dateB - dateA;
      });

      res.json(notifications.slice(0, 50));
    } catch (error: any) {
      console.error("Get customer notifications error:", error);
      res.status(500).json({ message: error.message || "Error fetching notifications" });
    }
  });


  // --- PROVIDER OFFERS ROUTES (Dynamic Offers Carousel) ---

  // Create a new offer
  app.post("/api/provider/offers", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const offerData = insertProviderOfferSchema.parse(req.body);

      const offer = await db.insert(providerOffers).values({
        ...offerData,
        providerId,
        expiryDate: new Date(offerData.expiryDate),
      }).returning();

      res.status(201).json(offer[0]);
    } catch (error: any) {
      console.error("Create offer error:", error);
      res.status(400).json({ message: error.message || "Error creating offer" });
    }
  });

  // Get provider's offers
  app.get("/api/provider/offers", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const offers = await db.query.providerOffers.findMany({
        where: eq(providerOffers.providerId, providerId),
        orderBy: (offers, { desc }) => [desc(offers.createdAt)],
      });
      res.json(offers);
    } catch (error: any) {
      console.error("Get provider offers error:", error);
      res.status(500).json({ message: error.message || "Error fetching offers" });
    }
  });

  // Update an offer
  app.put("/api/provider/offers/:id", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id } = req.params;

      // Check if offer belongs to this provider
      const existingOffer = await db.query.providerOffers.findFirst({
        where: and(eq(providerOffers.id, id), eq(providerOffers.providerId, providerId)),
      });

      if (!existingOffer) {
        return res.status(404).json({ message: "Offer not found or access denied" });
      }

      const updateData = req.body;
      if (updateData.expiryDate) {
        updateData.expiryDate = new Date(updateData.expiryDate);
      }

      const [updatedOffer] = await db.update(providerOffers)
        .set(updateData)
        .where(eq(providerOffers.id, id))
        .returning();

      res.json(updatedOffer);
    } catch (error: any) {
      console.error("Update offer error:", error);
      res.status(500).json({ message: error.message || "Error updating offer" });
    }
  });

  // Delete an offer
  app.delete("/api/provider/offers/:id", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id } = req.params;

      // Check if offer belongs to this provider
      const existingOffer = await db.query.providerOffers.findFirst({
        where: and(eq(providerOffers.id, id), eq(providerOffers.providerId, providerId)),
      });

      if (!existingOffer) {
        return res.status(404).json({ message: "Offer not found or access denied" });
      }

      await db.delete(providerOffers).where(eq(providerOffers.id, id));
      res.json({ message: "Offer deleted successfully" });
    } catch (error: any) {
      console.error("Delete offer error:", error);
      res.status(500).json({ message: error.message || "Error deleting offer" });
    }
  });

  // Get all active offers (for homepage carousel) - PUBLIC (CACHED 2 min)
  app.get("/api/offers/active", async (_req: Request, res: Response) => {
    try {
      const offersData = await getCachedOrFetch('offers_active_mixed', 2 * 60 * 1000, async () => {
        const now = new Date();
        const regularOffers = await db.query.providerOffers.findMany({
          where: and(
            eq(providerOffers.isActive, true),
            gt(providerOffers.expiryDate, now)
          ),
          with: {
            provider: {
              columns: {
                id: true,
                businessName: true,
                profileImageUrl: true,
              }
            }
          },
        });

        const adminOffers = await db.query.adminPromotionalOffers.findMany({
          where: eq(adminPromotionalOffers.isActive, true),
        });

        const mappedAdminOffers = adminOffers.map(ao => ({
          ...ao,
          type: "admin_promo" as const,
          productType: "admin_promo", // For compatibility
          imageUrl: ao.thumbnailImageUrl, // For carousel display compatibility
        }));

        const mappedRegularOffers = regularOffers.map(ro => ({
          ...ro,
          type: "regular" as const,
        }));

        const allOffers = [...mappedAdminOffers, ...mappedRegularOffers];

        // Sort: admin promos first, then by createdAt descending
        allOffers.sort((a, b) => {
          if (a.type === "admin_promo" && b.type !== "admin_promo") return -1;
          if (b.type === "admin_promo" && a.type !== "admin_promo") return 1;
          const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return bTime - aTime;
        });

        return allOffers;
      });
      res.json(offersData);
    } catch (error: any) {
      console.error("Get active offers error:", error);
      res.status(500).json({ message: error.message || "Error fetching active offers" });
    }
  });

  // --- ADMIN PROMOTIONS ROUTES ---
  app.get("/api/admin/promotions", isAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const promos = await db.query.adminPromotionalOffers.findMany({
         orderBy: (offers, { desc }) => [desc(offers.createdAt)],
      });
      res.json(promos);
    } catch(err: any) {
      res.status(500).json({ message: err.message || "Error fetching promos" });
    }
  });

  app.post("/api/admin/promotions", isAdmin, upload.fields([{ name: 'thumbnail', maxCount: 1 }, { name: 'popup', maxCount: 1 }]), async (req: AuthRequest, res: Response) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const thumbnailFile = files['thumbnail']?.[0];
      const popupFile = files['popup']?.[0];
      
      const { title, redirectUrl, isActive } = req.body;

      if (!thumbnailFile || !popupFile) {
        return res.status(400).json({ message: "Thumbnail and Popup image files are required." });
      }

      const [thumbnailImageUrl, popupImageUrl] = await Promise.all([
        uploadToCloudinary(thumbnailFile.buffer),
        uploadToCloudinary(popupFile.buffer)
      ]);

      const offerData = insertAdminPromotionalOfferSchema.parse({
         title,
         redirectUrl,
         thumbnailImageUrl,
         popupImageUrl,
         isActive: isActive === 'true' || isActive === true,
      });

      const offer = await db.insert(adminPromotionalOffers).values(offerData).returning();
      res.status(201).json(offer[0]);
    } catch(error: any) {
      console.error("Create admin promo error:", error);
      res.status(400).json({ message: error.message || "Error creating promo" });
    }
  });

  app.delete("/api/admin/promotions/:id", isAdmin, async (req: AuthRequest, res: Response) => {
     try {
       const { id } = req.params;
       await db.delete(adminPromotionalOffers).where(eq(adminPromotionalOffers.id, id));
       res.json({ message: "Promotional offer deleted successfully" });
     } catch (err: any) {
       res.status(500).json({ message: err.message || "Error deleting promo" });
     }
  });

  // Get single offer with products (for offer details page) - PUBLIC
  app.get("/api/offers/:id", async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const offer = await db.query.providerOffers.findFirst({
        where: eq(providerOffers.id, id),
        with: {
          provider: {
            columns: {
              id: true,
              businessName: true,
              profileImageUrl: true,
              address: true,
            }
          }
        }
      });

      if (!offer) {
        return res.status(404).json({ message: "Offer not found" });
      }

      // Fetch products based on productType and productIds
      let products: any[] = [];
      if (offer.productIds && offer.productIds.length > 0) {
        switch (offer.productType) {
          case 'grocery':
            products = await db.query.groceryProducts.findMany({
              where: inArray(groceryProducts.id, offer.productIds),
            });
            break;
          case 'restaurant':
            const { restaurantMenuItems } = await import('@shared/schema');
            products = await db.query.restaurantMenuItems.findMany({
              where: inArray(restaurantMenuItems.id, offer.productIds),
            });
            break;
          case 'cake':
            products = await db.query.cakeProducts.findMany({
              where: inArray(cakeProducts.id, offer.productIds),
            });
            break;
          case 'street_food':
            const { streetFoodItems } = await import('@shared/schema');
            products = await db.query.streetFoodItems.findMany({
              where: inArray(streetFoodItems.id, offer.productIds),
            });
            break;
          case 'beauty_parlor':
          case 'beauty-parlor':
            products = await db.query.serviceOfferings.findMany({
              where: inArray(serviceOfferings.id, offer.productIds),
            });
            break;
        }
      }

      res.json({ ...offer, products });
    } catch (error: any) {
      console.error("Get offer details error:", error);
      res.status(500).json({ message: error.message || "Error fetching offer details" });
    }
  });

  // --- PROVIDER PRODUCTS SEARCH (Optimized for Offers Modal) ---
  app.get("/api/provider/products/search", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const {
        productType,
        search = "",
        category = "",
        limit = "10",
        offset = "0"
      } = req.query as Record<string, string>;

      if (!productType) {
        return res.status(400).json({ message: "productType is required (grocery, restaurant, cake, street_food)" });
      }

      let products: any[] = [];
      const limitNum = Math.min(parseInt(limit) || 10, 20); // Max 20 items
      const offsetNum = parseInt(offset) || 0;

      switch (productType) {
        case 'grocery': {
          const conditions = [eq(groceryProducts.providerId, providerId)];
          if (search) {
            conditions.push(ilike(groceryProducts.name, `%${search}%`));
          }
          if (category) {
            conditions.push(eq(groceryProducts.category, category));
          }
          products = await db.select()
            .from(groceryProducts)
            .where(and(...conditions))
            .limit(limitNum)
            .offset(offsetNum);
          break;
        }
        case 'restaurant': {
          const conditions = [eq(restaurantMenuItems.providerId, providerId)];
          if (search) {
            conditions.push(ilike(restaurantMenuItems.name, `%${search}%`));
          }
          if (category) {
            conditions.push(eq(restaurantMenuItems.category, category));
          }
          products = await db.select()
            .from(restaurantMenuItems)
            .where(and(...conditions))
            .limit(limitNum)
            .offset(offsetNum);
          break;
        }
        case 'cake': {
          const conditions = [eq(cakeProducts.providerId, providerId)];
          if (search) {
            conditions.push(ilike(cakeProducts.name, `%${search}%`));
          }
          if (category) {
            conditions.push(eq(cakeProducts.category, category));
          }
          products = await db.select()
            .from(cakeProducts)
            .where(and(...conditions))
            .limit(limitNum)
            .offset(offsetNum);
          break;
        }
        case 'street_food': {
          const conditions = [eq(streetFoodItems.providerId, providerId)];
          if (search) {
            conditions.push(ilike(streetFoodItems.name, `%${search}%`));
          }
          if (category) {
            conditions.push(eq(streetFoodItems.category, category));
          }
          products = await db.select()
            .from(streetFoodItems)
            .where(and(...conditions))
            .limit(limitNum)
            .offset(offsetNum);
          break;
        }
        case 'beauty_parlor': {
          const conditions = [eq(serviceOfferings.providerId, providerId)];
          if (search) {
            conditions.push(ilike(serviceOfferings.name, `%${search}%`));
          }
          if (category) {
            // category maps to 'section' in serviceOfferings (Hair, Skin Care, Makeover, etc.)
            conditions.push(eq(serviceOfferings.section, category));
          }
          products = await db.select()
            .from(serviceOfferings)
            .where(and(...conditions))
            .limit(limitNum)
            .offset(offsetNum);
          break;
        }
        default:
          return res.status(400).json({ message: "Invalid productType" });
      }

      res.json(products);
    } catch (error: any) {
      console.error("Product search error:", error);
      res.status(500).json({ message: error.message || "Error searching products" });
    }
  });

  // Get product categories for a provider (for category dropdown)
  app.get("/api/provider/products/categories", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { productType } = req.query as Record<string, string>;

      if (!productType) {
        return res.status(400).json({ message: "productType is required" });
      }

      let categories: string[] = [];

      switch (productType) {
        case 'grocery': {
          const products = await db.select({ category: groceryProducts.category })
            .from(groceryProducts)
            .where(eq(groceryProducts.providerId, providerId));
          categories = Array.from(new Set(products.map(p => p.category).filter(Boolean))).sort() as string[];
          break;
        }
        case 'restaurant': {
          const products = await db.select({ category: restaurantMenuItems.category })
            .from(restaurantMenuItems)
            .where(eq(restaurantMenuItems.providerId, providerId));
          categories = Array.from(new Set(products.map(p => p.category).filter(Boolean))).sort() as string[];
          break;
        }
        case 'cake': {
          const products = await db.select({ category: cakeProducts.category })
            .from(cakeProducts)
            .where(eq(cakeProducts.providerId, providerId));
          categories = Array.from(new Set(products.map(p => p.category).filter(Boolean))).sort() as string[];
          break;
        }
        case 'street_food': {
          const products = await db.select({ category: streetFoodItems.category })
            .from(streetFoodItems)
            .where(eq(streetFoodItems.providerId, providerId));
          categories = Array.from(new Set(products.map(p => p.category).filter(Boolean))).sort() as string[];
          break;
        }
        case 'beauty_parlor': {
          // For beauty parlor, 'section' acts as category (Hair, Skin Care, Makeover, etc.)
          const services = await db.select({ section: serviceOfferings.section })
            .from(serviceOfferings)
            .where(eq(serviceOfferings.providerId, providerId));
          categories = Array.from(new Set(services.map(s => s.section).filter(Boolean))).sort() as string[];
          break;
        }
        default:
          return res.status(400).json({ message: "Invalid productType" });
      }

      res.json(categories);
    } catch (error: any) {
      console.error("Get categories error:", error);
      res.status(500).json({ message: error.message || "Error fetching categories" });
    }
  });

  // --- GENERAL SERVICE ROUTES (No Change) ---
  app.get("/api/service-categories", async (_req: Request, res: Response) => {
    try {
      const categories = await getCachedOrFetch('service_categories', 5 * 60 * 1000, () =>
        storage.getServiceCategories()
      );
      res.json(categories);
    } catch (error: any) {
      console.error("Get service categories error:", error);
      res.status(500).json({ message: error.message || "Error fetching service categories" });
    }
  });

  // NAYA: Service Templates Route
  app.get("/api/service-templates/:categorySlug", async (req: Request, res: Response) => {
    try {
      const { categorySlug } = req.params;
      const templates = await storage.getServiceTemplates(categorySlug);
      res.json(templates);
    } catch (error: any) {
      console.error("Get service templates error:", error);
      res.status(500).json({ message: error.message || "Error fetching service templates" });
    }
  });

  // NAYA: Bulk Update Beauty Services
  app.post("/api/provider/beauty-services/bulk", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      // 1. Safe Provider ID Extraction
      if (!req.provider || !req.provider.id) {
        console.error("Bulk update failed: Provider not found in request");
        return res.status(401).json({ message: "Unauthorized: Provider not found" });
      }
      const providerId = req.provider.id;

      // 2. Request Body Validation
      const { services } = req.body;
      if (!services || !Array.isArray(services)) {
        console.error("Bulk update failed: 'services' is not an array");
        return res.status(400).json({ message: "Invalid request: 'services' must be an array" });
      }

      // 3. Validate each service item safely
      const validatedServices = [];
      for (const s of services) {
        try {
          // Ensure providerId is set correctly in the payload
          const serviceWithProvider = { ...s, providerId };
          validatedServices.push(insertServiceOfferingSchema.parse(serviceWithProvider));
        } catch (validationError: any) {
          console.error("Validation failed for service item:", s, validationError.message);
          // Option: Skip invalid items or fail entire request. Here we fail to be safe.
          return res.status(400).json({ message: `Invalid service data: ${validationError.message}` });
        }
      }

      // 4. Perform Update
      const updatedServices = await storage.bulkUpdateServiceOfferings(providerId, validatedServices);
      res.json(updatedServices);

    } catch (error: any) {
      // 5. Improved Error Handling
      console.error("Bulk update failed:", error.message); // Log only message to avoid crash
      res.status(500).json({ message: "Internal Server Error during bulk update" });
    }
  });

  app.get("/api/service-problems", async (req: Request, res: Response) => {
    try {
      const { category: categorySlug, parentId } = req.query;

      if (!categorySlug) {
        return res.status(400).json({ message: "Category slug is required" });
      }

      const category = await storage.getServiceCategory(categorySlug as string);
      if (!category) {
        return res.status(404).json({ message: "Category not found" });
      }

      const problems = await storage.getServiceProblems(category.id, parentId as string | undefined);
      res.json(problems);
    } catch (error: any) {
      console.error("Get service problems error:", error);
      res.status(500).json({ message: error.message || "Error fetching service problems" });
    }
  });

  // --- STREET FOOD ITEMS API (PUBLIC) ---
  app.get("/api/street-food-items", async (req: Request, res: Response) => {
    try {
      const { providerId, search, category } = req.query;
      console.log("[DEBUG] /api/street-food-items called with providerId:", providerId);

      const conditions = [];
      if (providerId) {
        conditions.push(eq(streetFoodItems.providerId, providerId as string));
      }
      if (search) {
        conditions.push(ilike(streetFoodItems.name, `%${search}%`));
      }
      if (category && category !== 'all') {
        conditions.push(eq(streetFoodItems.category, category as string));
      }

      const items = await db.query.streetFoodItems.findMany({
        where: conditions.length > 0 ? and(...conditions) : undefined,
        with: {
          provider: true
        },
        orderBy: [sql`CAST(${streetFoodItems.price} AS NUMERIC) ASC`]
      });

      console.log("[DEBUG] Street food items found:", items.length);

      res.json(items);
    } catch (error: any) {
      console.error("Get street food items error:", error);
      res.status(500).json({ message: error.message || "Error fetching street food items" });
    }
  });

  // "₹300 for two" on restaurant cards and pages, worked out from each restaurant's own menu:
  // the middle (median) customer price of its main dishes, times two, rounded to the nearest ₹50.
  // Breads, rice, drinks, desserts and add-ons are left out, so they don't pull the figure down.
  // An average cost per person set by the admin wins over the menu figure.
  const COST_SIDE_ITEMS = /\b(roti|naan|chapati|bhakri|kulcha|paratha|phulka|papad|salad|raita|curd|dahi|buttermilk|chaas|water|tea|chai|coffee|juice|shake|lassi|soda|cold ?drink|mojito|mocktail|beverages?|drinks?|ice ?cream|desserts?|sweets?|gulab jamun|extra|add[- ]?ons?|cheese slice|sauce|chutney|plain rice|steam(ed)? rice|jeera rice)\b/i;
  const getMenuCostForTwo = () => getCachedOrFetch('menu_cost_for_two', 10 * 60 * 1000, async () => {
    const rows = await db.select({
      providerId: restaurantMenuItems.providerId,
      name: restaurantMenuItems.name,
      category: restaurantMenuItems.category,
      price: restaurantMenuItems.price,
    }).from(restaurantMenuItems).where(eq(restaurantMenuItems.isAvailable, true));
    const byProvider = new Map<string, { all: number[]; mains: number[] }>();
    for (const row of rows) {
      const price = Number(row.price);
      if (!Number.isFinite(price) || price <= 0) continue;
      if (!byProvider.has(row.providerId)) byProvider.set(row.providerId, { all: [], mains: [] });
      const entry = byProvider.get(row.providerId)!;
      entry.all.push(price);
      if (!COST_SIDE_ITEMS.test(`${row.category || ""} ${row.name}`)) entry.mains.push(price);
    }
    const median = (list: number[]) => {
      const sorted = [...list].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    };
    const result: Record<string, number> = {};
    for (const [providerId, { all, mains }] of Array.from(byProvider.entries())) {
      const prices = mains.length >= 3 ? mains : all;
      result[providerId] = Math.max(100, Math.round((median(prices) * 2) / 50) * 50);
    }
    return result;
  });
  // Provider pages are public: send only the owner's id, name and phone, never the password
  // hash, email, notification tokens or payment ids of their account.
  const publicOwner = (user: any) => (user ? { id: user.id, username: user.username, phone: user.phone } : user);
  const withPublicOwner = <T extends { user?: any }>(provider: T): T => ({ ...provider, user: publicOwner(provider.user) });

  const withCostForTwo = async <T extends { id: string; avgCostPerPerson?: number | null }>(providers: T[]) => {
    const fromMenu = await getMenuCostForTwo().catch(() => ({} as Record<string, number>));
    return providers.map((p) => ({
      ...p,
      costForTwo: p.avgCostPerPerson ? p.avgCostPerPerson * 2 : (fromMenu[p.id] ?? null),
    }));
  };

  // Ekadashi (4 Dec 2026): the fasting list for the Upvas page, until 9 pm IST (see shared/ekadashi.ts).
  const EKADASHI_ITEM_IDS = EKADASHI_ITEMS.map((item) => item.id);
  const EKADASHI_GROUP: Record<string, string> = Object.fromEntries(EKADASHI_ITEMS.map((item) => [item.id, item.group]));
  app.get("/api/ekadashi-specials", async (_req: Request, res: Response) => {
    try {
      const day = currentUpvasDay();
      const endsAt = day?.endsAt ?? EKADASHI_ENDS_AT;
      if (!day) return res.json({ endsAt, items: [] });
      const rows = await db.query.restaurantMenuItems.findMany({
        where: inArray(restaurantMenuItems.id, EKADASHI_ITEM_IDS),
        with: { provider: true },
      });
      const byId = new Map(rows.map((r: any) => [r.id, r]));
      const items = EKADASHI_ITEM_IDS.map((id) => byId.get(id)).filter((r: any) => r && r.isAvailable !== false)
        .map((r: any) => ({
          id: r.id,
          itemType: "restaurant",
          group: EKADASHI_GROUP[r.id] || "food",
          name: r.name,
          price: r.price,
          description: r.description,
          imageUrl: r.imageUrl,
          isVeg: true,
          providerId: r.providerId,
          provider: { id: r.provider.id, businessName: r.provider.businessName, isAvailable: r.provider.isAvailable, rating: r.provider.rating },
        }));
      res.json({ endsAt, day: day.key, items });
    } catch (error: any) {
      console.error("Ekadashi specials error:", error);
      res.json({ endsAt: EKADASHI_ENDS_AT, items: [] });
    }
  });

  app.get("/api/service-providers", async (req: Request, res: Response) => {
    try {
      const { category, lat, lng, radius } = req.query;
      const latitude = lat ? parseFloat(lat as string) : undefined;
      const longitude = lng ? parseFloat(lng as string) : undefined;
      const searchRadius = radius ? parseInt(radius as string) : 10;
      const providers = await storage.getServiceProviders(category as string, latitude, longitude, searchRadius);
      const safe = (providers as any[]).map(withPublicOwner);
      res.json(category === "restaurants" ? await withCostForTwo(safe) : safe);
    } catch (error: any) {
      console.error("Get service providers error:", error);
      res.status(500).json({ message: error.message || "Error fetching service providers" });
    }
  });

  app.get("/api/service-providers/:id", async (req: Request, res: Response) => {
    try {
      const provider = await db.query.serviceProviders.findFirst({
        where: eq(serviceProviders.id, req.params.id),
        with: {
          beautyServices: { 
            with: { template: true },
            orderBy: (beautyServices, { asc }) => [asc(beautyServices.price)]
          },
          user: true,
          category: true,
        }
      });

      if (!provider) {
        return res.status(404).json({ message: "Provider not found" });
      }

      // Handle case where beautyServices might be undefined/null
      const [withCost] = await withCostForTwo([provider as any]);
      const response = {
        ...withPublicOwner(provider as any),
        costForTwo: withCost.costForTwo,
        beautyServices: provider.beautyServices || []
      };

      res.json(response);
    } catch (error: any) {
      console.error("Get service provider by ID error:", error);
      res.status(500).json({ message: error.message || "Error fetching service provider" });
    }
  });


  // --- BOOKING & ORDER ROUTES (UPDATED) ---

  // (Customer) Booking create karna
  // ----- YEH RAHA FIX -----
  app.post("/api/bookings", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      // --- PLATFORM KILL SWITCH ---
      if (!servicesEnabled) {
        return res.status(503).json({ message: "Services are currently closed. Please try again during business hours." });
      }
      const userId = req.userId!;

      // 1. Ek naya schema banao jo string expect kare
      const bodySchema = insertBookingSchema.extend({
        scheduledAt: z.string().datetime(), // String expect karo (ISO format)
        estimatedCost: z.coerce.string().optional(),
      });

      // 2. Body ko naye schema se parse karo
      const parsedBody = bodySchema.parse(req.body);

      // 3. Ab storage ke liye Date object mein convert karo
      const bookingData = {
        ...parsedBody,
        scheduledAt: new Date(parsedBody.scheduledAt),
      };

      const booking = await storage.createBooking({ ...bookingData, userId });

      // --- PUSH NOTIFICATION (RINGING) via Firebase FCM ---
      // For electrician/plumber: booking is unassigned (no providerId), admin will assign later
      // For other services: booking has providerId, notify the provider directly
      if (booking.providerId) {
        try {
          // Fetch provider to get FCM token
          const provider = await storage.getServiceProvider(booking.providerId);
          console.log(`[FCM Ringing] Provider: ${provider?.businessName || 'NOT FOUND'}`);
          console.log(`[FCM Ringing] FCM Token: ${provider?.user?.fcmToken ? 'EXISTS' : 'MISSING'}`);

          if (provider && provider.user) {
            // Collect all FCM tokens for multi-device support
            const allTokens: string[] = [];
            if (provider.user.fcmTokens && Array.isArray(provider.user.fcmTokens)) {
              allTokens.push(...provider.user.fcmTokens);
            } else if (provider.user.fcmToken) {
              allTokens.push(provider.user.fcmToken);
            }

            const uniqueTokens = Array.from(new Set(allTokens));
            console.log(`[FCM Ringing] Sending to ${uniqueTokens.length} device(s)`);

            // Fetch customer details for richer notification
            const bookingCustomer = await storage.getUser(userId);
            // The technician calls Shirur Express, never the customer directly.
            const customerPhone = SHIRUR_EXPRESS_CALL_NUMBER;
            const customerName = customerDisplayName(bookingCustomer?.username);

            for (const deviceToken of uniqueTokens) {
              const fcmResult = await sendPushNotification(deviceToken, {
                type: 'ORDER_REQUEST',
                title: `🔔 New ${booking.serviceType?.charAt(0).toUpperCase()}${booking.serviceType?.slice(1)} Booking!`,
                body: `📍 ${hidePhoneNumbers(booking.userAddress) || 'Check App'} • Call Shirur Express: ${customerPhone}`,
                data: {
                  orderId: booking.id,
                  orderType: 'service',
                  customerName: customerName,
                  customerPhone: customerPhone,
                  amount: booking.estimatedCost || 'Check App',
                  itemsSummary: `${booking.serviceType} service booking`,
                  dropAddress: hidePhoneNumbers(booking.userAddress) || 'Check App',
                  navigateTo: '/provider/dashboard'
                }
              });

              if (fcmResult.success) {
                console.log(`🚀 Ringing sent to device (token: ${deviceToken.substring(0, 15)}...) - MessageId: ${fcmResult.messageId}`);
              } else {
                console.error(`❌ FCM Ringing failed for device:`, fcmResult.error);
              }
            }

            if (uniqueTokens.length === 0) {
              console.warn(`[FCM Ringing] Cannot send - no FCM tokens registered for provider`);
            }
          } else {
            console.warn(`[FCM Ringing] Cannot send - FCM token not registered for provider`);
          }
        } catch (fcmError: any) {
          console.error("[FCM Ringing Error]", fcmError?.message || fcmError);
        }
      } else {
        // Unassigned booking (electrician/plumber) — admin will assign via dashboard
        console.log(`[FCM Ringing] Skipping provider notification - unassigned booking (admin will assign). Service: ${booking.serviceType}`);
      }
      // --- END FIREBASE FCM RINGING ---

      // --- ADMIN NOTIFICATION: Also alert admin (main_branch) ---
      try {
        const providerName = booking.providerId
          ? (await storage.getServiceProvider(booking.providerId))?.businessName || 'Unknown'
          : 'Unassigned';
        const callRequest = isCallRequest(booking.preferredTimeSlots);
        await notifyAdmin({
          title: callRequest ? `📞 Call request: ${booking.serviceType}` : `New ${booking.serviceType} Booking`,
          body: `Provider: ${providerName} • 📞 ${booking.userPhone || 'N/A'} • 📍 ${booking.userAddress || 'N/A'}`,
          data: {
            orderId: booking.id,
            orderType: 'service',
            serviceType: booking.serviceType,
            providerName,
            amount: booking.estimatedCost || 'Check App',
            itemsSummary: `${booking.serviceType} service booking`,
            dropAddress: booking.userAddress || 'N/A',
          }
        });
      } catch (adminErr) {
        console.error('[Admin Notif] Service booking admin alert failed:', adminErr);
      }

      res.status(201).json(booking);
    } catch (error: any) {
      console.error("Create booking error:", error);
      // Zod ka error message ab frontend ko dikhega
      res.status(400).json({ message: error.message || "Error creating booking" });
    }
  });
  // ----- FIX KHATAM -----

  // (Customer) Apni booking cancel karna - allowed before job starts (pending or accepted)
  app.patch("/api/bookings/:id/cancel", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const { id: bookingId } = req.params;

      const booking = await storage.getBooking(bookingId);

      if (!booking) {
        return res.status(404).json({ message: "Booking nahi mili." });
      }
      if (booking.userId !== userId) {
        return res.status(403).json({ message: "Aap yeh booking cancel nahi kar sakte." });
      }
      if (await hasPaidBill(booking)) {
        return res.status(409).json({ message: `You have already paid the bill. Please call us on ${SHIRUR_EXPRESS_CALL_NUMBER} to cancel.` });
      }
      // Allow cancellation for 'pending' and 'accepted' (before job starts)
      if (booking.status !== 'pending' && booking.status !== 'accepted') {
        return res.status(400).json({ message: `Job already started. '${booking.status}' booking ko cancel nahi kar sakte.` });
      }

      const cancelledBooking = await storage.updateBookingStatus(bookingId, "cancelled");

      // --- PUSH NOTIFICATION to Provider ---
      try {
        if (booking.providerId) {
          const provider = await storage.getServiceProvider(booking.providerId);
          if (provider) {
            const providerUser = await storage.getUser(provider.userId);
            if (providerUser?.fcmToken) {
              await sendPushNotification(providerUser.fcmToken, {
                type: 'ORDER_UPDATE',
                title: '❌ Booking Cancelled by Customer',
                body: `A customer has cancelled their booking. Booking ID: ${bookingId.slice(-8)}`,
                data: { bookingId, action: 'BOOKING_CANCELLED' },
              });
              console.log(`[FCM] Booking cancelled notification sent to provider ${booking.providerId}`);
            }
          }
        }
      } catch (notifError) {
        console.error('[FCM] Cancel notification failed (non-critical):', notifError);
      }

      res.json(cancelledBooking);

    } catch (error: any) {
      console.error("Cancel booking error:", error);
      res.status(500).json({ message: error.message || "Error cancelling booking" });
    }
  });

  // (Provider) Provider booking cancel karna - allowed before job starts (pending or accepted)
  app.patch("/api/bookings/:id/provider-cancel", isProvider, technicianRunsJob, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id: bookingId } = req.params;

      const booking = await storage.getBooking(bookingId);

      if (!booking || booking.providerId !== providerId) {
        return res.status(404).json({ message: "Booking nahi mili ya aapke liye nahi hai." });
      }
      // Allow cancellation for 'pending' and 'accepted' (before job starts)
      if (booking.status !== 'pending' && booking.status !== 'accepted') {
        return res.status(400).json({ message: `Job already started. '${booking.status}' booking ko cancel nahi kar sakte.` });
      }

      const cancelledBooking = await storage.updateBookingStatus(bookingId, "cancelled");

      // --- PUSH NOTIFICATION to Customer ---
      try {
        const customerUser = await storage.getUser(booking.userId);
        const providerProfile = await storage.getServiceProvider(providerId);
        const providerName = providerProfile?.businessName || 'The provider';

        if (customerUser?.fcmToken) {
          await sendPushNotification(customerUser.fcmToken, {
            type: 'ORDER_UPDATE',
            title: '❌ Booking Cancelled',
            body: `${providerName} has cancelled your booking. Please try booking with another provider.`,
            data: { bookingId, action: 'BOOKING_CANCELLED_BY_PROVIDER' },
          });
          console.log(`[FCM] Provider cancel notification sent to customer ${booking.userId}`);
        }
      } catch (notifError) {
        console.error('[FCM] Provider cancel notification failed (non-critical):', notifError);
      }

      res.json(bookingForTechnician(cancelledBooking as any));

    } catch (error: any) {
      console.error("Provider cancel booking error:", error);
      res.status(500).json({ message: error.message || "Error cancelling booking" });
    }
  });

  // (Provider) Booking accept karna
  app.patch("/api/bookings/:id/accept", isProvider, technicianRunsJob, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id: bookingId } = req.params;

      const booking = await storage.getBooking(bookingId);
      if (!booking || booking.providerId !== providerId) {
        return res.status(404).json({ message: "Booking nahi mili ya aapke liye nahi hai." });
      }
      if (booking.status !== 'pending') {
        return res.status(400).json({ message: `Yeh booking already '${booking.status}' hai.` });
      }

      const { estimatedCost } = req.body;
      const acceptedBooking = await storage.updateBookingStatus(bookingId, "in_progress", providerId, estimatedCost);

      // --- PUSH NOTIFICATION (Firebase) ---
      try {
        const customerUser = await storage.getUser(booking.userId);
        const providerName = acceptedBooking.provider?.businessName || 'Your provider';
        const scheduledAt = acceptedBooking.scheduledAt;

        if (customerUser?.fcmToken) {
          await sendPushNotification(customerUser.fcmToken, {
            type: 'ORDER_UPDATE',
            title: '✅ Booking Confirmed!',
            body: `${providerName} has confirmed your booking${scheduledAt ? ` for ${new Date(scheduledAt).toLocaleString('en-IN')}` : ''}. Work will begin shortly.`,
            data: { bookingId, action: 'BOOKING_ACCEPTED' },
          });
          console.log(`[FCM] Booking confirmed notification sent to customer ${booking.userId}`);
        } else {
          console.warn(`[FCM] Customer has no FCM token for booking ${bookingId}`);
        }
      } catch (notifError) {
        console.error('[FCM] Booking accepted notification failed (non-critical):', notifError);
      }
      // -----------------------------

      res.json(bookingForTechnician(acceptedBooking as any));
    } catch (error: any) {
      console.error("Accept booking error:", error);
      res.status(500).json({ message: error.message || "Error accepting booking" });
    }
  });

  // (Provider) Booking decline karna
  app.patch("/api/bookings/:id/decline", isProvider, technicianRunsJob, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id: bookingId } = req.params;

      const booking = await storage.getBooking(bookingId);
      if (!booking || booking.providerId !== providerId) {
        return res.status(404).json({ message: "Booking nahi mili ya aapke liye nahi hai." });
      }
      if (booking.status !== 'pending') {
        return res.status(400).json({ message: `Yeh booking already '${booking.status}' hai.` });
      }

      const declinedBooking = await storage.updateBookingStatus(bookingId, "declined");

      // --- PUSH NOTIFICATION (Firebase) ---
      try {
        const customerUser = await storage.getUser(booking.userId);
        const providerName = declinedBooking.provider?.businessName || 'The provider';

        if (customerUser?.fcmToken) {
          await sendPushNotification(customerUser.fcmToken, {
            type: 'ORDER_UPDATE',
            title: '❌ Booking Declined',
            body: `${providerName} has declined your booking request. Please try booking with another provider.`,
            data: { bookingId, action: 'BOOKING_DECLINED' },
          });
          console.log(`[FCM] Booking declined notification sent to customer ${booking.userId}`);
        } else {
          console.warn(`[FCM] Customer has no FCM token for booking ${bookingId}`);
        }
      } catch (notifError) {
        console.error('[FCM] Booking declined notification failed (non-critical):', notifError);
      }
      // -----------------------------

      res.json(bookingForTechnician(declinedBooking as any));
    } catch (error: any) {
      console.error("Decline booking error:", error);
      res.status(500).json({ message: error.message || "Error declining booking" });
    }
  });


  // --- NAYE ELECTRICIAN FLOW KE API ENDPOINTS ---

  // (Provider) Job start karna (status = 'in_progress')
  app.patch("/api/bookings/:id/start-job", isProvider, technicianRunsJob, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id: bookingId } = req.params;
      const booking = await storage.getBooking(bookingId);

      if (!booking || booking.providerId !== providerId) {
        return res.status(404).json({ message: "Booking not found or access denied" });
      }
      if (booking.status !== 'accepted' && booking.status !== 'pending') {
        return res.status(400).json({ message: "Cannot start job for this booking status." });
      }

      const updatedBooking = await storage.updateBookingStatus(bookingId, 'in_progress');
      res.json(bookingForTechnician(updatedBooking as any));
    } catch (error: any) {
      console.error("Start job error:", error);
      res.status(500).json({ message: error.message || "Error starting job" });
    }
  });

  // (Provider) Job done, mark as done (status = 'awaiting_billing' or 'pending_payment')
  app.post("/api/bookings/:id/mark-done", isProvider, technicianRunsJob, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id: bookingId } = req.params;

      const updatedBooking = await storage.markBookingJobDone(bookingId, providerId);

      const message = updatedBooking.status === 'pending_payment'
        ? "Job marked done! Invoice created automatically. Customer can now pay."
        : updatedBooking.status === 'completed' ? "Job done! The bill is already paid."
        : "Job marked done successfully! Ab aap bill bana sakte hain.";

      res.json({ message, booking: bookingForTechnician(updatedBooking as any) });
    } catch (error: any) {
      console.error("Mark done error:", error);
      res.status(400).json({ message: error.message || "Error marking job done" });
    }
  });

  // (Provider) Final bill/invoice create karna (status = 'pending_payment')
  app.post("/api/bookings/:id/create-invoice", isProvider, technicianRunsJob, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const userId = req.provider!.userId; // Provider ka user ID nahi, customer ka ID chahiye
      const { id: bookingId } = req.params;

      const booking = await storage.getBooking(bookingId);
      if (!booking || booking.providerId !== providerId) {
        return res.status(404).json({ message: "Booking not found or access denied" });
      }
      if (booking.status !== 'awaiting_billing') {
        return res.status(400).json({ message: `Cannot create bill for booking with status: ${booking.status}` });
      }

      // Zod se validation
      const billSchema = z.object({
        serviceCharge: z.number().min(0),
        spareParts: z.array(z.object({
          part: z.string().min(1),
          cost: z.number().min(0),
        })).optional(),
      });

      const { serviceCharge, spareParts } = billSchema.parse(req.body);

      const sparePartsTotal = spareParts?.reduce((sum, part) => sum + part.cost, 0) || 0;
      const totalAmount = sparePartsTotal + serviceCharge;

      const invoiceData: InsertInvoice = {
        bookingId: bookingId,
        providerId: providerId,
        userId: booking.userId, // Customer ka user ID
        sparePartsDetails: spareParts || [],
        sparePartsTotal: sparePartsTotal.toString(),
        serviceCharge: serviceCharge.toString(),
        totalAmount: totalAmount.toString(),
      };

      const newInvoice = await storage.createInvoiceForBooking(invoiceData);

      res.status(201).json({ message: "Bill create ho gaya. Customer ab pay kar sakta hai.", invoice: newInvoice });
    } catch (error: any) {
      console.error("Create invoice error:", error);
      res.status(400).json({ message: error.message || "Error creating invoice" });
    }
  });
  // (Customer) Get Invoice by ID
  app.get("/api/invoices/:id", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const { id } = req.params;

      const invoice = await storage.getInvoice(id);

      if (!invoice) {
        return res.status(404).json({ message: "Invoice not found" });
      }

      // Security check: Ensure the invoice belongs to the user (or provider)
      // For now, we check if it matches the logged-in user
      if (invoice.userId !== userId) {
        // Optional: Allow providers to view invoices they created
        const provider = await storage.getProviderByUserId(userId);
        if (!provider || provider.id !== invoice.providerId) {
          return res.status(403).json({ message: "Access denied" });
        }
      }

      const booking = await storage.getBooking(invoice.bookingId);
      res.json({ ...invoice, workDone: booking?.status === "pending_payment" });
    } catch (error: any) {
      console.error("Get invoice error:", error);
      res.status(500).json({ message: error.message || "Error fetching invoice" });
    }
  });

  // (Customer) Invoice ke liye payment order create karna
  app.post("/api/invoices/:id/create-payment-order", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const { id: invoiceId } = req.params;

      const { razorpayOrderId, amount, currency, invoice } = await storage.createPaymentOrderForInvoice(invoiceId, userId);

      res.json({
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        razorpayOrderId,
        amount,
        currency,
        invoice,
      });
    } catch (error: any) {
      console.error("Create invoice payment error:", error);
      res.status(500).json({ message: error.message || "Error creating payment order" });
    }
  });

  // (Customer) Invoice payment verify karna (status = 'completed')
  app.post("/api/invoices/verify-payment", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature, invoice_id } = req.body;

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !invoice_id) {
        return res.status(400).json({ message: "Missing payment details for verification" });
      }

      const isValid = verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature);

      if (isValid) {
        const updatedInvoice = await storage.verifyInvoicePayment(
          invoice_id,
          razorpay_payment_id,
          razorpay_order_id,
          razorpay_signature
        );
        res.json({ status: "success", invoice: updatedInvoice });
      } else {
        res.status(400).json({ status: "failure", message: "Invalid signature" });
      }
    } catch (error: any) {
      console.error("Verify invoice payment error:", error);
      res.status(500).json({ message: error.message || "Error verifying payment" });
    }
  });

  // (Customer) Invoice payment via Cash on Delivery
  app.post("/api/invoices/:id/pay-cod", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const invoiceId = req.params.id;
      const invoice = await storage.getInvoice(invoiceId);
      if (!invoice || invoice.userId !== req.userId) return res.status(404).json({ message: "Invoice not found" });
      // Before the work is done, cash counts only when our team has received it.
      const booking = await storage.getBooking(invoice.bookingId);
      if (booking?.status !== "pending_payment") {
        return res.status(409).json({ message: "Please give the cash to our team when they come. They will mark the bill as paid." });
      }
      // Use dedicated COD method that doesn't require razorpayOrderId
      const updatedInvoice = await storage.payInvoiceByCod(invoiceId);
      res.json({ status: "success", invoice: updatedInvoice });
    } catch (error: any) {
      console.error("COD invoice payment error:", error);
      res.status(500).json({ message: error.message || "Error processing COD payment" });
    }
  });

  // (Customer) Invoice payment via QR scan - mark as awaiting admin confirmation
  app.post("/api/invoices/:id/pay-online", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const invoiceId = req.params.id;
      const invoice = await storage.getInvoice(invoiceId);
      if (!invoice || invoice.userId !== req.userId) return res.status(404).json({ message: "Invoice not found" });
      const updatedInvoice = await storage.markInvoiceAwaitingConfirmation(invoiceId);
      res.json({ status: "success", invoice: updatedInvoice });
    } catch (error: any) {
      console.error("Pay online (QR) error:", error);
      res.status(500).json({ message: error.message || "Error processing online payment" });
    }
  });

  // (Admin) Confirm invoice payment - marks invoice paid and booking completed
  app.post("/api/admin/invoices/:id/confirm-payment", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const invoiceId = req.params.id;
      const updatedInvoice = await storage.adminConfirmInvoicePayment(invoiceId);
      res.json({ status: "success", message: "Payment confirmed successfully!", invoice: updatedInvoice });
    } catch (error: any) {
      console.error("Admin confirm payment error:", error);
      res.status(500).json({ message: error.message || "Error confirming payment" });
    }
  });

  // --- HELPER FUNCTION FOR ORDER NOTIFICATIONS ---
  async function sendOrderNotifications(updatedOrder: any, orderType: string, database_order_id: string, options: { adminOnly?: boolean } = {}) {
    try {
      const orderLabel = orderType === 'restaurant' ? '🍽️ Restaurant'
        : orderType === 'street_food' ? '🌮 Street Food'
          : '🛒 Grocery';

      if (options.adminOnly) {
        // Late-confirmed order: the admin decides what to do with it, the shop is not rung.
      } else if (orderType === 'street_food') {
        const sfAdmin = await storage.getUserByUsername('streetfood_admin');
        if (sfAdmin) {
          console.log(`[FCM] New Order Notification! Sending Ring to streetfood_admin`);
          const allTokens: string[] = [];
          if (sfAdmin.fcmTokens && Array.isArray(sfAdmin.fcmTokens)) {
            allTokens.push(...sfAdmin.fcmTokens);
          } else if (sfAdmin.fcmToken) {
            allTokens.push(sfAdmin.fcmToken);
          }
          const uniqueTokens = Array.from(new Set(allTokens));
          const sfItems = Array.isArray(updatedOrder?.items) ? updatedOrder.items : [];
          const sfItemsSummary = sfItems.slice(0, 3).map((i: any) => `${i.quantity}x ${i.name}`).join(', ') + (sfItems.length > 3 ? ` +${sfItems.length - 3} more` : '');
          const sfAmount = (updatedOrder as any)?.totalAmount?.toString() || (updatedOrder as any)?.total?.toString() || 'Check App';
          const orderUserId = updatedOrder?.userId;
          let sfCustomer;
          let sfPhone = 'N/A';
          if (orderUserId) {
              sfCustomer = await storage.getUser(orderUserId);
              sfPhone = sfCustomer?.phone || 'N/A';
          }

          for (const deviceToken of uniqueTokens) {
            await sendPushNotification(deviceToken, {
              type: 'ORDER_REQUEST',
              title: `${orderLabel} Order — ₹${sfAmount} (COD/Paid)`,
              body: `🛒 ${sfItemsSummary || 'New order'} • 📞 ${sfPhone} • 📍 ${displayDeliveryAddress(updatedOrder?.deliveryAddress) || 'Check App'}${updatedOrder?.deliveryMode === 'scheduled' && updatedOrder?.scheduledDeliveryTime ? ` • 📅 Deliver at ${updatedOrder.scheduledDeliveryTime}` : ' • ⚡ Deliver Now'}`,
              data: {
                orderId: database_order_id,
                orderType: orderType || 'street_food',
                customerName: sfCustomer?.username || 'Customer',
                customerPhone: sfPhone,
                amount: sfAmount,
                itemsSummary: sfItemsSummary || 'Street food order',
                dropAddress: displayDeliveryAddress(updatedOrder?.deliveryAddress) || 'Check App',
                navigateTo: '/provider/dashboard'
              }
            });
          }
        }
      } else {
        const providerId = updatedOrder?.providerId;
        if (providerId) {
          const provider = await storage.getServiceProvider(providerId);
          if (provider && provider.user) {
            console.log(`[FCM] New Order Notification! Sending Ring to ${provider.businessName}`);
            const allTokens: string[] = [];
            if (provider.user.fcmTokens && Array.isArray(provider.user.fcmTokens)) {
              allTokens.push(...provider.user.fcmTokens);
            } else if (provider.user.fcmToken) {
              allTokens.push(provider.user.fcmToken);
            }
            const uniqueTokens = Array.from(new Set(allTokens));
            const orderItems = Array.isArray(updatedOrder?.items) ? updatedOrder.items : [];
            const itemsSummary = orderItems.slice(0, 3).map((i: any) => `${i.quantity}x ${i.name}`).join(', ') + (orderItems.length > 3 ? ` +${orderItems.length - 3} more` : '');
            const orderAmount = (updatedOrder as any)?.totalAmount?.toString() || (updatedOrder as any)?.total?.toString() || 'Check App';
            
            const orderUserId = updatedOrder?.userId;
            let orderCustomer;
            let orderPhone = 'N/A';
            if (orderUserId) {
                orderCustomer = await storage.getUser(orderUserId);
                orderPhone = orderCustomer?.phone || 'N/A';
            }

            for (const deviceToken of uniqueTokens) {
              await sendPushNotification(deviceToken, {
                type: 'ORDER_REQUEST',
                title: `${orderLabel} Order — ₹${orderAmount} (COD/Paid)`,
                body: `🛒 ${itemsSummary || 'New order'} • 📞 ${orderPhone} • 📍 ${displayDeliveryAddress(updatedOrder?.deliveryAddress) || 'Check App'}${updatedOrder?.deliveryMode === 'scheduled' && updatedOrder?.scheduledDeliveryTime ? ` • 📅 Deliver at ${updatedOrder.scheduledDeliveryTime}` : ' • ⚡ Deliver Now'}`,
                data: {
                  orderId: database_order_id,
                  orderType: orderType || 'grocery',
                  customerName: orderCustomer?.username || 'Customer',
                  customerPhone: orderPhone,
                  amount: orderAmount,
                  itemsSummary: itemsSummary || `${orderLabel} order`,
                  dropAddress: displayDeliveryAddress(updatedOrder?.deliveryAddress) || 'Check App',
                  navigateTo: '/provider/dashboard'
                }
              });
            }
          }
        }
      }
    } catch (fcmError) {
      console.error('[FCM Error] Post-payment notification failed (non-critical):', fcmError);
    }
    
    try {
      const adminOrderLabel = orderType === 'restaurant' ? '🍽️ Restaurant'
        : orderType === 'street_food' ? '🌮 Street Food'
          : '🛒 Grocery';
      let adminProviderName = 'N/A';
      if (orderType === 'street_food') {
        adminProviderName = 'Street Food Admin';
      } else if (updatedOrder?.providerId) {
        const prov = await storage.getServiceProvider(updatedOrder.providerId);
        adminProviderName = prov?.businessName || 'Unknown';
      }
      const adminAmount = (updatedOrder as any)?.totalAmount?.toString() || (updatedOrder as any)?.total?.toString() || 'Check App';
      const adminItems = Array.isArray(updatedOrder?.items)
        ? updatedOrder.items.slice(0, 3).map((i: any) => `${i.quantity}x ${i.name}`).join(', ') + (updatedOrder.items.length > 3 ? ` +${updatedOrder.items.length - 3} more` : '')
        : '';
      await notifyAdmin({
        title: `${adminOrderLabel} Order — ₹${adminAmount}`,
        body: `Provider: ${adminProviderName} • 🛒 ${adminItems || 'New order'} • 📍 ${displayDeliveryAddress(updatedOrder?.deliveryAddress) || 'N/A'}${updatedOrder?.deliveryMode === 'scheduled' && updatedOrder?.scheduledDeliveryTime ? ` • 📅 Deliver at ${updatedOrder.scheduledDeliveryTime}` : ' • ⚡ Now'}`,
        data: {
          orderId: database_order_id,
          orderType: orderType || 'grocery',
          providerName: adminProviderName,
          amount: adminAmount,
          itemsSummary: adminItems || `${adminOrderLabel} order`,
          dropAddress: displayDeliveryAddress(updatedOrder?.deliveryAddress) || 'N/A',
        }
      });
    } catch (adminErr) {
      console.error('[Admin Notif] Order admin alert failed:', adminErr);
    }
  }

  // --- PAYMENT CONFIRMATION (shared by the app callback, the Razorpay webhook and the sweep) ---

  // Orders confirmed this long after they were placed only alert the admin: ringing the shop
  // for an order the customer placed hours ago would be confusing.
  const LATE_PAYMENT_ADMIN_ONLY_MS = 2 * 60 * 60 * 1000;

  // Marks an order paid exactly once. Returns the order when this call did the transition and
  // null when it was already settled, so callers racing each other never double-notify.
  async function markCommerceOrderPaid(
    orderType: CommerceOrderType,
    orderId: string,
    rzpOrderId: string,
    rzpPaymentId: string,
    source: string,
  ): Promise<any | null> {
    const table: any = commerceOrderTables[orderType];
    const [order] = await db
      .update(table)
      .set({ status: "paid", razorpayPaymentId: rzpPaymentId })
      .where(and(
        eq(table.id, orderId),
        eq(table.razorpayOrderId, rzpOrderId),
        isNull(table.razorpayPaymentId),
        inArray(table.status, UNSETTLED_PAYMENT_STATUSES),
      ))
      .returning();
    if (!order) return null;

    console.log(`[Payment] ${orderType} order ${orderId} marked paid via ${source} (payment ${rzpPaymentId})`);
    const ageMs = order.createdAt ? Date.now() - new Date(order.createdAt).getTime() : 0;
    void sendOrderNotifications(order, orderType, orderId, { adminOnly: ageMs > LATE_PAYMENT_ADMIN_ONLY_MS });
    return order;
  }

  // Asks Razorpay whether an unsettled order has in fact been paid, and confirms it if so.
  async function reconcileCommerceOrderPayment(
    orderType: CommerceOrderType,
    orderId: string,
    source: string,
  ): Promise<{ paid: boolean; order: any | null }> {
    const order: any = await getCommerceOrder(orderType, orderId);
    if (!order) return { paid: false, order: null };
    if (order.razorpayPaymentId) return { paid: true, order };
    if (!order.razorpayOrderId || !UNSETTLED_PAYMENT_STATUSES.includes(order.status)) {
      return { paid: false, order };
    }

    const payments: any = await razorpayInstance.orders.fetchPayments(order.razorpayOrderId);
    const items: any[] = Array.isArray(payments?.items) ? payments.items : [];
    const successful = items.find((p) => p.status === "captured") || items.find((p) => p.status === "authorized");
    if (!successful) return { paid: false, order };

    const updated = await markCommerceOrderPaid(orderType, orderId, order.razorpayOrderId, successful.id, source);
    return { paid: true, order: updated || await getCommerceOrder(orderType, orderId) };
  }

  // Safety net: periodically re-check every recent online order that never got matched to a
  // payment, so a paid order shows up for the admin even if the customer's app never reported
  // back and no webhook arrived.
  let paymentSweepRunning = false;
  async function sweepUnsettledPayments(windowMs: number) {
    if (paymentSweepRunning) return;
    paymentSweepRunning = true;
    try {
      const since = new Date(Date.now() - windowMs);
      for (const orderType of commerceOrderTypes) {
        const table: any = commerceOrderTables[orderType];
        const rows: { id: string }[] = await db
          .select({ id: table.id })
          .from(table)
          .where(and(
            isNotNull(table.razorpayOrderId),
            isNull(table.razorpayPaymentId),
            inArray(table.status, UNSETTLED_PAYMENT_STATUSES),
            gte(table.createdAt, since),
          ));
        for (const row of rows) {
          try {
            await reconcileCommerceOrderPayment(orderType, row.id, "sweep");
          } catch (err: any) {
            console.error(`[Payment Sweep] Could not check ${orderType} order ${row.id}:`, err?.error?.description || err?.message || err);
          }
        }
      }
    } catch (err) {
      console.error("[Payment Sweep] Failed:", err);
    } finally {
      paymentSweepRunning = false;
    }
  }

  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    // On boot look back a full day (recovers orders that got stuck earlier), then keep
    // watching the last few hours.
    setTimeout(() => { void sweepUnsettledPayments(24 * 60 * 60 * 1000); }, 15 * 1000);
    setInterval(() => { void sweepUnsettledPayments(3 * 60 * 60 * 1000); }, 2 * 60 * 1000);
  }

  // --- RAZORPAY WEBHOOK (server-to-server payment confirmation) ---
  // Configure in Razorpay Dashboard → Settings → Webhooks with events payment.captured,
  // payment.authorized and order.paid, using the secret in RAZORPAY_WEBHOOK_SECRET.
  app.post("/api/webhooks/razorpay", async (req: Request, res: Response) => {
    try {
      const signature = req.get("x-razorpay-signature");
      const rawBody = req.rawBody as Buffer | undefined;
      if (!signature || !rawBody || !verifyWebhookSignature(rawBody, signature)) {
        return res.status(400).json({ message: "Invalid webhook signature" });
      }

      const event = req.body?.event;
      const payment = req.body?.payload?.payment?.entity;
      if (["payment.captured", "payment.authorized", "order.paid"].includes(event) && payment?.id && payment?.order_id) {
        for (const orderType of commerceOrderTypes) {
          const table: any = commerceOrderTables[orderType];
          const [match] = await db
            .select({ id: table.id })
            .from(table)
            .where(eq(table.razorpayOrderId, payment.order_id))
            .limit(1);
          if (match) {
            await markCommerceOrderPaid(orderType, match.id, payment.order_id, payment.id, `webhook ${event}`);
            break;
          }
        }
      }

      res.json({ status: "ok" });
    } catch (error: any) {
      // A non-2xx reply makes Razorpay retry the delivery later.
      console.error("Razorpay webhook error:", error);
      res.status(500).json({ message: "Webhook processing failed" });
    }
  });

  // --- PAYMENT VERIFICATION ROUTE (GENERIC) ---
  app.post("/api/payment/verify-signature", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature, database_order_id, orderType } = req.body;

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !database_order_id || !isCommerceOrderType(orderType)) {
        return res.status(400).json({ message: "Missing payment details" });
      }

      const dbOrder = await getCommerceOrder(orderType, database_order_id);
      if (!dbOrder || dbOrder.userId !== req.userId) {
        return res.status(404).json({ message: "Order not found" });
      }
      if (dbOrder.razorpayOrderId !== razorpay_order_id) {
        return res.status(400).json({ message: "Payment does not match this order." });
      }

      const isValid = verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature);
      if (!isValid) {
        return res.status(400).json({ status: "failure", message: "Invalid signature" });
      }

      let updatedOrder: any = await markCommerceOrderPaid(orderType, database_order_id, razorpay_order_id, razorpay_payment_id, "app callback");
      const newlyPaid = Boolean(updatedOrder);
      if (!updatedOrder) {
        // The webhook or the sweep may have confirmed this payment before the app reported it.
        const current: any = await getCommerceOrder(orderType, database_order_id);
        if (!current?.razorpayPaymentId) {
          return res.status(409).json({ message: "This order is no longer awaiting payment." });
        }
        updatedOrder = current;
      }

      res.json({ status: "success", order: updatedOrder });

      if (newlyPaid) {
        // Track Purchase event server-side for Meta Ads (fire and forget)
        try {
          const orderUser = await storage.getUser(req.session?.userId || '');
          const orderItems = Array.isArray(updatedOrder?.items) ? updatedOrder.items : [];
          const itemIds = orderItems.map((i: any) => String(i.productId || i.menuItemId || i.id || ''));
          const totalAmount = parseFloat((updatedOrder as any)?.totalAmount || (updatedOrder as any)?.total || '0');

          trackPurchase({
            email: orderUser?.email || undefined,
            phone: orderUser?.phone || undefined,
            externalId: orderUser?.id,
            clientIpAddress: req.ip,
            clientUserAgent: req.headers['user-agent'],
          }, database_order_id, totalAmount, itemIds).catch(() => {});
        } catch (fbErr) {
          console.error('[FacebookConversions] Purchase tracking failed:', fbErr);
        }
      }
    } catch (error: any) {
      console.error("Payment verification error:", error);
      if (!res.headersSent) {
        res.status(500).json({ message: error.message || "Error verifying payment" });
      }
    }
  });

  // --- PAYMENT RECONCILE ROUTE: the app asks "did my payment go through?" ---
  app.post("/api/payment/reconcile", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const { orderId, orderType } = req.body;
      if (!orderId || !isCommerceOrderType(orderType)) {
        return res.status(400).json({ message: "orderId and orderType required" });
      }
      const dbOrder = await getCommerceOrder(orderType, orderId);
      if (!dbOrder || dbOrder.userId !== req.userId) {
        return res.status(404).json({ message: "Order not found" });
      }

      const result = await reconcileCommerceOrderPayment(orderType, orderId, "app reconcile");
      res.json({ status: result.paid ? "paid" : "unpaid", order: result.order });
    } catch (error: any) {
      console.error("Payment reconcile error:", error);
      res.status(500).json({ message: error?.error?.description || error.message || "Error checking payment" });
    }
  });

  // --- PAYMENT ORDER CREATION ROUTE (GENERIC) ---
  app.post("/api/payment/create-order", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const { orderId, orderType } = req.body; // database order id
      if (!orderId || !isCommerceOrderType(orderType)) {
        return res.status(400).json({ message: "A valid orderId and orderType are required." });
      }

      let amount = 0;
      let currency = "INR";
      let dbOrder;

      if (orderType === 'street_food') {
        dbOrder = await storage.getStreetFoodOrder(orderId);
      } else if (orderType === 'restaurant') {
        dbOrder = await storage.getRestaurantOrder(orderId);
      } else {
        dbOrder = await storage.getGroceryOrder(orderId);
      }

      if (!dbOrder) {
        return res.status(404).json({ message: "Order not found" });
      }
      if (dbOrder.userId !== req.userId) {
        return res.status(404).json({ message: "Order not found" });
      }
      if (dbOrder.status !== "payment_pending") {
        return res.status(409).json({ message: "This order is no longer awaiting payment." });
      }

      // Amount must be in paise
      if (orderType === 'street_food' || orderType === 'restaurant') {
        amount = Math.round(parseFloat((dbOrder as any).totalAmount) * 100);
      } else {
        amount = Math.round(parseFloat((dbOrder as any).total) * 100);
      }


      const options = {
        amount: amount,
        currency: currency,
        receipt: orderId,
      };

      const order = await razorpayInstance.orders.create(options);

      // Save razorpay order id to db
      if (orderType === 'street_food') {
        await storage.updateStreetFoodOrderRazorpayId(orderId, order.id);
      } else if (orderType === 'restaurant') {
        await storage.updateRestaurantOrderRazorpayId(orderId, order.id);
      } else {
        await storage.updateGroceryOrderRazorpayId(orderId, order.id);
      }

      res.json({
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        razorpayOrderId: order.id,
        amount: amount,
        currency: currency,
      });

    } catch (error: any) {
      console.error("Create payment order error:", error);
      res.status(500).json({ message: error.message || "Error creating payment order" });
    }
  });

  // --- CANCEL PAYMENT_PENDING ORDER (when user dismisses Razorpay popup) ---
  app.post("/api/payment/cancel-order", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const { orderId, orderType } = req.body;
      if (!orderId || !isCommerceOrderType(orderType)) {
        return res.status(400).json({ message: "orderId and orderType required" });
      }

      const dbOrder = await getCommerceOrder(orderType, orderId);
      if (!dbOrder || dbOrder.userId !== req.userId) {
        return res.status(404).json({ message: "Order not found" });
      }

      // The checkout can report "dismissed"/"failed" even though the money was taken (e.g. the
      // customer paid in a UPI app and came back the wrong way). Ask Razorpay before cancelling.
      try {
        const result = await reconcileCommerceOrderPayment(orderType, orderId, "cancel check");
        if (result.paid) {
          return res.json({ status: "paid", order: result.order });
        }
      } catch (checkErr: any) {
        // If Razorpay can't be reached we still cancel; the sweep revives the order if it was paid.
        console.error("[Payment Cancel] Could not check payment before cancelling:", checkErr?.error?.description || checkErr?.message || checkErr);
      }

      // Only cancel orders that are still in payment_pending status
      const table: any = commerceOrderTables[orderType];
      const [cancelled] = await db
        .update(table)
        .set({ status: "cancelled" })
        .where(and(eq(table.id, orderId), eq(table.status, "payment_pending")))
        .returning({ id: table.id });
      if (cancelled) {
        console.log(`[Payment Cancel] ${orderType} order ${orderId} cancelled (payment dismissed)`);
      }

      res.json({ status: "cancelled" });
    } catch (error: any) {
      console.error("Cancel payment order error:", error);
      res.status(500).json({ message: error.message || "Error cancelling order" });
    }
  });

  // --- RESTAURANT ORDERS ROUTES ---

  app.post("/api/restaurant/orders", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      // --- PLATFORM KILL SWITCH ---
      if (!servicesEnabled) {
        return res.status(503).json({ message: "Services are currently closed. Please try again during business hours." });
      }
      const userId = req.userId!;
      if (isFoodPaused()) {
        await recordFoodPauseAttempt(userId, "restaurant", req.body);
        return res.status(503).json({ code: "FOOD_PAUSED", message: FOOD_PAUSE_MESSAGE, until: FOOD_PAUSE_UNTIL.toISOString() });
      }
      const orderData = insertRestaurantOrderSchema.parse(req.body);
      const offDish = (Array.isArray(orderData.items) ? orderData.items : [])
        .find((item: any) => isComboDishOffNow(orderData.providerId, String(item?.name || "")));
      if (offDish) {
        return res.status(400).json({ message: `${(offDish as any).name} can only be ordered on its offer days. Please remove it from your cart.` });
      }

      // Assign a static rider ID for MVP (e.g., "rider-1") if needed, or leave null
      // For now, let's leave riderId as null until a rider accepts it (if that's the flow)
      // Or if we want to auto-assign, we can do it here.
      // Let's keep it simple: created with status 'pending', no rider yet.

      // For online payment, create with 'payment_pending' status so it doesn't show in admin/provider panels
      const initialStatus = orderData.paymentMethod === 'online' ? 'payment_pending' : 'pending';
      // With a coupon or coins the server prices the order; otherwise it keeps the checkout's total.
      const couponCode = couponCodeFrom(req.body);
      const useCoins = req.body?.useCoins === true;
      const subtotal = itemsSubtotal(orderData.items);
      // Only some shops (Sangram Palace) charge GST; for them the server prices the order itself.
      const gstShop = await db.query.serviceProviders.findFirst({
        where: eq(serviceProviders.id, orderData.providerId), columns: { gstPercent: true },
      });
      const gstPercent = gstPercentOf(gstShop);
      let itemDiscount = 0;
      let order;
      if (couponCode || useCoins || gstPercent > 0) {
        const placed = await placeFoodOrder({
          userId, orderType: "restaurant", subtotal, couponCode, useCoins, gstPercent,
          insertOrder: async (tx, pricing, extras) => {
            const [created] = await tx.insert(restaurantOrders).values({
              ...(orderData as any), userId, status: initialStatus,
              ...nothingToPay(pricing.total), totalAmount: pricing.total.toFixed(2), couponCode: extras.couponCode, discountAmount: pricing.discount.toFixed(2),
              coinsRedeemed: extras.coinsRedeemed, gstAmount: pricing.gst.toFixed(2),
            }).returning();
            return created;
          },
        });
        order = placed.order;
        itemDiscount = placed.pricing.itemDiscount;
      } else {
        order = await storage.createRestaurantOrder({ ...orderData, userId, status: initialStatus } as any);
      }
      await recordCoinEarning("restaurant", { id: order.id, userId }, { subtotal, itemDiscount });
      console.log("Created Restaurant Order:", order);
      apiCache.delete('food_collections'); // counters pick up the new order on the next fetch

      if (orderData.paymentMethod === 'cod' || order.paymentMethod === 'cod') {
        await sendOrderNotifications(order, 'restaurant', order.id);
      }

      res.status(201).json(order);
    } catch (error: any) {
      if (error instanceof CouponError || error instanceof CoinError) return res.status(400).json({ code: error.code, message: error.message });
      console.error("Create restaurant order error:", error);
      res.status(400).json({ message: error.message || "Error creating restaurant order" });
    }
  });

  // Get Live Orders for Restaurant
  app.get("/api/restaurant/orders/live", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const orders = await storage.getRestaurantOrders(providerId);
      res.json(orders);
    } catch (error: any) {
      console.error("Get restaurant orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching orders" });
    }
  });

  // Update Order Status
  app.patch("/api/restaurant/orders/:id/status", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id } = req.params;
      const { status } = req.body;

      // Verify order belongs to provider
      const order = await storage.getRestaurantOrder(id);
      if (!order || order.providerId !== providerId) {
        return res.status(404).json({ message: "Order not found or access denied" });
      }

      const updatedOrder = await storage.updateRestaurantOrderStatus(id, status);
      res.json(updatedOrder);
    } catch (error: any) {
      console.error("Update order status error:", error);
      res.status(500).json({ message: error.message || "Error updating order status" });
    }
  });

  // --- STREET FOOD ORDERS ROUTES (PROVIDER DASHBOARD) ---

  // Get Live Orders for Street Food (Only accessible by streetfood_admin, but going through provider auth route technically checks for 'admin' or 'provider'?)
  // Let's create an endpoint that doesn't strictly check for req.provider if it's streetfood_admin
  app.get("/api/provider/street-food-orders", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const user = await storage.getUser(req.userId!);
      if (user?.username !== "streetfood_admin") {
        return res.status(403).json({ message: "Access denied" });
      }
      // Assuming storage has a method getAllStreetFoodOrders
      const orders = await storage.getAllStreetFoodOrders();
      res.json(orders);
    } catch (error: any) {
      console.error("Get street food orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching orders" });
    }
  });

  // Update Street Food Order Status
  app.patch("/api/provider/street-food-orders/:id/status", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const user = await storage.getUser(req.userId!);
      if (user?.username !== "streetfood_admin") {
        return res.status(403).json({ message: "Access denied" });
      }
      const { id } = req.params;
      const { status } = req.body;

      const order = await storage.getStreetFoodOrder(id);
      if (!order) {
        return res.status(404).json({ message: "Order not found" });
      }

      const updatedOrder = await storage.updateStreetFoodOrderStatus(id, status);
      broadcastOrderUpdate({ orderId: id, status, orderType: 'street_food', userId: (updatedOrder as any)?.userId });

      // Riders are rung only when the admin assigns them an order (see assign-rider).

      res.json(updatedOrder);
    } catch (error: any) {
      console.error("Update order status error:", error);
      res.status(500).json({ message: error.message || "Error updating order status" });
    }
  });

  // Get Menu Items
  app.get("/api/provider/menu-items/:categorySlug", async (req: Request, res: Response) => {
    try {
      const { categorySlug } = req.params;
      if (!req.session.userId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const provider = await storage.getProviderByUserId(req.session.userId);
      if (!provider) {
        return res.status(404).json({ message: "Provider profile not found" });
      }

      // For grocery, support category + search filtering via query params
      const { category, search, limit } = req.query;
      const options = (categorySlug === 'grocery' && (category || search))
        ? {
          category: category as string | undefined,
          search: search as string | undefined,
          limit: limit ? parseInt(limit as string) : 5000
        }
        : undefined;

      const items = await storage.getProviderMenuItems(provider.id, categorySlug, options);
      res.json(items);
    } catch (error: any) {
      console.error("Get menu items error:", error);
      res.status(500).json({ message: error.message || "Error fetching menu items" });
    }
  });

  // Lightweight: Get just grocery category names + counts for provider dashboard
  app.get("/api/provider/grocery-categories", async (req: Request, res: Response) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const provider = await storage.getProviderByUserId(req.session.userId);
      if (!provider) {
        return res.status(404).json({ message: "Provider profile not found" });
      }
      const categories = await storage.getProviderGroceryCategories(provider.id);
      res.json(categories);
    } catch (error: any) {
      console.error("Get grocery categories error:", error);
      res.status(500).json({ message: error.message || "Error fetching categories" });
    }
  });

  // Create Menu Item
  app.post("/api/provider/menu-items/:categorySlug", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { categorySlug } = req.params;
      const itemData = req.body;

      const newItem = await storage.createMenuItem(itemData, providerId, categorySlug);
      res.status(201).json(newItem);
    } catch (error: any) {
      console.error("Create menu item error:", error);
      res.status(400).json({ message: error.message || "Error creating menu item" });
    }
  });

  // Update Menu Item
  app.patch("/api/provider/menu-items/:categorySlug/:itemId", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { categorySlug, itemId } = req.params;
      const updates = req.body;
      console.log(`[DEBUG] PATCH Menu Item: ${itemId} | Category: ${categorySlug} | Updates:`, JSON.stringify(updates, null, 2));

      const updatedItem = await storage.updateMenuItem(itemId, providerId, categorySlug, updates);
      if (!updatedItem) {
        return res.status(404).json({ message: "Item not found or access denied" });
      }
      res.json(updatedItem);
    } catch (error: any) {
      console.error("Update menu item error:", error);
      res.status(500).json({ message: error.message || "Error updating menu item" });
    }
  });

  // Delete Menu Item
  app.delete("/api/provider/menu-items/:categorySlug/:itemId", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { categorySlug, itemId } = req.params;

      const deleted = await storage.deleteMenuItem(itemId, providerId, categorySlug);
      if (!deleted) {
        return res.status(404).json({ message: "Item not found or access denied" });
      }
      res.json({ message: "Item deleted successfully" });
    } catch (error: any) {
      console.error("Delete menu item error:", error);
      res.status(500).json({ message: error.message || "Error deleting menu item" });
    }
  });

  // Bulk Price Adjustment for Provider / Restaurant Owner
  app.post("/api/provider/menu-items/:categorySlug/bulk-price-adjust", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { categorySlug } = req.params;
      const { mode, value, roundToNearest, categoryFilter } = req.body;

      if (!mode || typeof value !== 'number' || isNaN(value)) {
        return res.status(400).json({ message: "Invalid adjustment parameters: mode and numeric value are required" });
      }

      const result = await storage.bulkAdjustMenuItemPrices(providerId, categorySlug, {
        mode,
        value,
        roundToNearest: roundToNearest ? parseInt(roundToNearest, 10) : 1,
        categoryFilter: categoryFilter || 'all'
      });

      res.json({
        message: `Successfully updated prices for ${result.updatedCount} items`,
        updatedCount: result.updatedCount
      });
    } catch (error: any) {
      console.error("Bulk price adjustment error:", error);
      res.status(500).json({ message: error.message || "Failed to bulk adjust prices" });
    }
  });

  // --- ADMIN RESTAURANT PRICING & QUICK UPDATE ROUTES ---
  app.get("/api/admin/restaurants-pricing", isAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const foodCategories = await db.query.serviceCategories.findMany({
        where: or(
          eq(serviceCategories.slug, "restaurants"),
          eq(serviceCategories.slug, "street-food")
        )
      });
      const catIds = foodCategories.map(c => c.id);

      const providers = await db.query.serviceProviders.findMany({
        where: inArray(serviceProviders.categoryId, catIds),
        with: {
          category: true,
          restaurantMenuItems: true,
          streetFoodItems: true
        },
        orderBy: [asc(serviceProviders.businessName)]
      });

      const formatted = providers.map(p => {
        const isStreetFood = p.category?.slug === 'street-food';
        const items = isStreetFood ? p.streetFoodItems : p.restaurantMenuItems;
        return {
          id: p.id,
          businessName: p.businessName,
          categorySlug: p.category?.slug,
          categoryName: p.category?.name,
          profileImageUrl: p.profileImageUrl,
          itemCount: items?.length || 0,
          items: items || []
        };
      });

      res.json(formatted);
    } catch (error: any) {
      console.error("Get restaurants pricing error:", error);
      res.status(500).json({ message: error.message || "Failed to fetch restaurants pricing data" });
    }
  });

  app.patch("/api/admin/restaurants/:providerId/menu/:itemId/price", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { providerId, itemId } = req.params;
      const { price, categorySlug } = req.body;

      if (price === undefined || price === null || price === '') {
        return res.status(400).json({ message: "Price is required" });
      }

      let targetCategorySlug = categorySlug;
      if (!targetCategorySlug) {
        const provider = await storage.getServiceProvider(providerId);
        targetCategorySlug = provider?.category?.slug || "restaurants";
      }

      const updated = await storage.adminUpdateMenuItemPrice(itemId, targetCategorySlug, price.toString());
      if (!updated) {
        return res.status(404).json({ message: "Menu item not found" });
      }

      res.json({ message: "Price updated successfully", item: updated });
    } catch (error: any) {
      console.error("Admin update price error:", error);
      res.status(500).json({ message: error.message || "Failed to update price" });
    }
  });

  app.post("/api/admin/restaurants/:providerId/bulk-price-adjust", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { providerId } = req.params;
      const { mode, value, roundToNearest, categoryFilter } = req.body;

      if (!mode || typeof value !== 'number' || isNaN(value)) {
        return res.status(400).json({ message: "mode and numeric value required" });
      }

      const provider = await storage.getServiceProvider(providerId);
      const categorySlug = provider?.category?.slug || "restaurants";

      const result = await storage.bulkAdjustMenuItemPrices(providerId, categorySlug, {
        mode,
        value,
        roundToNearest: roundToNearest ? parseInt(roundToNearest, 10) : 1,
        categoryFilter: categoryFilter || 'all'
      });

      res.json({
        message: `Successfully updated ${result.updatedCount} items for ${provider?.businessName || 'restaurant'}`,
        updatedCount: result.updatedCount
      });
    } catch (error: any) {
      console.error("Admin restaurant bulk price adjust error:", error);
      res.status(500).json({ message: error.message || "Failed to adjust prices" });
    }
  });

  app.post("/api/admin/restaurants/all/bulk-price-adjust", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { mode, value, roundToNearest } = req.body;

      if (!mode || typeof value !== 'number' || isNaN(value)) {
        return res.status(400).json({ message: "mode and numeric value required" });
      }

      const foodCategories = await db.query.serviceCategories.findMany({
        where: or(
          eq(serviceCategories.slug, "restaurants"),
          eq(serviceCategories.slug, "street-food")
        )
      });
      const catIds = foodCategories.map(c => c.id);
      const providers = await db.query.serviceProviders.findMany({
        where: inArray(serviceProviders.categoryId, catIds),
        with: { category: true }
      });

      let totalUpdated = 0;
      for (const p of providers) {
        const catSlug = p.category?.slug || "restaurants";
        const res = await storage.bulkAdjustMenuItemPrices(p.id, catSlug, {
          mode,
          value,
          roundToNearest: roundToNearest ? parseInt(roundToNearest, 10) : 1,
          categoryFilter: 'all'
        });
        totalUpdated += res.updatedCount;
      }

      res.json({
        message: `Successfully updated ${totalUpdated} items across ${providers.length} restaurants!`,
        totalUpdated
      });
    } catch (error: any) {
      console.error("Admin all restaurants bulk price adjust error:", error);
      res.status(500).json({ message: error.message || "Failed to adjust prices across all restaurants" });
    }
  });

  // --- ADMIN BULK TOGGLE ROUTE ---
  app.post("/api/admin/toggle-category-status", isAdmin, async (req: Request, res: Response) => {
    try {
      const { categorySlug, isAvailable } = req.body;
      if (!categorySlug) return res.status(400).json({ message: "categorySlug required" });
      
      const category = await db.query.serviceCategories.findFirst({
        where: eq(serviceCategories.slug, categorySlug)
      });
      if (!category) return res.status(404).json({ message: "Category not found" });

      await db.update(serviceProviders)
        .set({ isAvailable: Boolean(isAvailable) })
        .where(eq(serviceProviders.categoryId, category.id));

      res.json({ message: "Successfully toggled category providers", isAvailable });
    } catch (error: any) {
      console.error("Bulk toggle error:", error);
      res.status(500).json({ message: error.message || "Error toggling category" });
    }
  });

  // --- RESTAURANT SPECIFIC MENU ROUTE ---
  app.get("/api/restaurant-menu-items", async (req: Request, res: Response) => {
    try {
      const { providerId } = req.query;
      const items = await storage.getRestaurantMenuItems(providerId as string);
      // Dated combo offers (e.g. Christmas combos) only show on their days.
      res.json(items.filter((item: any) => !isComboDishOffNow(item.providerId, item.name || "")));
    } catch (error: any) {
      console.error("Get restaurant menu items error:", error);
      res.status(500).json({ message: error.message || "Error fetching menu items" });
    }
  });

  // --- POPULAR CAKES ROUTE (NEW) ---
  app.get("/api/cake-shop/popular", async (req: Request, res: Response) => {
    try {
      const popularCakes = await db.query.cakeProducts.findMany({
        where: eq(cakeProducts.isPopular, true),
        with: {
          provider: true, // Fetch provider details (businessName, id)
        },
        limit: 10, // Limit results
      });

      res.json(popularCakes);
    } catch (error: any) {
      console.error("Get popular cakes error:", error);
      res.status(500).json({ message: error.message || "Error fetching popular cakes" });
    }
  });

  // --- ALL CAKES FOR CAKE SHOP MAIN PAGE ---
  app.get("/api/cakes", async (req: Request, res: Response) => {
    try {
      const providerId = req.query.providerId ? (req.query.providerId as string) : undefined;
      
      // Fetch all active cakes for the main cake shop display
      let query = db.select({ cake: cakeProducts })
        .from(cakeProducts)
        .innerJoin(serviceProviders, eq(cakeProducts.providerId, serviceProviders.id))
        .where(
          and(
            eq(cakeProducts.isAvailable, true),
            eq(serviceProviders.isAvailable, true),
            providerId ? eq(cakeProducts.providerId, providerId) : undefined
          )
        )
        .orderBy(asc(cakeProducts.price), desc(cakeProducts.isPopular), desc(cakeProducts.id));
        
      const records = await query;
      res.json(records.map(r => r.cake));
    } catch (error: any) {
      console.error("Get all cakes error:", error);
      res.status(500).json({ message: error.message || "Error fetching cakes" });
    }
  });

  // --- BAKERIES / CAKE SHOPS ROUTE ---
  app.get("/api/bakeries", async (req: Request, res: Response) => {
    try {
      // Find provider IDs from cakeProducts
      const cakes = await db.select({ providerId: cakeProducts.providerId }).from(cakeProducts);
      const cakeProviderIds = Array.from(new Set(cakes.map(c => c.providerId)));

      // Also find cake-shop category providers (even without products)
      const cakeCategory = await db.query.serviceCategories.findFirst({
        where: eq(serviceCategories.slug, "cake-shop"),
      });

      let categoryProviderIds: string[] = [];
      if (cakeCategory) {
        const catProviders = await db.select({ id: serviceProviders.id })
          .from(serviceProviders)
          .where(eq(serviceProviders.categoryId, cakeCategory.id));
        categoryProviderIds = catProviders.map(p => p.id);
      }

      // Merge both sets
      const allProviderIds = Array.from(new Set([...cakeProviderIds, ...categoryProviderIds]));

      if (allProviderIds.length === 0) {
        return res.json([]);
      }

      // Fetch those providers (available ones)
      const bakeries = await db.select()
        .from(serviceProviders)
        .where(and(
          inArray(serviceProviders.id, allProviderIds),
          eq(serviceProviders.isAvailable, true)
        ));

      res.json(bakeries);
    } catch (error: any) {
      console.error("Get bakeries error:", error);
      res.status(500).json({ message: error.message || "Error fetching bakeries" });
    }
  });

  // --- GROCERY PRODUCTS ROUTE (OPTIMIZED) ---
  app.get("/api/grocery-products", async (req: Request, res: Response) => {
    try {
      const { providerId, search, category, categories, tile, sub, limit = "50", offset = "0" } = req.query;
      if (!providerId) {
        return res.status(400).json({ message: "Provider ID is required" });
      }
      const start = parseInt(offset as string) || 0;
      const pageSize = parseInt(limit as string) || 50;

      // Shop layout: products of one tile / sub-category, or search (optionally within a tile).
      if (typeof tile === "string" && tile && !(typeof search === "string" && search.trim())) {
        const found = await browseGroceryTile(providerId as string, tile, typeof sub === "string" && sub ? sub : undefined);
        return res.json(found.slice(start, start + pageSize).map(withCustomerPrice));
      }
      if (typeof search === "string" && search.trim() && !category && !categories) {
        const found = await searchGroceryShelf(providerId as string, search, typeof tile === "string" && tile ? tile : undefined);
        return res.json(found.slice(start, start + pageSize).map(withCustomerPrice));
      }

      // Smart search: typo-tolerant, understands Marathi/Hindi words and store short forms,
      // ranked best match first.
      if (typeof search === "string" && search.trim()) {
        const catList = categories ? (categories as string).split(',') : (category ? [category as string] : undefined);
        const found = await searchGroceryProducts(providerId as string, search, catList);
        return res.json(found.slice(start, start + pageSize).map(withCustomerPrice));
      }

      // Customers only see what the store has in stock.
      const conditions = [eq(groceryProducts.providerId, providerId as string), eq(groceryProducts.inStock, true)];

      // Handle multiple categories (comma-separated or array)
      if (categories) {
        const catList = (categories as string).split(',');
        conditions.push(inArray(groceryProducts.category, catList));
      } else if (category && category !== "") {
        // Fallback for single category legacy/simple use
        conditions.push(eq(groceryProducts.category, category as string));
      }

      // Execute optimized query — in-stock items first, then alphabetical
      const products = await db.select()
        .from(groceryProducts)
        .where(and(...conditions))
        .orderBy(desc(groceryProducts.inStock), asc(groceryProducts.name))
        .limit(parseInt(limit as string)) // pagination helps performance
        .offset(parseInt(offset as string));

      res.json(products.map(withCustomerPrice));
    } catch (error: any) {
      console.error("Get grocery products error:", error);
      res.status(500).json({ message: error.message || "Error fetching grocery products" });
    }
  });

  // "G-Mart Best Sellers" on the home page: the hand-picked products that are in stock right now.
  // Empty while groceries or the store are closed, which hides the row.
  app.get("/api/grocery-best-sellers", async (_req: Request, res: Response) => {
    try {
      if (!isGroceryOpen()) return res.json([]);
      const products = await getCachedOrFetch('grocery_best_sellers', 60 * 1000, async () => {
        const rows = await db.select({ product: groceryProducts })
          .from(groceryProducts)
          .innerJoin(serviceProviders, eq(serviceProviders.id, groceryProducts.providerId))
          .where(and(
            inArray(groceryProducts.id, GMART_BEST_SELLERS.map((p) => p.id)),
            eq(groceryProducts.inStock, true),
            eq(serviceProviders.isAvailable, true),
          ));
        return rows.filter((r) => r.product.imageUrl).map((r) => withCustomerPrice(r.product))
          .map(({ id, name, price, imageUrl, providerId }) => ({ id, name, price, imageUrl, providerId }));
      });
      res.json(products);
    } catch (error: any) {
      console.error("Get grocery best sellers error:", error);
      res.status(500).json({ message: "Error fetching best sellers" });
    }
  });

  // In-stock product counts per shop tile and sub-category ("tile" and "tile/sub" keys).
  app.get("/api/grocery-shelf-counts", async (req: Request, res: Response) => {
    try {
      const { providerId } = req.query;
      if (!providerId) return res.status(400).json({ message: "Provider ID is required" });
      res.json(await groceryShelfCounts(providerId as string));
    } catch (error: any) {
      console.error("Get grocery shelf counts error:", error);
      res.status(500).json({ message: error.message || "Error fetching grocery counts" });
    }
  });

  app.get("/api/grocery-metadata", async (req: Request, res: Response) => {
    try {
      const { providerId } = req.query;
      if (!providerId) {
        return res.status(400).json({ message: "Provider ID is required" });
      }

      // Optimize: Only fetch `category` and `brand` columns
      const products = await db.select({
        category: groceryProducts.category,
        brand: groceryProducts.brand
      }).from(groceryProducts).where(
        eq(groceryProducts.providerId, providerId as string)
      );

      // Extract unique categories and brands
      const categories = Array.from(new Set(products.map(p => p.category).filter(Boolean))).sort();
      const brands = Array.from(new Set(products.map(p => p.brand).filter(Boolean))).sort();

      res.json({ categories, brands });
    } catch (error: any) {
      console.error("Get grocery metadata error:", error);
      res.status(500).json({ message: error.message || "Error fetching grocery metadata" });
    }
  });

  // =========================================
  // CUSTOMER ORDER ROUTES
  // =========================================

  // Get Customer's Grocery Orders
  // Orders on their way to the customer, for the live order bar at the bottom of the app.
  app.get("/api/customer/active-orders", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      // pending / paid: just placed, so the 20-minute countdown shows from the start.
      const active = ['pending', 'paid', 'accepted', 'preparing', 'ready_for_pickup', 'assigned', 'arrived_at_pickup', 'out_for_delivery'];
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000); // ignore stale orders that never got closed
      // All order types and their shops are looked up at the same time (the bar waits on this).
      const perType = await Promise.all(commerceOrderTypes.map(async (type) => {
        const t = commerceOrderTables[type];
        const rows: any[] = await db.select().from(t)
          .where(and(eq(t.userId, userId), inArray(t.status, active), gte(t.createdAt, since)))
          .orderBy(desc(t.createdAt));
        return Promise.all(rows.map(async (o) => {
          const provider = o.providerId ? await storage.getServiceProvider(o.providerId) : null;
          return {
            id: o.id,
            orderType: type,
            status: o.status,
            shopName: provider?.businessName || (type === 'grocery' ? 'Store' : 'Restaurant'),
            createdAt: o.createdAt,
            deliveryMode: o.deliveryMode,
            readyAt: o.readyAt ?? null,
            etaMinutes: await arrivalMinutesForOrder(o).catch(() => null),
            serverNow: Date.now(), // lets the app correct for a phone clock that is off
          };
        }));
      }));
      const result: any[] = perType.flat();
      result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      res.json(result);
    } catch (error: any) {
      console.error("Get active orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching active orders" });
    }
  });

  app.get("/api/customer/grocery-orders", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const orders = await storage.getGroceryOrdersByUser(userId);
      res.json(orders);
    } catch (error: any) {
      console.error("Get customer grocery orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching grocery orders" });
    }
  });

  // Get Customer's Restaurant Orders
  app.get("/api/customer/restaurant-orders", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const orders = await storage.getRestaurantOrdersByUserId(userId);
      res.json(orders);
    } catch (error: any) {
      console.error("Get customer restaurant orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching orders" });
    }
  });

  // Get Provider's Restaurant Orders
  app.get("/api/provider/restaurant-orders", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const orders = await storage.getRestaurantOrdersByProviderId(providerId);
      res.json(orders);
    } catch (error: any) {
      console.error("Get provider restaurant orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching orders" });
    }
  });

  // Update Restaurant Order Status (accept, prepare, ready)
  app.patch("/api/provider/restaurant-orders/:orderId/status", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { orderId } = req.params;
      const { status } = req.body;

      // Validate status transition
      const validStatuses = ['accepted', 'preparing', 'ready_for_pickup'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }

      const order = await storage.updateProviderOrderStatus(orderId, providerId, status);
      broadcastOrderUpdate({ orderId, status, orderType: 'restaurant', userId: (order as any)?.userId });

      // Riders are rung only when the admin assigns them an order (see assign-rider).

      res.json(order);
    } catch (error: any) {
      console.error("Update order status error:", error);
      res.status(400).json({ message: error.message || "Error updating order status" });
    }
  });

  // Get Provider's Grocery Orders
  app.get("/api/provider/grocery-orders", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const orders = await storage.getGroceryOrdersByProvider(providerId);
      res.json(orders);
    } catch (error: any) {
      console.error("Get provider grocery orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching orders" });
    }
  });

  // Update Grocery Order Status (accept, prepare, ready)
  app.patch("/api/provider/grocery-orders/:orderId/status", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { orderId } = req.params;
      const { status } = req.body;

      const validStatuses = ['accepted', 'preparing', 'ready_for_pickup'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }

      const order = await storage.updateGroceryOrderStatusByProvider(orderId, providerId, status);
      broadcastOrderUpdate({ orderId, status, orderType: 'grocery', userId: (order as any)?.userId });

      // Riders are rung only when the admin assigns them an order (see assign-rider).

      res.json(order);
    } catch (error: any) {
      console.error("Update grocery order status error:", error);
      res.status(400).json({ message: error.message || "Error updating order status" });
    }
  });

  // =========================================
  // DELIVERY PARTNER ROUTES
  // =========================================

  // Create Delivery Partner Profile
  app.post("/api/delivery-partner/profile", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;

      // Check if already registered
      const existing = await storage.getDeliveryPartnerByUserId(userId);
      if (existing) {
        return res.status(400).json({ message: "You are already registered as a delivery partner." });
      }

      const partnerData = insertDeliveryPartnerSchema.parse(req.body);
      const partner = await storage.createDeliveryPartner({ ...partnerData, userId });
      res.status(201).json(partner);
    } catch (error: any) {
      console.error("Create delivery partner error:", error);
      res.status(400).json({ message: error.message || "Error creating delivery partner profile" });
    }
  });

  // Get own Delivery Partner Profile
  app.get("/api/delivery-partner/profile", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const partner = await storage.getDeliveryPartnerByUserId(userId);
      if (!partner) {
        return res.status(404).json({ message: "Delivery partner profile not found" });
      }
      res.json(partner);
    } catch (error: any) {
      console.error("Get delivery partner profile error:", error);
      res.status(500).json({ message: error.message || "Error fetching profile" });
    }
  });

  // Toggle Online/Offline Status
  app.patch("/api/delivery-partner/status", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const partnerId = req.deliveryPartner!.id;
      const { isOnline } = req.body;

      const updated = await storage.updateDeliveryPartnerStatus(partnerId, isOnline);
      res.json(updated);
    } catch (error: any) {
      console.error("Update delivery partner status error:", error);
      res.status(500).json({ message: error.message || "Error updating status" });
    }
  });

  // Update Location
  app.patch("/api/delivery-partner/location", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const partnerId = req.deliveryPartner!.id;
      const { latitude, longitude } = req.body;

      const updated = await storage.updateDeliveryPartnerLocation(partnerId, latitude, longitude);
      res.json({ message: "Location updated", partner: updated });
      // Refresh "Arriving in X min" on the phones of this rider's customers.
      void refreshArrivalTimesForRider(req.userId!);
    } catch (error: any) {
      console.error("Update delivery partner location error:", error);
      res.status(500).json({ message: error.message || "Error updating location" });
    }
  });

  // Get Available Orders for Riders (ready_for_pickup status, no rider assigned) - includes ALL order types
  app.get("/api/rider/orders/available", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const availableOrders = await storage.getAllAvailableOrdersForRider();
      // Each restaurant order carries what to pay at the counter and what the partner earns.
      res.json(await attachSettlements(availableOrders));
    } catch (error: any) {
      console.error("Get available orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching available orders" });
    }
  });

  // Get Rider's Active/Assigned Orders - includes ALL order types
  app.get("/api/rider/orders/my-active", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const riderId = req.userId!;
      const myOrders = await storage.getAllRiderOrders(riderId);
      res.json(await attachSettlements(myOrders));
    } catch (error: any) {
      console.error("Get rider orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching orders" });
    }
  });

  // ----- Delivery partner accepts / turns down an order the admin assigned -----
  // riderAcceptedAt is empty from the moment the admin assigns until the partner taps Accept.

  /** Tells the admin (push + open admin panels) how the partner answered. Never throws. */
  async function notifyAdminOfRiderResponse(orderType: CommerceOrderType, order: any, riderId: string, accepted: boolean) {
    try {
      broadcastRiderResponse({ orderId: order.id, accepted });
      const rider = await storage.getUser(riderId).catch(() => undefined);
      const provider = order.providerId ? await storage.getServiceProvider(order.providerId).catch(() => undefined) : undefined;
      const riderName = rider?.username || 'Delivery partner';
      const shop = provider?.businessName || 'the shop';
      await notifyAdmin({
        pushType: 'ORDER_UPDATE',
        title: accepted ? `✅ ${riderName} accepted the order` : `❌ ${riderName} can't take the order`,
        body: accepted
          ? `Order #${String(order.id).slice(0, 8)} from ${shop}. They are on the way to pick it up.`
          : `Order #${String(order.id).slice(0, 8)} from ${shop} has no rider now. Assign someone else.`,
        data: { orderId: String(order.id), orderType },
      });
    } catch (err: any) {
      console.error('[Rider Response] Admin notification failed:', err?.message || err);
    }
  }

  /** Records that the partner accepted, if not already recorded. Returns true when it was new. */
  async function markRiderAccepted(orderType: CommerceOrderType, orderId: string, riderId: string): Promise<boolean> {
    const table: any = commerceOrderTables[orderType];
    const rows = await db.update(table)
      .set({ riderAcceptedAt: new Date() } as any)
      .where(and(eq(table.id, orderId), eq(table.riderId, riderId), isNull(table.riderAcceptedAt)))
      .returning({ id: table.id });
    return rows.length > 0;
  }

  /** For rider actions that also mean "I've taken this order" (arrived, picked up). Never throws. */
  async function acceptImplicitly(orderType: unknown, orderId: string, riderId: string) {
    try {
      const type: CommerceOrderType = isCommerceOrderType(orderType) ? orderType : 'restaurant';
      if (await markRiderAccepted(type, orderId, riderId)) {
        const order = await getCommerceOrder(type, orderId);
        if (order) await notifyAdminOfRiderResponse(type, order, riderId, true);
      }
    } catch (err: any) {
      console.error('[Rider Response] Implicit accept failed:', err?.message || err);
    }
  }

  // The partner taps Accept on an order the admin assigned to them.
  app.post("/api/rider/orders/:id/confirm", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const orderId = req.params.id;
      const riderId = req.userId!;
      const orderType: CommerceOrderType = isCommerceOrderType(req.body?.orderType) ? req.body.orderType : 'restaurant';
      const order: any = await getCommerceOrder(orderType, orderId);
      if (!order || order.riderId !== riderId) {
        return res.status(404).json({ message: "This order is no longer assigned to you." });
      }
      if (['delivered', 'cancelled', 'declined', 'completed'].includes(order.status || '')) {
        return res.status(400).json({ message: `This order is ${String(order.status).replace(/_/g, ' ')}.` });
      }
      if (await markRiderAccepted(orderType, orderId, riderId)) {
        broadcastOrderUpdate({ orderId, status: order.status, orderType, riderId, userId: order.userId });
        await notifyAdminOfRiderResponse(orderType, order, riderId, true);
      }
      res.json({ message: "Order accepted. Go and pick it up." });
    } catch (error: any) {
      console.error("Rider confirm order error:", error);
      res.status(500).json({ message: error.message || "Could not accept the order" });
    }
  });

  // The partner can't take an order the admin assigned: it goes back without a rider.
  app.post("/api/rider/orders/:id/decline", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const orderId = req.params.id;
      const riderId = req.userId!;
      const orderType: CommerceOrderType = isCommerceOrderType(req.body?.orderType) ? req.body.orderType : 'restaurant';
      const order: any = await getCommerceOrder(orderType, orderId);
      if (!order || order.riderId !== riderId) {
        return res.status(404).json({ message: "This order is no longer assigned to you." });
      }
      if (order.riderAcceptedAt) {
        return res.status(400).json({ message: "You already accepted this order. Call the admin to hand it over." });
      }
      if (!['pending', 'paid', 'accepted', 'preparing', 'ready_for_pickup', 'assigned', 'arrived_at_pickup'].includes(order.status || '')) {
        return res.status(400).json({ message: "This order can't be handed back now." });
      }
      const status = ['assigned', 'arrived_at_pickup'].includes(order.status) ? 'ready_for_pickup' : order.status;
      const table: any = commerceOrderTables[orderType];
      await db.update(table).set({ riderId: null, riderAcceptedAt: null, status } as any)
        .where(and(eq(table.id, orderId), eq(table.riderId, riderId)));
      broadcastOrderUpdate({ orderId, status, orderType, userId: order.userId });
      await notifyAdminOfRiderResponse(orderType, order, riderId, false);
      res.json({ message: "Order handed back. The admin will assign someone else." });
    } catch (error: any) {
      console.error("Rider decline order error:", error);
      res.status(500).json({ message: error.message || "Could not hand back the order" });
    }
  });

  // Accept/Claim an Order (works for both restaurant and grocery orders)
  app.post("/api/rider/orders/:id/accept", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const orderId = req.params.id;
      const riderId = req.userId!;
      const { orderType } = req.body; // 'restaurant' or 'grocery'

      let order: any;
      if (orderType === 'grocery') {
        order = await storage.acceptGroceryOrderAsRider(orderId, riderId);
      } else if (orderType === 'street_food') {
        order = await storage.acceptStreetFoodOrderAsRider(orderId, riderId);
      } else {
        order = await storage.acceptOrderAsRider(orderId, riderId);
      }
      broadcastOrderUpdate({ orderId, status: 'assigned', orderType: orderType || 'restaurant', riderId, userId: order?.userId });
      if (order) void notifyAdminOfRiderResponse(isCommerceOrderType(orderType) ? orderType : 'restaurant', order, riderId, true);
      res.json({ message: "Order accepted!", order });
    } catch (error: any) {
      console.error("Accept order error:", error);
      res.status(400).json({ message: error.message || "Error accepting order" });
    }
  });

  // Mark Arrived at Pickup - handles both order types
  app.post("/api/rider/orders/:id/arrived-at-pickup", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const orderId = req.params.id;
      const riderId = req.userId!;
      const { orderType } = req.body;
      await acceptImplicitly(orderType, orderId, riderId);

      let order: any;
      if (orderType === 'grocery') {
        order = await storage.updateGroceryOrderStatusByRider(orderId, riderId, 'arrived_at_pickup');
      } else if (orderType === 'street_food') {
        order = await storage.updateStreetFoodOrderStatusByRider(orderId, riderId, 'arrived_at_pickup');
      } else {
        order = await storage.updateOrderStatus(orderId, riderId, 'arrived_at_pickup');
      }
      broadcastOrderUpdate({ orderId, status: 'arrived_at_pickup', orderType: orderType || 'restaurant', riderId, userId: order?.userId });
      res.json({ message: "Marked as arrived at pickup", order });
    } catch (error: any) {
      console.error("Arrived at pickup error:", error);
      res.status(400).json({ message: error.message || "Error updating status" });
    }
  });

  // Mark Order Picked Up - handles both order types (OTP removed)
  app.post("/api/rider/orders/:id/picked-up", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const orderId = req.params.id;
      const riderId = req.userId!;
      const { orderType } = req.body;
      await acceptImplicitly(orderType, orderId, riderId);

      let result: any;
      if (orderType === 'grocery') {
        result = await storage.markGroceryOrderPickedUp(orderId, riderId);
      } else if (orderType === 'street_food') {
        result = await storage.markStreetFoodOrderPickedUp(orderId, riderId);
      } else {
        result = await storage.markOrderPickedUp(orderId, riderId);
      }
      broadcastOrderUpdate({ orderId, status: 'out_for_delivery', orderType: orderType || 'restaurant', riderId, userId: result?.order?.userId });
      res.json({ message: "Order picked up! Deliver to customer.", order: result.order });
    } catch (error: any) {
      console.error("Pick up order error:", error);
      res.status(400).json({ message: error.message || "Error picking up order" });
    }
  });

  // Mark Delivered - directly completes delivery (OTP removed)
  app.post("/api/rider/orders/:id/verify-delivery", isDeliveryPartner, async (req: DeliveryPartnerRequest, res: Response) => {
    try {
      const orderId = req.params.id;
      const riderId = req.userId!;
      const { orderType } = req.body;

      let order: any;
      if (orderType === 'grocery') {
        order = await storage.markGroceryOrderDelivered(orderId, riderId);
      } else if (orderType === 'street_food') {
        order = await storage.markStreetFoodOrderDelivered(orderId, riderId);
      } else {
        order = await storage.markOrderDelivered(orderId, riderId);
      }
      broadcastOrderUpdate({ orderId, status: 'delivered', orderType: orderType || 'restaurant', riderId, userId: order?.userId });
      res.json({ message: "Delivery completed successfully!", order });
    } catch (error: any) {
      console.error("Mark delivered error:", error);
      res.status(400).json({ message: error.message || "Error marking delivered" });
    }
  });

  // =========================================
  // REAL-TIME ORDER TRACKING VIA SSE
  // =========================================
  app.get("/api/orders/live", (req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const client: SseClient = { res, userId: (req.session as any)?.userId };
    orderSseClients.add(client);

    res.write(`event: connected\ndata: ${JSON.stringify({ status: "connected", timestamp: Date.now() })}\n\n`);

    const pingInterval = setInterval(() => {
      try {
        res.write(`: ping\n\n`);
      } catch (e) {
        clearInterval(pingInterval);
        orderSseClients.delete(client);
      }
    }, 15000);

    req.on("close", () => {
      clearInterval(pingInterval);
      orderSseClients.delete(client);
    });
  });

  // Customer: Track Order
  app.get("/api/orders/:id/track", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const orderId = req.params.id;
      const userId = req.userId!;

      const trackingInfo = await storage.getOrderTrackingInfo(orderId, userId);
      const etaMinutes = await arrivalMinutesForOrder(trackingInfo.order).catch(() => null);
      // The rider is a full user row: send the customer only the name and phone, never the rest.
      const rider = trackingInfo.order?.rider;
      const order = { ...trackingInfo.order, rider: rider ? { id: rider.id, username: rider.username, phone: rider.phone } : null };
      // Restaurant / store number for the customer's "Call restaurant" button.
      const shop = order.providerId ? await storage.getServiceProvider(order.providerId).catch(() => undefined) : undefined;
      res.json({ ...trackingInfo, order, etaMinutes, shopPhone: shop?.contactPhone || shop?.user?.phone || null, serverNow: Date.now() });
    } catch (error: any) {
      console.error("Track order error:", error);
      res.status(400).json({ message: error.message || "Error tracking order" });
    }
  });

  // Provider: Mark Order Ready for Pickup
  app.post("/api/provider/orders/:id/mark-ready", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const orderId = req.params.id;
      const providerId = req.provider!.id;

      const order = await storage.markOrderReadyForPickup(orderId, providerId);
      broadcastOrderUpdate({ orderId, status: 'ready_for_pickup', orderType: 'restaurant', userId: (order as any)?.userId });
      res.json({ message: "Order marked ready for pickup!", order });
    } catch (error: any) {
      console.error("Mark ready error:", error);
      res.status(400).json({ message: error.message || "Error marking order ready" });
    }
  });

  // =========================================
  // Temporary Route for image updates
  // =========================================
  app.get("/api/update-street-food-images", async (req: Request, res: Response) => {
    try {
      const { updateStreetFoodImagesDirectly } = await import("./update_images");
      const result = await updateStreetFoodImagesDirectly();
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/fix-grocery-stock", async (req: Request, res: Response) => {
    try {
      const products = await db.select().from(groceryProducts);
      let updatedCount = 0;

      for (const p of products) {
        let isBroken = false;
        const url = p.imageUrl?.trim();

        if (!url || url === "" || url === "null" || url === "undefined") {
          isBroken = true;
        } else {
          try {
            // Check if URL is reachable
            const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
            if (!response.ok) {
              isBroken = true;
            }
          } catch (e) {
            // Fetch failed (network error, timeout, bad url)
            isBroken = true;
          }
        }

        if (isBroken) {
          await db
            .update(groceryProducts)
            .set({ inStock: false })
            .where(eq(groceryProducts.id, p.id));
          updatedCount++;
        }
      }

      res.json({ success: true, updatedCount, message: `Marked ${updatedCount} items with broken or missing images as out of stock.` });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // =========================================
  // DEBUG ENDPOINT - FCM Test
  // =========================================
  // Admin only: it rings any user's phone.
  app.post("/api/debug/fcm-test", isAdmin, async (req: Request, res: Response) => {
    try {
      const { userId } = req.body;

      if (!userId) {
        return res.status(400).json({ message: "userId is required in request body" });
      }

      console.log(`[FCM Debug] Testing FCM for userId: ${userId}`);

      // Get user to find FCM token
      const user = await db.query.users.findFirst({
        where: eq(users.id, userId)
      });

      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      if (!user.fcmToken) {
        return res.status(400).json({
          message: "User has no FCM token registered",
          username: user.username,
          userId: user.id
        });
      }

      console.log(`[FCM Debug] Found FCM token for ${user.username}: ${user.fcmToken.substring(0, 20)}...`);

      // Send test FCM notification
      try {
        const fcmResult = await sendPushNotification(user.fcmToken, {
          type: 'ORDER_REQUEST',
          title: '🔧 Test Electrician Order!',
          body: 'This is a test notification from FCM Debug endpoint.',
          data: {
            orderId: 'test-order-123',
            customerName: 'Test Customer',
            amount: '₹500',
            pickupAddress: 'N/A',
            dropAddress: 'Test Address, Shirur'
          }
        });

        console.log(`[FCM Debug] FCM Result:`, JSON.stringify(fcmResult, null, 2));

        res.json({
          success: true,
          message: "FCM test notification sent successfully!",
          fcmResult,
          username: user.username,
          fcmTokenPreview: user.fcmToken.substring(0, 30) + "..."
        });
      } catch (fcmError: any) {
        console.error(`[FCM Debug] FCM Error:`, fcmError);
        res.status(500).json({
          success: false,
          message: "FCM notification failed",
          error: fcmError.message || fcmError,
          username: user.username
        });
      }

    } catch (error: any) {
      console.error("[FCM Debug] Error:", error);
      res.status(500).json({ message: error.message || "Error in FCM debug" });
    }
  });

  // =========================================
  // DIRECT FCM TEST - Bypasses Database Entirely
  // =========================================
  // Admin only: it rings any phone token.
  app.get("/api/test-my-ring", isAdmin, async (req: Request, res: Response) => {
    try {
      const { token } = req.query;

      if (!token || typeof token !== 'string') {
        return res.status(400).json({
          message: "Token is required. Usage: /api/test-my-ring?token=YOUR_FCM_TOKEN_HERE"
        });
      }

      console.log(`[Direct Ring Test] Testing FCM with token: ${token.substring(0, 30)}...`);
      console.log(`[Direct Ring Test] Token length: ${token.length}`);

      // Send high-priority ORDER_REQUEST directly to the provided token
      const fcmResult = await sendPushNotification(token, {
        type: 'ORDER_REQUEST',
        title: '🔔 Direct Ring Test!',
        body: 'This is a direct FCM test - bypassing database lookup.',
        data: {
          orderId: 'direct-test-' + Date.now(),
          customerName: 'Direct Test',
          amount: '₹999',
          pickupAddress: 'Test Location',
          dropAddress: 'Test Address, Shirur'
        }
      });

      if (fcmResult.success) {
        console.log(`✅ Direct Ring Test SUCCESS - MessageId: ${fcmResult.messageId}`);
        res.json({
          success: true,
          message: "🚀 Direct FCM ring sent successfully!",
          messageId: fcmResult.messageId,
          tokenPreview: token.substring(0, 40) + "..."
        });
      } else {
        console.error(`❌ Direct Ring Test FAILED:`, fcmResult.error);
        res.status(500).json({
          success: false,
          message: "FCM ring failed",
          error: fcmResult.error
        });
      }

    } catch (error: any) {
      console.error("[Direct Ring Test] Error:", error);
      res.status(500).json({
        success: false,
        message: error.message || "Error in direct ring test"
      });
    }
  });
  // =========================================
  // ADMIN DASHBOARD ROUTES
  // =========================================

  // GET /api/admin/stats — Dashboard KPIs
  app.get("/api/admin/stats", isAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const [
        totalUsersResult,
        totalProvidersResult,
        groceryOrdersToday,
        streetFoodOrdersToday,
        restaurantOrdersToday,
        bookingsToday,
        totalGroceryOrders,
        totalStreetFoodOrders,
        totalRestaurantOrders,
        totalBookings,
      ] = await Promise.all([
        db.select({ value: count() }).from(users),
        db.select({ value: count() }).from(serviceProviders),
        db.select({ value: count() }).from(groceryOrders).where(gte(groceryOrders.createdAt, today)),
        db.select({ value: count() }).from(streetFoodOrders).where(gte(streetFoodOrders.createdAt, today)),
        db.select({ value: count() }).from(restaurantOrders).where(gte(restaurantOrders.createdAt, today)),
        db.select({ value: count() }).from(bookings).where(gte(bookings.createdAt, today)),
        db.select({ value: count() }).from(groceryOrders),
        db.select({ value: count() }).from(streetFoodOrders),
        db.select({ value: count() }).from(restaurantOrders),
        db.select({ value: count() }).from(bookings),
      ]);

      // Revenue today (sum of paid orders)
      const [groceryRevenue] = await db.select({ total: sql<string>`COALESCE(SUM(CAST(${groceryOrders.total} AS NUMERIC)), 0)` }).from(groceryOrders).where(and(gte(groceryOrders.createdAt, today), eq(groceryOrders.status, 'paid')));
      const [streetFoodRevenue] = await db.select({ total: sql<string>`COALESCE(SUM(CAST(${streetFoodOrders.totalAmount} AS NUMERIC)), 0)` }).from(streetFoodOrders).where(and(gte(streetFoodOrders.createdAt, today), eq(streetFoodOrders.status, 'paid')));
      const [restaurantRevenue] = await db.select({ total: sql<string>`COALESCE(SUM(CAST(${restaurantOrders.totalAmount} AS NUMERIC)), 0)` }).from(restaurantOrders).where(and(gte(restaurantOrders.createdAt, today), eq(restaurantOrders.status, 'paid')));

      const revenueToday = parseFloat(groceryRevenue?.total || '0') + parseFloat(streetFoodRevenue?.total || '0') + parseFloat(restaurantRevenue?.total || '0');

      res.json({
        totalUsers: totalUsersResult[0]?.value || 0,
        totalProviders: totalProvidersResult[0]?.value || 0,
        ordersToday: (groceryOrdersToday[0]?.value || 0) + (streetFoodOrdersToday[0]?.value || 0) + (restaurantOrdersToday[0]?.value || 0),
        bookingsToday: bookingsToday[0]?.value || 0,
        totalOrders: (totalGroceryOrders[0]?.value || 0) + (totalStreetFoodOrders[0]?.value || 0) + (totalRestaurantOrders[0]?.value || 0),
        totalBookings: totalBookings[0]?.value || 0,
        revenueToday: revenueToday.toFixed(2),
      });
    } catch (error: any) {
      console.error("Admin stats error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/admin/orders — All orders (merged)
  // Selects specific columns (plus joined customer / provider / rider details) to keep the payload small.
  app.get("/api/admin/orders", isAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const providerUsers = aliasedTable(users, 'provider_users');
      const riderUsers = aliasedTable(users, 'rider_users');
      const [gOrders, sfOrders, rOrders] = await Promise.all([
        db.select({
          id: groceryOrders.id,
          userId: groceryOrders.userId,
          status: groceryOrders.status,
          total: groceryOrders.total,
          couponCode: groceryOrders.couponCode,
          discountAmount: groceryOrders.discountAmount,
          deliveryAddress: groceryOrders.deliveryAddress,
          createdAt: groceryOrders.createdAt,
          items: groceryOrders.items,
          paymentMethod: groceryOrders.paymentMethod,
          paidOnline: sql<boolean>`coalesce(${groceryOrders.razorpayPaymentId}, '') like 'pay_%'`,
          deliveryMode: groceryOrders.deliveryMode,
          scheduledDeliveryTime: groceryOrders.scheduledDeliveryTime,
          username: users.username,
          phone: users.phone,
          businessName: serviceProviders.businessName,
          providerPhone: sql<string | null>`coalesce(${serviceProviders.contactPhone}, ${providerUsers.phone})`,
          riderId: groceryOrders.riderId,
          riderAcceptedAt: groceryOrders.riderAcceptedAt,
          riderName: riderUsers.username,
          riderPhone: riderUsers.phone,
        })
        .from(groceryOrders)
        .leftJoin(users, eq(groceryOrders.userId, users.id))
        .leftJoin(serviceProviders, eq(groceryOrders.providerId, serviceProviders.id))
        .leftJoin(providerUsers, eq(serviceProviders.userId, providerUsers.id))
        .leftJoin(riderUsers, eq(groceryOrders.riderId, riderUsers.id))
        .where(ne(groceryOrders.status, 'payment_pending'))
        .orderBy(desc(groceryOrders.createdAt)).limit(100),
        
        db.select({
          id: streetFoodOrders.id,
          userId: streetFoodOrders.userId,
          status: streetFoodOrders.status,
          totalAmount: streetFoodOrders.totalAmount,
          couponCode: streetFoodOrders.couponCode,
          discountAmount: streetFoodOrders.discountAmount,
          coinsRedeemed: streetFoodOrders.coinsRedeemed,
          deliveryAddress: streetFoodOrders.deliveryAddress,
          createdAt: streetFoodOrders.createdAt,
          items: streetFoodOrders.items,
          paymentMethod: streetFoodOrders.paymentMethod,
          paidOnline: sql<boolean>`coalesce(${streetFoodOrders.razorpayPaymentId}, '') like 'pay_%'`,
          deliveryMode: streetFoodOrders.deliveryMode,
          scheduledDeliveryTime: streetFoodOrders.scheduledDeliveryTime,
          username: users.username,
          phone: users.phone,
          businessName: serviceProviders.businessName,
          providerPhone: sql<string | null>`coalesce(${serviceProviders.contactPhone}, ${providerUsers.phone})`,
          riderId: streetFoodOrders.riderId,
          riderAcceptedAt: streetFoodOrders.riderAcceptedAt,
          riderName: riderUsers.username,
          riderPhone: riderUsers.phone,
        })
        .from(streetFoodOrders)
        .leftJoin(users, eq(streetFoodOrders.userId, users.id))
        .leftJoin(serviceProviders, eq(streetFoodOrders.providerId, serviceProviders.id))
        .leftJoin(providerUsers, eq(serviceProviders.userId, providerUsers.id))
        .leftJoin(riderUsers, eq(streetFoodOrders.riderId, riderUsers.id))
        .where(ne(streetFoodOrders.status, 'payment_pending'))
        .orderBy(desc(streetFoodOrders.createdAt)).limit(100),
        
        db.select({
          id: restaurantOrders.id,
          userId: restaurantOrders.userId,
          status: restaurantOrders.status,
          totalAmount: restaurantOrders.totalAmount,
          couponCode: restaurantOrders.couponCode,
          discountAmount: restaurantOrders.discountAmount,
          coinsRedeemed: restaurantOrders.coinsRedeemed,
          gstAmount: restaurantOrders.gstAmount,
          deliveryAddress: restaurantOrders.deliveryAddress,
          createdAt: restaurantOrders.createdAt,
          items: restaurantOrders.items,
          paymentMethod: restaurantOrders.paymentMethod,
          paidOnline: sql<boolean>`coalesce(${restaurantOrders.razorpayPaymentId}, '') like 'pay_%'`,
          deliveryMode: restaurantOrders.deliveryMode,
          scheduledDeliveryTime: restaurantOrders.scheduledDeliveryTime,
          username: users.username,
          phone: users.phone,
          businessName: serviceProviders.businessName,
          providerPhone: sql<string | null>`coalesce(${serviceProviders.contactPhone}, ${providerUsers.phone})`,
          riderId: restaurantOrders.riderId,
          riderAcceptedAt: restaurantOrders.riderAcceptedAt,
          riderName: riderUsers.username,
          riderPhone: riderUsers.phone,
        })
        .from(restaurantOrders)
        .leftJoin(users, eq(restaurantOrders.userId, users.id))
        .leftJoin(serviceProviders, eq(restaurantOrders.providerId, serviceProviders.id))
        .leftJoin(providerUsers, eq(serviceProviders.userId, providerUsers.id))
        .leftJoin(riderUsers, eq(restaurantOrders.riderId, riderUsers.id))
        .where(ne(restaurantOrders.status, 'payment_pending'))
        .orderBy(desc(restaurantOrders.createdAt)).limit(100),
      ]);

      // Map grocery product IDs to names and images
      const groceryItemIds = new Set<string>();
      gOrders.forEach(o => {
          if (Array.isArray(o.items)) {
              o.items.forEach((item: any) => groceryItemIds.add(item.productId));
          }
      });
      const gProducts = groceryItemIds.size > 0 
          ? await db.select({ id: groceryProducts.id, name: groceryProducts.name, imageUrl: groceryProducts.imageUrl }).from(groceryProducts).where(inArray(groceryProducts.id, Array.from(groceryItemIds))) 
          : [];
      const gProductMap = new Map(gProducts.map(p => [p.id, p]));

      // Map street food IDs to images
      const sfItemIds = new Set<string>();
      sfOrders.forEach(o => {
          if (Array.isArray(o.items)) {
              o.items.forEach((item: any) => sfItemIds.add(item.productId || item.itemId));
          }
      });
      const sfProducts = sfItemIds.size > 0
          ? await db.select({ id: streetFoodItems.id, name: streetFoodItems.name, imageUrl: streetFoodItems.imageUrl }).from(streetFoodItems).where(inArray(streetFoodItems.id, Array.from(sfItemIds)))
          : [];
      const sfProductMap = new Map(sfProducts.map(p => [p.id, p]));

      // Map restaurant menu IDs to images
      const rItemIds = new Set<string>();
      rOrders.forEach(o => {
          if (Array.isArray(o.items)) {
              o.items.forEach((item: any) => rItemIds.add(item.menuItemId));
          }
      });
      const rProducts = rItemIds.size > 0
          ? await db.select({ id: restaurantMenuItems.id, name: restaurantMenuItems.name, imageUrl: restaurantMenuItems.imageUrl }).from(restaurantMenuItems).where(inArray(restaurantMenuItems.id, Array.from(rItemIds)))
          : [];
      const rProductMap = new Map(rProducts.map(p => [p.id, p]));

      const merged = [
        ...gOrders.map(o => ({ 
            ...o, 
            orderType: 'grocery' as const, 
            amount: o.total,
            user: { username: o.username || 'Unknown', phone: o.phone },
            provider: { businessName: o.businessName || 'Unknown', phone: o.providerPhone },
            rider: o.riderId ? { id: o.riderId, username: o.riderName || 'Rider', phone: o.riderPhone, acceptedAt: o.riderAcceptedAt } : null,
            items: Array.isArray(o.items) ? o.items.map((i: any) => ({
                ...i,
                name: gProductMap.get(i.productId)?.name || i.name || 'Unknown Item',
                imageUrl: gProductMap.get(i.productId)?.imageUrl,
            })) : [],
        })),
        ...sfOrders.map(o => ({ 
            ...o, 
            orderType: 'street_food' as const, 
            amount: o.totalAmount,
            user: { username: o.username || 'Unknown', phone: o.phone },
            provider: { businessName: o.businessName || 'Unknown', phone: o.providerPhone },
            rider: o.riderId ? { id: o.riderId, username: o.riderName || 'Rider', phone: o.riderPhone, acceptedAt: o.riderAcceptedAt } : null,
            items: Array.isArray(o.items) ? o.items.map((i: any) => ({
                ...i,
                name: sfProductMap.get(i.productId || i.itemId)?.name || i.name || 'Unknown Item',
                imageUrl: sfProductMap.get(i.productId || i.itemId)?.imageUrl,
            })) : [],
        })),
        ...rOrders.map(o => ({ 
            ...o, 
            orderType: 'restaurant' as const, 
            amount: o.totalAmount,
            user: { username: o.username || 'Unknown', phone: o.phone },
            provider: { businessName: o.businessName || 'Unknown', phone: o.providerPhone },
            rider: o.riderId ? { id: o.riderId, username: o.riderName || 'Rider', phone: o.riderPhone, acceptedAt: o.riderAcceptedAt } : null,
            items: Array.isArray(o.items) ? o.items.map((i: any) => ({
                ...i,
                name: rProductMap.get(i.menuItemId)?.name || i.name || 'Unknown Item',
                imageUrl: rProductMap.get(i.menuItemId)?.imageUrl,
            })) : [],
        })),
      ].sort((a, b) => {
        const dA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const dB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return dB - dA;
      });

      // Restaurant (menu card) price of each dish and the restaurant bill, for the admin.
      res.json(await attachSettlements(merged));
    } catch (error: any) {
      console.error("Admin orders error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/admin/bookings — All bookings (with customer + provider details)
  app.get("/api/admin/bookings", isAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const allBookings = await db.query.bookings.findMany({
        with: {
          user: true,
          provider: true,
          serviceOffering: true,
          problem: true,
          invoice: true,
        },
        orderBy: [desc(bookings.createdAt)],
        limit: 200,
      });
      res.json(allBookings);
    } catch (error: any) {
      console.error("Admin bookings error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // PATCH /api/admin/orders/:type/:id/cancel — Admin cancels any order
  app.patch("/api/admin/orders/:type/:id/cancel", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { type, id } = req.params;

      if (!['grocery', 'street_food', 'restaurant'].includes(type)) {
        return res.status(400).json({ message: "Invalid order type. Must be grocery, street_food, or restaurant." });
      }

      let updatedOrder;
      if (type === 'grocery') {
        const [result] = await db
          .update(groceryOrders)
          .set({ status: 'cancelled' })
          .where(eq(groceryOrders.id, id))
          .returning();
        updatedOrder = result;
      } else if (type === 'street_food') {
        const [result] = await db
          .update(streetFoodOrders)
          .set({ status: 'cancelled' })
          .where(eq(streetFoodOrders.id, id))
          .returning();
        updatedOrder = result;
      } else {
        // restaurant
        const [result] = await db
          .update(restaurantOrders)
          .set({ status: 'cancelled' })
          .where(eq(restaurantOrders.id, id))
          .returning();
        updatedOrder = result;
      }

      if (!updatedOrder) {
        return res.status(404).json({ message: "Order not found." });
      }

      console.log(`[Admin Cancel] Order ${id} (${type}) cancelled by admin.`);
      res.json({ message: "Order cancelled successfully.", order: updatedOrder });
    } catch (error: any) {
      console.error("Admin cancel order error:", error);
      res.status(500).json({ message: error.message || "Error cancelling order" });
    }
  });

  // PATCH /api/admin/orders/:type/:id/status — Admin updates any order's status directly
  app.patch("/api/admin/orders/:type/:id/status", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { type, id } = req.params;
      const { status } = req.body;

      if (!['grocery', 'street_food', 'restaurant'].includes(type)) {
        return res.status(400).json({ message: "Invalid order type. Must be grocery, street_food, or restaurant." });
      }

      const validStatuses = ['accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivered'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
      }

      let updatedOrder: any;
      if (type === 'grocery') {
        const [result] = await db
          .update(groceryOrders)
          .set({ 
            status,
            ...(status === 'delivered' ? { deliveredAt: new Date() } : {})
          })
          .where(and(eq(groceryOrders.id, id), sql`coalesce(${groceryOrders.status}, '') <> 'cancelled'`))
          .returning();
        updatedOrder = result;
      } else if (type === 'street_food') {
        const [result] = await db
          .update(streetFoodOrders)
          .set({ 
            status,
            ...(status === 'delivered' ? { deliveredAt: new Date() } : {})
          })
          .where(and(eq(streetFoodOrders.id, id), sql`coalesce(${streetFoodOrders.status}, '') <> 'cancelled'`))
          .returning();
        updatedOrder = result;
      } else {
        // restaurant
        const [result] = await db
          .update(restaurantOrders)
          .set({ 
            status,
            ...(status === 'delivered' ? { deliveredAt: new Date() } : {})
          })
          .where(and(eq(restaurantOrders.id, id), sql`coalesce(${restaurantOrders.status}, '') <> 'cancelled'`))
          .returning();
        updatedOrder = result;
      }

      if (!updatedOrder) {
        return res.status(409).json({ message: "This order was cancelled or could not be found." });
      }

      console.log(`[Admin Status] Order ${id} (${type}) status updated to '${status}' by admin.`);
      broadcastOrderUpdate({ orderId: id, status, orderType: type, riderId: (updatedOrder as any).riderId || undefined, userId: (updatedOrder as any).userId });

      // Riders are rung only when the admin assigns them an order (see assign-rider).

      res.json({ message: `Order status updated to '${status}'.`, order: updatedOrder });
    } catch (error: any) {
      console.error("Admin update order status error:", error);
      res.status(500).json({ message: error.message || "Error updating order status" });
    }
  });

  // GET /api/admin/riders — All delivery partners, for the admin's "Assign Rider" picker
  app.get("/api/admin/riders", isAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const partners = await db.query.deliveryPartners.findMany({ with: { user: true } });

      // How many undelivered orders each rider is currently carrying
      const loads = await Promise.all(
        [groceryOrders, streetFoodOrders, restaurantOrders].map(t =>
          db.select({ riderId: t.riderId, n: count() })
            .from(t)
            .where(and(isNotNull(t.riderId), sql`coalesce(${t.status}, '') not in ('delivered','cancelled','declined','completed')`))
            .groupBy(t.riderId)
        )
      );
      const activeCount = new Map<string, number>();
      for (const rows of loads) {
        for (const r of rows) if (r.riderId) activeCount.set(r.riderId, (activeCount.get(r.riderId) || 0) + Number(r.n));
      }

      const result = partners
        .filter(p => p.user)
        .map(p => ({
          userId: p.userId,
          partnerId: p.id,
          username: p.user?.username || 'Rider',
          phone: p.user?.phone || null,
          vehicleType: p.vehicleType,
          vehicleNumber: p.vehicleNumber,
          profileImageUrl: p.profileImageUrl,
          isOnline: !!p.isOnline,
          isActive: p.isActive !== false,
          totalDeliveries: p.totalDeliveries || 0,
          rating: p.rating,
          activeOrders: activeCount.get(p.userId) || 0,
        }))
        // Online first, then least busy
        .sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || a.activeOrders - b.activeOrders);

      res.json(result);
    } catch (error: any) {
      console.error("Admin riders error:", error);
      res.status(500).json({ message: error.message || "Error fetching riders" });
    }
  });

  // PATCH /api/admin/orders/:type/:id/assign-rider — Admin assigns, reassigns or unassigns a rider.
  // Body: { riderId: <rider's user id> } to assign, { riderId: null } to unassign.
  app.patch("/api/admin/orders/:type/:id/assign-rider", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { type, id } = req.params;
      const riderId: string | null = req.body?.riderId || null;

      if (!isCommerceOrderType(type)) {
        return res.status(400).json({ message: "Invalid order type. Must be grocery, street_food, or restaurant." });
      }
      const order: any = await getCommerceOrder(type, id);
      if (!order) {
        return res.status(404).json({ message: "Order not found." });
      }
      if (['delivered', 'cancelled', 'declined', 'completed', 'payment_pending'].includes(order.status || '')) {
        return res.status(400).json({ message: `Can't change the rider of a ${String(order.status).replace(/_/g, ' ')} order.` });
      }

      let rider: any;
      if (riderId) {
        rider = await db.query.deliveryPartners.findFirst({
          where: eq(deliveryPartners.userId, riderId),
          with: { user: true },
        });
        if (!rider) {
          return res.status(404).json({ message: "Rider not found." });
        }
        if (rider.isActive === false) {
          return res.status(400).json({ message: "This rider account is deactivated." });
        }
      } else if (order.status === 'out_for_delivery') {
        return res.status(400).json({ message: "The order is already picked up. Reassign it to another rider instead of removing the rider." });
      }

      // Status: assigning before pickup moves the order straight to "assigned" so the rider can go
      // and collect it. Many restaurants never tap Accept / Preparing / Ready, so we don't wait on them.
      // out_for_delivery is left as it is. Removing the rider before pickup puts the order back into
      // the open pool as ready_for_pickup.
      let status: string = order.status;
      if (riderId && ['pending', 'paid', 'accepted', 'preparing', 'ready_for_pickup'].includes(status)) status = 'assigned';
      if (!riderId && ['assigned', 'arrived_at_pickup'].includes(status)) status = 'ready_for_pickup';

      const table = commerceOrderTables[type];
      const [updatedOrder] = await db
        .update(table)
        // A newly assigned rider has not accepted yet: riderAcceptedAt stays empty until they tap Accept.
        .set({ riderId, status, ...(riderId !== (order.riderId || null) ? { riderAcceptedAt: null } : {}) } as any)
        // The customer may have cancelled it a moment ago.
        .where(and(eq(table.id, id), ne(table.status, 'cancelled')))
        .returning();
      if (!updatedOrder) return res.status(409).json({ message: "This order was just cancelled by the customer." });

      const previousRiderId: string | null = order.riderId || null;
      console.log(`[Admin Rider] Order ${id} (${type}) rider ${previousRiderId || 'none'} -> ${riderId || 'none'} by admin.`);

      broadcastOrderUpdate({ orderId: id, status, orderType: type, riderId: riderId || undefined, userId: (updatedOrder as any)?.userId });

      // Ring the newly assigned rider
      if (rider && riderId !== previousRiderId) {
        try {
          const provider = order.providerId ? await storage.getServiceProvider(order.providerId) : null;
          const orderLabel = type === 'restaurant' ? '🍳' : type === 'street_food' ? '🌮' : '📦';
          const amount = String(order.totalAmount || order.total || '0');
          const dropAddress = displayDeliveryAddress(order.deliveryAddress) || 'Check App';
          const customer = await storage.getUser(order.userId).catch(() => undefined);
          const customerPhone = customer?.phone || 'Check App';
          const tokens: string[] = [];
          if (Array.isArray(rider.user?.fcmTokens)) tokens.push(...rider.user.fcmTokens);
          else if (rider.user?.fcmToken) tokens.push(rider.user.fcmToken);

          for (const token of Array.from(new Set(tokens))) {
            await sendPushNotification(token, {
              type: 'ORDER_REQUEST',
              title: `${orderLabel} Delivery assigned to you!`,
              body: `Pick up: ${provider?.businessName || 'Check App'} • 📞 ${customerPhone} • ₹${amount}`,
              data: {
                orderId: id,
                orderType: type,
                customerName: customer?.username || 'Customer',
                customerPhone,
                amount,
                itemsSummary: 'Assigned by admin',
                pickupAddress: provider?.address || provider?.businessName || 'Check App',
                dropAddress,
                navigateTo: '/delivery-partner/dashboard',
              },
            });
          }
          console.log(`[Admin Rider] Rang ${rider.user?.username || riderId} on ${tokens.length} device(s)`);
        } catch (ringErr: any) {
          console.error('[Admin Rider Ring Error]', ringErr?.message || ringErr);
        }
      }

      // Let the previous rider know the order was taken off them
      if (previousRiderId && previousRiderId !== riderId) {
        try {
          const prev = await storage.getUser(previousRiderId);
          const tokens: string[] = [];
          if (Array.isArray(prev?.fcmTokens)) tokens.push(...(prev!.fcmTokens as string[]));
          else if (prev?.fcmToken) tokens.push(prev.fcmToken);
          for (const token of Array.from(new Set(tokens))) {
            await sendPushNotification(token, {
              type: 'ORDER_UPDATE',
              title: 'Order reassigned',
              body: `Order #${id.slice(0, 8)} has been removed from your deliveries by admin.`,
              data: { orderId: id, orderType: type, navigateTo: '/delivery-partner/dashboard' },
            });
          }
        } catch (e: any) {
          console.error('[Admin Rider Unassign Notify Error]', e?.message || e);
        }
      }

      res.json({
        message: rider ? `Order assigned to ${rider.user?.username || 'rider'}.` : "Rider removed from order.",
        order: updatedOrder,
      });
    } catch (error: any) {
      console.error("Admin assign rider error:", error);
      res.status(500).json({ message: error.message || "Error assigning rider" });
    }
  });

  // PATCH /api/admin/bookings/:id/cancel — Admin cancels any booking
  app.patch("/api/admin/bookings/:id/cancel", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;

      const [updatedBooking] = await db
        .update(bookings)
        .set({ status: 'cancelled' })
        .where(eq(bookings.id, id))
        .returning();

      if (!updatedBooking) {
        return res.status(404).json({ message: "Booking not found." });
      }

      console.log(`[Admin Cancel] Booking ${id} cancelled by admin.`);
      res.json({ message: "Booking cancelled successfully.", booking: updatedBooking });
    } catch (error: any) {
      console.error("Admin cancel booking error:", error);
      res.status(500).json({ message: error.message || "Error cancelling booking" });
    }
  });

  // POST /api/bookings/:id/bill — Admin or manager makes the bill, even before the work, or changes an unpaid one
  app.post("/api/bookings/:id/bill", isAdminOrManager, async (req: AuthRequest, res: Response) => {
    try {
      const input = bookingBillSchema.parse(req.body);
      const bill = await saveBookingBill(req.params.id, input, { workDone: false, role: req.user?.role === "manager" ? "manager" : "admin" });
      const amount = `₹${bill.total.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
      if (bill.paid) void notifyBill(bill, req.params.id, `✅ Payment received: ${amount}`, "Thank you! Tap to see your bill.");
      else if (bill.isNew) void notifyBill(bill, req.params.id, `🧾 Your bill is ready: ${amount}`, "Tap to see the bill and pay. बिल पाहण्यासाठी इथे दाबा.");
      else if (bill.changed) void notifyBill(bill, req.params.id, `🧾 Your bill is updated: ${amount}`, "Tap to see the new bill. नवीन बिल पाहण्यासाठी इथे दाबा.");
      broadcastAdminRefresh();
      res.json({ message: bill.paid ? `Bill of ${amount} saved as paid.` : `Bill of ${amount} saved. The customer can pay now.`, invoiceId: bill.invoiceId, status: bill.status });
    } catch (error: any) {
      if (error instanceof BookingBillError) return res.status(error.status).json({ message: error.message });
      if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors[0]?.message || "Please check the bill." });
      console.error("Booking bill error:", error?.message);
      res.status(500).json({ message: "Could not save the bill. Please try again." });
    }
  });

  // PATCH /api/admin/bookings/:id/status — Admin updates any booking status
  app.patch("/api/admin/bookings/:id/status", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!status) {
        return res.status(400).json({ message: "Status is required." });
      }

      // A booking with a bill closes only when the bill is paid.
      if (status === "completed") {
        const before = await storage.getBooking(id);
        const finished = await finishBilledBooking(id);
        if (finished?.status === "pending_payment" && before?.status === "pending_payment") {
          return res.status(409).json({ message: `₹${finished.total} is still to be paid. Tap Edit Bill and choose Cash taken or UPI taken.` });
        }
        if (finished) {
          const booking = await storage.getBooking(id);
          const message = finished.status === "completed" ? "Work done and bill paid. Booking completed."
            : `Work done. ₹${finished.total} is still to be paid. The booking closes when it is paid.`;
          return res.json({ message, booking });
        }
      }

      const [updatedBooking] = await db
        .update(bookings)
        .set({ status })
        .where(eq(bookings.id, id))
        .returning();

      if (!updatedBooking) {
        return res.status(404).json({ message: "Booking not found." });
      }

      console.log(`[Admin Update] Booking ${id} status updated to ${status} by admin.`);
      res.json({ message: `Booking status updated to ${status}.`, booking: updatedBooking });
    } catch (error: any) {
      console.error("Admin update booking status error:", error);
      res.status(500).json({ message: error.message || "Error updating booking status" });
    }
  });

  // GET /api/admin/service-providers-by-category — Get all providers from electrician & plumber categories (for cross-domain job assignment)
  app.get("/api/admin/service-providers-by-category", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      // Find ALL assignable categories (electrician + plumber) regardless of which slug was requested
      const assignableCategories = await db.query.serviceCategories.findMany({
        where: inArray(serviceCategories.slug, ['electrician', 'plumber']),
      });

      if (assignableCategories.length === 0) {
        return res.status(404).json({ message: "No assignable service categories found." });
      }

      const categoryIds = assignableCategories.map(c => c.id);

      // Get all providers from ALL assignable categories (electrician + plumber)
      const providers = await db.query.serviceProviders.findMany({
        where: inArray(serviceProviders.categoryId, categoryIds),
        with: {
          user: true,
          category: true,
        },
      });

      // Return cleaned-up provider list with category info for admin UI
      const result = providers.map(p => ({
        id: p.id,
        businessName: p.businessName,
        isAvailable: p.isAvailable,
        isVerified: p.isVerified,
        rating: p.rating,
        reviewCount: p.reviewCount,
        address: p.address,
        phone: p.contactPhone || p.user?.phone || null,
        username: p.user?.username || null,
        experience: p.experience,
        profileImageUrl: p.profileImageUrl,
        categoryName: (p as any).category?.name || null,
        categorySlug: (p as any).category?.slug || null,
      }));

      res.json(result);
    } catch (error: any) {
      console.error("Admin service-providers-by-category error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // PATCH /api/admin/bookings/:id/assign — Admin assigns a provider to an unassigned booking
  app.patch("/api/admin/bookings/:id/assign", isAdmin, async (req: AuthRequest, res: Response) => {
    const result = await assignTechnician(req.params.id, req.body?.providerId);
    res.status(result.status).json(result.body);
  });

  // Used by the admin's Assign Provider and by the manager.
  async function assignTechnician(id: string, providerId: string): Promise<{ status: number; body: any }> {
    try {
      if (!providerId) {
        return { status: 400, body: { message: "providerId is required." } };
      }

      // Verify the provider exists
      const provider = await storage.getServiceProvider(providerId);
      if (!provider) {
        return { status: 404, body: { message: "Provider not found." } };
      }

      // Update the booking with the assigned provider
      const [updatedBooking] = await db
        .update(bookings)
        .set({ providerId, status: 'pending' })
        .where(eq(bookings.id, id))
        .returning();

      if (!updatedBooking) {
        return { status: 404, body: { message: "Booking not found." } };
      }

      // A bill made earlier moves to the new technician.
      if (updatedBooking.invoiceId) await db.update(invoices).set({ providerId }).where(eq(invoices.id, updatedBooking.invoiceId));

      console.log(`[Admin Assign] Booking ${id} assigned to provider ${provider.businessName} (${providerId})`);

      // Send FCM push notification to the assigned provider
      try {
        if (provider.user) {
          const allTokens: string[] = [];
          if (provider.user.fcmTokens && Array.isArray(provider.user.fcmTokens)) {
            allTokens.push(...provider.user.fcmTokens);
          } else if (provider.user.fcmToken) {
            allTokens.push(provider.user.fcmToken);
          }
          const uniqueTokens = Array.from(new Set(allTokens));

          // Fetch customer info for notification
          const bookingCustomer = await storage.getUser(updatedBooking.userId);
          // The technician calls the manager or Shirur Express, never the customer directly.
          const customerPhone = technicianCallNumber(updatedBooking.serviceType);
          const customerName = customerDisplayName(bookingCustomer?.username);

          for (const deviceToken of uniqueTokens) {
            await sendPushNotification(deviceToken, {
              type: 'ORDER_REQUEST',
              title: `🔔 New ${updatedBooking.serviceType} Job Assigned!`,
              body: `📍 ${hidePhoneNumbers(updatedBooking.userAddress) || 'Check App'} • Call Shirur Express: ${customerPhone}`,
              data: {
                orderId: updatedBooking.id,
                orderType: 'service',
                customerName,
                customerPhone,
                amount: updatedBooking.estimatedCost || 'Check App',
                itemsSummary: `${updatedBooking.serviceType} service - assigned by admin`,
                dropAddress: hidePhoneNumbers(updatedBooking.userAddress) || 'Check App',
                navigateTo: '/provider/dashboard',
              },
            });
          }

          if (uniqueTokens.length > 0) {
            console.log(`[FCM Assign] Sent job notification to ${provider.businessName} (${uniqueTokens.length} device(s))`);
          }
        }
      } catch (fcmError: any) {
        console.error('[FCM Assign Error]', fcmError?.message || fcmError);
      }

      return { status: 200, body: { message: `Booking assigned to ${provider.businessName}.`, booking: updatedBooking } };
    } catch (error: any) {
      console.error("Admin assign booking error:", error);
      return { status: 500, body: { message: error.message || "Error assigning booking" } };
    }
  }

  await startShopReopening(() => ["homepage_popular", "food_collections"].forEach((key) => apiCache.delete(key)))
    .catch((e: any) => console.error("[Shop closure] Setup failed:", e?.message));
  await ensureManagerTables().catch((e: any) => console.error("[Manager] Table setup failed:", e?.message));
  await refreshManagerContact();
  registerManagerRoutes(app, {
    isAdmin, isManager, assignTechnician, broadcastOrderUpdate, broadcastAdminRefresh, notifyAdminOfRiderResponse,
    clearVendorCaches: () => ["homepage_popular", "food_collections", "menu_cost_for_two"].forEach((key) => apiCache.delete(key)),
  });

  // POST /api/admin/orders/mark-all-delivered — Mark ALL non-delivered/non-cancelled orders as delivered
  app.post("/api/admin/orders/mark-all-delivered", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const now = new Date();

      // Update grocery orders
      const groceryResult = await db
        .update(groceryOrders)
        .set({ status: 'delivered', deliveredAt: now })
        .where(
          sql`${groceryOrders.status} NOT IN ('delivered', 'cancelled')`
        )
        .returning({ id: groceryOrders.id });

      // Update street food orders
      const streetFoodResult = await db
        .update(streetFoodOrders)
        .set({ status: 'delivered', deliveredAt: now })
        .where(
          sql`${streetFoodOrders.status} NOT IN ('delivered', 'cancelled')`
        )
        .returning({ id: streetFoodOrders.id });

      // Update restaurant orders
      const restaurantResult = await db
        .update(restaurantOrders)
        .set({ status: 'delivered', deliveredAt: now })
        .where(
          sql`${restaurantOrders.status} NOT IN ('delivered', 'cancelled')`
        )
        .returning({ id: restaurantOrders.id });

      const totalUpdated = groceryResult.length + streetFoodResult.length + restaurantResult.length;
      console.log(`[Admin Bulk Deliver] ${totalUpdated} orders marked as delivered (Grocery: ${groceryResult.length}, Street Food: ${streetFoodResult.length}, Restaurant: ${restaurantResult.length})`);

      res.json({
        message: `${totalUpdated} orders marked as delivered.`,
        counts: {
          grocery: groceryResult.length,
          streetFood: streetFoodResult.length,
          restaurant: restaurantResult.length,
          total: totalUpdated,
        }
      });
    } catch (error: any) {
      console.error("Admin mark-all-delivered error:", error);
      res.status(500).json({ message: error.message || "Error marking orders as delivered" });
    }
  });

  // GET /api/admin/providers — All providers with category
  app.get("/api/admin/providers", isAdminOrManager, async (_req: AuthRequest, res: Response) => {
    try {
      const allProviders = await db.select({
        id: serviceProviders.id,
        userId: serviceProviders.userId,
        businessName: serviceProviders.businessName,
        categoryId: serviceProviders.categoryId,
        address: serviceProviders.address,
        latitude: serviceProviders.latitude,
        longitude: serviceProviders.longitude,
        rating: serviceProviders.rating,
        reviewCount: serviceProviders.reviewCount,
        isVerified: serviceProviders.isVerified,
        isAvailable: serviceProviders.isAvailable,
        createdAt: serviceProviders.createdAt,
        profileImageUrl: serviceProviders.profileImageUrl,
        phone: sql<string | null>`coalesce(${serviceProviders.contactPhone}, ${users.phone})`,
        loginPhone: users.phone,
      }).from(serviceProviders)
        .leftJoin(users, eq(users.id, serviceProviders.userId))
        .orderBy(desc(serviceProviders.createdAt));

      // Get all categories for lookup
      const categories = await db.select().from(serviceCategories);
      const catMap = Object.fromEntries(categories.map(c => [c.id, c.name]));

      const enriched = allProviders.map((p: any) => ({
        ...p,
        categoryName: catMap[p.categoryId] || p.categoryId,
      }));

      res.json(enriched);
    } catch (error: any) {
      console.error("Admin providers error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Set a provider's map location (used for distance & delivery time estimates)
  // Reads the exact position from a pasted Google Maps link; the admin then checks it on the map and saves.
  app.post("/api/admin/maps-link-location", isAdminOrManager, async (req: AuthRequest, res: Response) => {
    try {
      res.json(await locationFromMapsLink(String(req.body?.link || "")));
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Couldn't read that link" });
    }
  });

  app.patch("/api/admin/providers/:id/location", isAdminOrManager, async (req: AuthRequest, res: Response) => {
    try {
      const latitude = Number(req.body.latitude);
      const longitude = Number(req.body.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        return res.status(400).json({ message: "Valid latitude and longitude are required" });
      }
      const [updated] = await db.update(serviceProviders)
        .set({ latitude: latitude.toFixed(8), longitude: longitude.toFixed(8) })
        .where(eq(serviceProviders.id, req.params.id))
        .returning({ id: serviceProviders.id, latitude: serviceProviders.latitude, longitude: serviceProviders.longitude });
      if (!updated) return res.status(404).json({ message: "Provider not found" });
      apiCache.delete('homepage_popular');
      res.json(updated);
    } catch (error: any) {
      console.error("Update provider location error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Change the number to call a provider on (shown in admin, rider and customer screens).
  // Stored on the provider, not the owner's login phone, so the same number may also
  // belong to another account (e.g. the owner's old customer signup).
  app.patch("/api/admin/providers/:id/phone", isAdminOrManager, async (req: AuthRequest, res: Response) => {
    try {
      const phone = String(req.body.phone ?? "").replace(/\D/g, "");
      if (!/^\d{10}$/.test(phone)) {
        return res.status(400).json({ message: "Phone number must be exactly 10 digits" });
      }
      const [updated] = await db.update(serviceProviders)
        .set({ contactPhone: phone })
        .where(eq(serviceProviders.id, req.params.id))
        .returning({ id: serviceProviders.id, contactPhone: serviceProviders.contactPhone });
      if (!updated) return res.status(404).json({ message: "Provider not found" });
      res.json({ id: updated.id, phone: updated.contactPhone });
    } catch (error: any) {
      console.error("Update provider phone error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Temporary Test Endpoint
  app.get("/api/test-abhiruchi", async (_req, res) => {
    try {
      const providers = await db.select().from(serviceProviders).where(ilike(serviceProviders.businessName, '%abhiruchi%'));
      res.json(providers);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // GET /api/admin/users — All users
  app.get("/api/admin/users", isAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const allUsers = await db.select({
        id: users.id,
        username: users.username,
        email: users.email,
        phone: users.phone,
        role: users.role,
        createdAt: users.createdAt,
        businessName: serviceProviders.businessName,
      })
        .from(users)
        .leftJoin(serviceProviders, eq(users.id, serviceProviders.userId))
        .orderBy(desc(users.createdAt));
      res.json(allUsers);
    } catch (error: any) {
      console.error("Admin users error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // DELETE /api/admin/users/:id — Delete a user
  app.delete("/api/admin/users/:id", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.params.id;
      // Delete service provider profile if it exists
      await db.delete(serviceProviders).where(eq(serviceProviders.userId, userId));
      // Delete the user
      await db.delete(users).where(eq(users.id, userId));
      res.json({ success: true, message: "User deleted successfully" });
    } catch (error: any) {
      console.error("Admin delete user error:", error);
      res.status(500).json({ message: "Failed to delete user. They may have active orders or bookings." });
    }
  });

  // POST /api/admin/create-provider — Admin creates a provider account
  app.post("/api/admin/create-provider", isAdminOrManager, async (req: AuthRequest, res: Response) => {
    try {
      const { phone, email, password, businessName, categoryId, address } = req.body;

      if (!phone || !email || !password || !businessName || !categoryId || !address) {
        return res.status(400).json({ message: "All fields are required: phone, email, password, businessName, categoryId, address." });
      }

      // A second grocery shop would clash with G-Mart, so only the admin may add one.
      if (req.user?.role === "manager") {
        const category = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.id, categoryId) });
        if (!category || ["grocery", "delivery-partner"].includes(category.slug)) {
          return res.status(403).json({ message: "Only the admin can add this type." });
        }
      }

      // Check if phone already has 5 accounts (allow up to 5 per phone)
      const phoneCount = await storage.countUsersByPhone(phone);
      if (phoneCount >= 5) {
        return res.status(400).json({ message: "This phone number already has 5 accounts. Cannot create more." });
      }

      // Check if email already has 5 accounts (allow up to 5 per email)
      const emailCount = await storage.countUsersByEmail(email);
      if (emailCount >= 5) {
        return res.status(400).json({ message: "This email already has 5 accounts. Cannot create more." });
      }

      // If email already exists in DB, create a suffixed version to satisfy unique constraint
      let finalEmail = email;
      const existingEmail = await storage.getUserByEmail(email);
      if (existingEmail) {
        const baseEmail = email.replace(/\+\d+@/, '@');
        const [localPart, domain] = baseEmail.split('@');
        for (let i = 2; i <= 6; i++) {
          const candidateEmail = `${localPart}+${i}@${domain}`;
          const taken = await storage.getUserByEmail(candidateEmail);
          if (!taken) {
            finalEmail = candidateEmail;
            break;
          }
        }
      }

      // Create user with role=provider
      const username = phoneCount > 0 ? `provider_${phone}_${Math.random().toString(36).slice(2, 6)}` : `provider_${phone}`;
      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await storage.createUser({
        username,
        email: finalEmail,
        password: hashedPassword,
        role: "provider",
        phone,
      });

      // Create service provider profile
      const provider = await storage.createServiceProvider({
        userId: user.id,
        categoryId,
        businessName,
        address,
        description: "",
      } as any);

      console.log(`[Admin] Created provider account: ${businessName} (${phone})`);
      const { password: _, ...userWithoutPassword } = user;
      res.status(201).json({
        success: true,
        message: `Provider account created for ${businessName}`,
        user: userWithoutPassword,
        provider,
      });
    } catch (error: any) {
      console.error("Admin create provider error:", error);
      res.status(500).json({ message: error.message || "Failed to create provider account." });
    }
  });

  // POST /api/admin/broadcast — Send push notification to audience
  app.post("/api/admin/broadcast", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { audience, title, message } = req.body;
      // Page the app opens when the notification is tapped: an in-app path such as "/?open=shirur-ordering".
      const navigateTo = typeof req.body.navigateTo === "string" && /^\/(?!\/)/.test(req.body.navigateTo) ? req.body.navigateTo : "/";
      // Optional big picture: only our own site's images (e.g. an offer banner).
      const imageUrl = typeof req.body.imageUrl === "string" && /^https:\/\/shirur-express\.onrender\.com\/[^\s]+$/.test(req.body.imageUrl) ? req.body.imageUrl : undefined;

      if (!audience || !title || !message) {
        return res.status(400).json({ message: "audience, title, and message are required." });
      }

      let fcmTokens: string[] = [];

      if (audience === 'all_users' || audience === 'everyone') {
        // All users — collect both fcmToken and fcmTokens arrays
        const userRows = await db.select({ fcmToken: users.fcmToken, fcmTokens: users.fcmTokens }).from(users).where(sql`${users.fcmToken} IS NOT NULL AND ${users.fcmToken} != ''`);
        for (const u of userRows) {
          if (u.fcmTokens && Array.isArray(u.fcmTokens)) {
            fcmTokens.push(...u.fcmTokens);
          } else if (u.fcmToken) {
            fcmTokens.push(u.fcmToken);
          }
        }
      }

      if (audience === 'customers') {
        const rows = await db.select({ fcmToken: users.fcmToken, fcmTokens: users.fcmTokens }).from(users).where(and(eq(users.role, 'customer'), sql`${users.fcmToken} IS NOT NULL AND ${users.fcmToken} != ''`));
        for (const r of rows) {
          if (r.fcmTokens && Array.isArray(r.fcmTokens)) {
            fcmTokens.push(...r.fcmTokens);
          } else if (r.fcmToken) {
            fcmTokens.push(r.fcmToken);
          }
        }
      }

      if (audience === 'providers' || audience === 'everyone') {
        const providerUserIds = await db.select({ userId: serviceProviders.userId }).from(serviceProviders);
        if (providerUserIds.length > 0) {
          const providerUsers = await db.select({ fcmToken: users.fcmToken, fcmTokens: users.fcmTokens }).from(users).where(and(
            inArray(users.id, providerUserIds.map(p => p.userId)),
            sql`${users.fcmToken} IS NOT NULL AND ${users.fcmToken} != ''`
          ));
          for (const u of providerUsers) {
            if (u.fcmTokens && Array.isArray(u.fcmTokens)) {
              fcmTokens.push(...u.fcmTokens);
            } else if (u.fcmToken) {
              fcmTokens.push(u.fcmToken);
            }
          }
        }
      }

      if (audience === 'restaurants') {
        const restaurantCat = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.slug, 'restaurant') });
        if (restaurantCat) {
          const restProviders = await db.select({ userId: serviceProviders.userId }).from(serviceProviders).where(eq(serviceProviders.categoryId, restaurantCat.id));
          if (restProviders.length > 0) {
            const rows = await db.select({ fcmToken: users.fcmToken, fcmTokens: users.fcmTokens }).from(users).where(and(
              inArray(users.id, restProviders.map(p => p.userId)),
              sql`${users.fcmToken} IS NOT NULL AND ${users.fcmToken} != ''`
            ));
            for (const r of rows) {
              if (r.fcmTokens && Array.isArray(r.fcmTokens)) {
                fcmTokens.push(...r.fcmTokens);
              } else if (r.fcmToken) {
                fcmTokens.push(r.fcmToken);
              }
            }
          }
        }
      }

      if (audience === 'street_food') {
        const sfCat = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.slug, 'street_food') });
        if (sfCat) {
          const sfProviders = await db.select({ userId: serviceProviders.userId }).from(serviceProviders).where(eq(serviceProviders.categoryId, sfCat.id));
          if (sfProviders.length > 0) {
            const rows = await db.select({ fcmToken: users.fcmToken, fcmTokens: users.fcmTokens }).from(users).where(and(
              inArray(users.id, sfProviders.map(p => p.userId)),
              sql`${users.fcmToken} IS NOT NULL AND ${users.fcmToken} != ''`
            ));
            for (const r of rows) {
              if (r.fcmTokens && Array.isArray(r.fcmTokens)) {
                fcmTokens.push(...r.fcmTokens);
              } else if (r.fcmToken) {
                fcmTokens.push(r.fcmToken);
              }
            }
          }
        }
      }

      // Remove duplicates
      fcmTokens = Array.from(new Set(fcmTokens));

      if (fcmTokens.length === 0) {
        return res.json({ sent: 0, total: 0, message: "No users with FCM tokens found for this audience." });
      }

      // Send notifications (batch, non-blocking)
      let sentCount = 0;
      let failedCount = 0;
      const results = await Promise.allSettled(
        fcmTokens.map(token =>
          sendPushNotification(token, {
            type: 'ORDER_UPDATE',
            title,
            body: message,
            imageUrl,
            data: {
              type: 'ADMIN_BROADCAST',
              title: title,
              body: message,
              navigateTo,
            }
          })
        )
      );

      results.forEach(r => {
        if (r.status === 'fulfilled' && r.value.success) sentCount++;
        else failedCount++;
      });

      console.log(`[Admin Broadcast] Sent to ${sentCount}/${fcmTokens.length} tokens (${failedCount} failed)`);
      res.json({ sent: sentCount, failed: failedCount, total: fcmTokens.length });
    } catch (error: any) {
      console.error("Admin broadcast error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // =========================================
  // ADMIN: GMart Products CSV Import
  // =========================================
  app.post("/api/admin/import-gmart-products", isAdmin as any, upload.single('csv'), async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "CSV file is required. Upload with field name 'csv'" });
      }

      // Check file type
      if (!req.file.originalname.endsWith('.csv')) {
        return res.status(400).json({ message: "File must be a CSV file" });
      }

      console.log(`[GMart Import] Received file: ${req.file.originalname} (${req.file.size} bytes)`);

      // Convert buffer to string
      const csvContent = req.file.buffer.toString('utf-8');

      // Import products
      const result = await importGmartProducts(csvContent);

      res.json({
        ...result,
        message: `Successfully imported ${result.imported} products from ${result.totalInCSV} CSV rows`
      });

    } catch (error: any) {
      console.error("[GMart Import] Error:", error);
      res.status(500).json({
        success: false,
        message: error.message || "Error importing products"
      });
    }
  });

  // --- POPULAR ITEMS ROUTES ---

  const HOME_ROW_SWAPS = new Map<string, string>([
    // Hotel Saniraje: Mutton Special Thali -> Annapurna Biryani House: Veg Thali
    ["c9i064d3ns0uth0c4rifxp4w", "qt5tdkx73mfb4e2wa9plyds0"],
  ]);

  // Get all popular items (Public)
  app.get("/api/homepage/popular", async (_req: Request, res: Response) => {
    try {
      const data = await getCachedOrFetch('homepage_popular', 2 * 60 * 1000, async () => {
        // Run all DB queries in parallel instead of sequentially
        const [streetFood, streetFoodProviders, restaurants, cakes, menuItems] = await Promise.all([
          storage.getPopularStreetFood(),
          storage.getPopularStreetFoodProviders(),
          storage.getPopularRestaurants(),
          storage.getPopularCakes(),
          storage.getPopularRestaurantMenuItems(),
        ]);
        return { streetFood, streetFoodProviders, restaurants, cakes, menuItems };
      });
      // Same order counters and badges as the category rows.
      await getFoodCollectionItems();
      const withCounter = (item: any) => ({ ...item, ...(dishCounters.get(item.id) || { orderCount: 0, isMostlySelling: false, badge: null }) });
      // The owner's swaps in the first food row: another dish takes this one's place there. The
      // dish stays on its restaurant's menu; if its replacement is off the menu, it just drops out.
      const menuItems = data.menuItems.flatMap((item: any) => {
        const swapId = HOME_ROW_SWAPS.get(item.id);
        if (!swapId) return [item];
        const swap = dishById.get(swapId);
        return swap && !data.menuItems.some((other: any) => other.id === swapId) ? [{ ...swap, showDescription: true }] : [];
      });
      res.json({ ...data, streetFood: data.streetFood.map(withCounter), menuItems: menuItems.map(withCounter) });
    } catch (error: any) {
      console.error("Get popular items error:", error);
      res.status(500).json({ message: error.message || "Error fetching popular items" });
    }
  });

  // --- FOOD COLLECTIONS (time-of-day category feeds on the food home screen) ---

  // Real orders per dish in the rolling last 24 hours. A new order moves the number as soon as
  // it is placed, and it drops off again 24 hours later.
  const getOrdersToday = async (): Promise<Map<string, number>> => {
    const counts = new Map<string, number>();
    try {
      const midnight = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const rows = await db.execute(sql`
        SELECT item->>'menuItemId' AS item_id, SUM((item->>'quantity')::int) AS total
        FROM restaurant_orders, jsonb_array_elements(items) AS item
        WHERE created_at >= ${midnight}::timestamptz AND status NOT IN ('cancelled', 'declined', 'payment_pending')
        GROUP BY 1
        UNION ALL
        SELECT item->>'productId', SUM((item->>'quantity')::int)
        FROM street_food_orders, jsonb_array_elements(items) AS item
        WHERE created_at >= ${midnight}::timestamptz AND status NOT IN ('cancelled', 'declined', 'payment_pending')
        GROUP BY 1
      `);
      for (const row of rows.rows as any[]) {
        if (!row.item_id) continue;
        counts.set(row.item_id, (counts.get(row.item_id) || 0) + Number(row.total));
      }
    } catch (error) {
      console.error("Last-24h order count error:", error instanceof Error ? error.message : String(error));
    }
    return counts;
  };

  // Lookups refreshed with the feed: the counter of every dish, and dishes with a time limit.
  let dishCounters = new Map<string, { orderCount: number; isMostlySelling: boolean; badge: string | null }>();
  // Badge, counter, cut-off and extras of every highlighted dish, for menu pages outside the feeds.
  let dishHighlights: Record<string, any> = {};
  let dishRotation = new Map<string, number>();
  let timeLimitedDishes = new Map<string, { name: string; untilMinute: number }>();
  // Every available dish, including ones in no category row (soups...), for the Local favourites row.
  let dishById = new Map<string, any>();
  // "What Shirur is Ordering": the hand-picked cards of the Café, Biryani and Street Food tabs,
  // and the list lines that matched no dish on the live menus.
  let orderingCards: OrderingCard[] = [];
  let orderingUnmatched: OrderingEntry[] = [];

  // Dishes that are past their daily cut-off (e.g. Idli Wada Mix after 1 PM) are hidden.
  const visibleNow = <T extends { availableUntilMinute?: number | null }>(list: T[]): T[] => {
    const minute = getIstMinutes();
    return list.filter((dish) => dish.availableUntilMinute == null || minute < dish.availableUntilMinute);
  };

  // "Ordered in last 24 hrs" starting figures that stay the same all day (the owner's numbers);
  // every real order placed in the last 24 hours is added on top, one by one.
  const FIXED_ORDER_FIGURES = new Map<string, number>([
    ["zqfthcl79x580jm1zb2ebm62", 35], // Biryani King: Chicken Dum Biryani (Full)
  ]);

  const getFoodCollectionItems = () => getCachedOrFetch('food_collections', 30 * 1000, async () => {
    const [menuItems, streetItems, ordersToday] = await Promise.all([
      storage.getAvailableRestaurantMenuItems(),
      storage.getAvailableStreetFoodItems(),
      getOrdersToday(),
    ]);
    const now = new Date();
    const ordering = matchShirurOrdering([...menuItems, ...streetItems], isNonVegDish);
    orderingCards = ordering.cards;
    orderingUnmatched = ordering.unmatched;
    const pinIndex = new Map<string, number>();
    const dishes = [
      ...menuItems.map((item) => ({ item, itemType: "restaurant" as const })),
      ...streetItems.map((item) => ({ item, itemType: "street_food" as const })),
    ].map(({ item, itemType }) => {
      const index = findPinnedIndex(item);
      const pinned = index >= 0 ? PINNED_DISHES[index] : undefined;
      if (pinned) pinIndex.set(item.id, index);
      const base = {
        id: item.id,
        itemType,
        name: item.name,
        description: pinned?.description || item.description,
        showDescription: Boolean(pinned?.description),
        category: item.category,
        price: item.price,
        imageUrl: item.imageUrl,
        isVeg: !isNonVegDish(item),
        isPopular: item.isPopular,
        providerId: item.providerId,
        provider: {
          id: item.provider.id,
          businessName: item.provider.businessName,
          isAvailable: item.provider.isAvailable,
          latitude: item.provider.latitude,
          longitude: item.provider.longitude,
          rating: item.provider.rating,
        },
      };
      const slugs = getFoodCollectionSlugs(base);
      // Featured breakfast dishes belong in the Breakfast row whatever their menu section says.
      if (pinned?.row === "breakfast" && !slugs.includes("breakfast")) slugs.unshift("breakfast");
      // Orders in the last 24 hours: the figure set for a featured or Local favourites dish (moving
      // a little every few minutes) plus real orders placed through the app. Dishes without a
      // figure show real orders only.
      const realOrders = ordersToday.get(item.id) || 0;
      // The "What Shirur is Ordering" list is the newest figure for a dish, so it comes first.
      const figure = ordering.figures.get(item.id) ?? LOCAL_FAVOURITE_FIGURES.get(item.id) ?? pinned?.figure ?? 0;
      return {
        ...base,
        orderCount: (FIXED_ORDER_FIGURES.get(item.id) ?? liveFigure(item.id, figure, now)) + realOrders,
        isMostlySelling: false,
        badge: null as string | null,
        _realOrders: realOrders,
        _tag: ordering.badges.get(item.id) ?? findSpecialtyTag(base),
        _rotation: rotationRank(item.id, now),
        availableUntilMinute: pinned?.untilMinute ?? null,
        accompaniments: [] as any[],
        _slugs: slugs,
        _extras: (ordering.extras.get(item.id) ?? pinned?.extras) as "pav" | "bread" | RegExp[] | undefined,
        _popularOrder: item.popularOrder || 0,
        _displayOrder: item.provider.displayOrder || 0,
      };
    });

    // "Mostly Selling": every featured dish, plus the 10 dishes with the most real orders in
    // the last 24 hours. Other dishes carry their restaurant's speciality tag, if any.
    const topSellers = dishes
      .filter((dish) => dish._realOrders > 0)
      .sort((a, b) => b._realOrders - a._realOrders)
      .slice(0, 10);
    const topIds = new Set(topSellers.map((dish) => dish.id));
    for (const dish of dishes) {
      dish.isMostlySelling = pinIndex.has(dish.id) || topIds.has(dish.id);
      dish.badge = dish.isMostlySelling ? "Mostly Selling" : dish._tag;
    }

    dishCounters = new Map(dishes.map((dish) => [dish.id, { orderCount: dish.orderCount, isMostlySelling: dish.isMostlySelling, badge: dish.badge }]));
    dishRotation = new Map(dishes.map((dish) => [dish.id, dish._rotation]));
    timeLimitedDishes = new Map(dishes
      .filter((dish) => dish.availableUntilMinute != null)
      .map((dish) => [dish.id, { name: dish.name, untilMinute: dish.availableUntilMinute! }]));

    // Extras offered in a popup when a featured dish is added: plain pav or breads, or extra cheese, from the same restaurant.
    const byProvider = new Map<string, typeof dishes>();
    for (const dish of dishes) {
      if (!byProvider.has(dish.providerId)) byProvider.set(dish.providerId, []);
      byProvider.get(dish.providerId)!.push(dish);
    }
    for (const dish of dishes) {
      if (!dish._extras) continue;
      const menu = (byProvider.get(dish.providerId) || []).filter((other) => other.id !== dish.id && other.itemType === dish.itemType);
      const kind = dish._extras;
      // Extra cheese / cheese slice for the "What Shirur is Ordering" dishes; pav or breads otherwise.
      dish.accompaniments = (Array.isArray(kind) ? pickExtras(kind, menu) : menu.filter((other) => isExtraFor(kind, other.name)))
        // Breads before rice, cheapest first.
        .sort((a, b) => Number(/rice/i.test(a.name)) - Number(/rice/i.test(b.name)) || Number(a.price) - Number(b.price))
        .slice(0, 10)
        .map(({ id, itemType, name, price, imageUrl, isVeg, providerId, provider }) => ({ id, itemType, name, price, imageUrl, isVeg, providerId, provider }));
    }

    dishHighlights = Object.fromEntries(dishes
      .filter((dish) => dish.badge || dish.orderCount > 0 || dish.availableUntilMinute != null)
      .map((dish) => [dish.id, {
        orderCount: dish.orderCount,
        isMostlySelling: dish.isMostlySelling,
        badge: dish.badge,
        availableUntilMinute: dish.availableUntilMinute,
        ...(dish.accompaniments.length ? { accompaniments: dish.accompaniments } : {}),
      }]));

    // Best-first within each restaurant: items marked popular, then the admin-set restaurant order.
    const rank = (n: number) => (n === 0 ? 9999 : n);
    dishes.sort((a, b) =>
      Number(!!b.isPopular) - Number(!!a.isPopular) ||
      rank(a._popularOrder) - rank(b._popularOrder) ||
      rank(a._displayOrder) - rank(b._displayOrder) ||
      Number(b.provider.rating || 0) - Number(a.provider.rating || 0)
    );

    const grouped = new Map<string, any[]>(FOOD_COLLECTIONS.map((c) => [c.slug, []]));
    const byId = new Map<string, any>();
    for (const { _slugs, _extras, _popularOrder, _displayOrder, _realOrders, _tag, _rotation, ...dish } of dishes) {
      byId.set(dish.id, dish);
      // What is on the plate matters most for a thali, so that row shows the menu description.
      for (const slug of _slugs) grouped.get(slug)?.push(slug === "veg-thali" ? { ...dish, showDescription: true } : dish);
    }
    dishById = byId;
    const isOpen = (dish: any) => dish.provider.isAvailable !== false;
    for (const [slug, list] of Array.from(grouped.entries())) {
      // Themed rows (Non-Veg Special, Biryani, cafe sub-categories) lead with each restaurant's
      // most-ordered dishes, then its speciality dishes in the current rotation.
      const themed = slug === "non-veg" || slug === "biryani" || slug.startsWith("cafe-");
      const source = themed ? [...list].sort((a, b) =>
        b.orderCount - a.orderCount ||
        Number(Boolean(b.badge)) - Number(Boolean(a.badge)) ||
        dishRotation.get(a.id)! - dishRotation.get(b.id)!) : list;
      // Mix restaurants into one feed per category, with the prioritized dishes forced to the top.
      const feed = orderFoodCollectionFeed(slug, source);
      // Featured dishes open the row, in the order they are listed.
      const featured = feed
        .filter((dish) => pinIndex.has(dish.id) && isOpen(dish) && PINNED_ROW_SLUGS[PINNED_DISHES[pinIndex.get(dish.id)!].row].includes(slug))
        .sort((a, b) => pinIndex.get(a.id)! - pinIndex.get(b.id)!);
      const featuredIds = new Set(featured.map((dish) => dish.id));
      grouped.set(slug, [...featured, ...feed.filter((dish) => !featuredIds.has(dish.id))]);
    }
    return grouped;
  });

  // Home screen rows: the top of each category feed. The client shows the categories open at the current IST time.
  app.get("/api/food-collections", async (_req: Request, res: Response) => {
    try {
      const grouped = await getFoodCollectionItems();
      const PREVIEW_SIZE = 12;
      const collections = FOOD_COLLECTIONS.map((collection) => {
        const items = visibleNow(grouped.get(collection.slug) || []);
        return {
          ...collection,
          totalItems: items.length,
          restaurantCount: new Set(items.map((item) => item.providerId)).size,
          items: items.filter((item) => item.provider.isAvailable !== false).slice(0, PREVIEW_SIZE),
        };
      });
      res.json(collections);
    } catch (error: any) {
      console.error("Get food collections error:", error);
      res.status(500).json({ message: error.message || "Error fetching food collections" });
    }
  });

  // "View All" master page: the full mixed feed for one category.
  app.get("/api/food-collections/:slug", async (req: Request, res: Response) => {
    try {
      const collection = getFoodCollection(req.params.slug);
      if (!collection) {
        return res.status(404).json({ message: "Collection not found" });
      }
      const grouped = await getFoodCollectionItems();
      res.json({ ...collection, items: visibleNow(grouped.get(collection.slug) || []) });
    } catch (error: any) {
      console.error("Get food collection error:", error);
      res.status(500).json({ message: error.message || "Error fetching food collection" });
    }
  });

  // --- LOCAL FAVOURITES (home screen row with a Veg / Non-Veg switch) ---
  // Hand-picked dishes in a fixed order. Half / Full dishes come as one card whose `variants`
  // list both portions, so the app can ask which one to add.
  app.get("/api/local-favourites", async (_req: Request, res: Response) => {
    try {
      await getFoodCollectionItems();
      const minute = getIstMinutes();
      const build = (list: typeof LOCAL_FAVOURITES.veg) => list.flatMap((fav) => {
        if (fav.fromMinute != null && minute < fav.fromMinute) return [];
        if (fav.untilMinute != null && minute >= fav.untilMinute) return [];
        const portions = fav.ids.map((id) => dishById.get(id)).filter(Boolean);
        if (!portions.length || portions[0].provider.isAvailable === false) return [];
        const [first] = portions.map((dish: any) => (
          { ...dish, description: fav.description || dish.description, showDescription: true }));
        if (portions.length === 1) return [first];
        return [{
          ...first,
          name: withoutPortion(first.name),
          price: Math.min(...portions.map((dish: any) => Number(dish.price))),
          variants: portions.map((dish: any, index: number) => ({
            ...dish,
            label: index === 0 ? "Half" : "Full",
          })),
        }];
      });
      // Cheapest first; a Half / Full dish counts at its half price. Equal prices keep list order.
      const cheapestFirst = (list: any[]) => list.sort((a, b) => Number(a.price) - Number(b.price));
      res.json({
        veg: cheapestFirst(build(LOCAL_FAVOURITES.veg)),
        nonVeg: cheapestFirst(build(LOCAL_FAVOURITES["non-veg"])),
      });
    } catch (error: any) {
      console.error("Get local favourites error:", error);
      res.status(500).json({ message: error.message || "Error fetching local favourites" });
    }
  });

  // --- BANNER INSIGHTS ("What Shirur is Ordering") ---
  // One ranked list per tab: dishes by orders in the last 24 hours, then speciality dishes in
  // the current rotation. Lunch and dinner share one catalog, so "lunch" covers both.
  const INSIGHT_TABS: Record<string, (slug: string) => boolean> = {
    all: () => true,
    breakfast: (slug) => slug === "breakfast",
    lunch: (slug) => slug === "lunch",
    cafe: (slug) => slug === "cafe" || slug.startsWith("cafe-"),
    biryani: (slug) => slug === "biryani",
    "street-food": (slug) => slug === "street-food",
  };
  const INSIGHT_SIZE = 30;

  // Café, Biryani and Street Food show the hand-picked list (server/shirur-ordering.ts), cheapest
  // first. A dish with a picker (Half / Full, pizza size, steam / fried) is one card whose
  // `variants` hold each choice; its price is the cheapest choice.
  const CURATED_TABS = new Set<OrderingTab>(["cafe", "biryani", "street-food"]);

  const getCuratedInsights = (tab: OrderingTab, diet: string) => {
    const open = visibleNow(Array.from(dishById.values()));
    const openById = new Map(open.map((dish) => [dish.id, dish]));
    const cards = orderingCards.filter((card) => card.tab === tab).flatMap((card) => {
      const choices = card.variants
        .map((variant) => ({ variant, dish: openById.get(variant.id) }))
        .filter((choice): choice is { variant: typeof choice.variant; dish: any } => Boolean(choice.dish));
      if (!choices.length) return [];
      const first = choices[0].dish;
      if (first.provider.isAvailable === false) return [];
      if (diet === "veg" && !first.isVeg) return [];
      if (diet === "non-veg" && first.isVeg) return [];
      if (choices.length === 1) return [first];
      return [{
        ...first,
        name: displayName(first.name),
        price: Math.min(...choices.map(({ dish }) => Number(dish.price))),
        choiceTitle: CHOICE_TITLES[card.choice!],
        variants: choices.map(({ variant, dish }) => ({ ...dish, label: variant.label })),
      }];
    });
    // Cheapest first; equal prices keep the most-ordered first.
    return cards.sort((a, b) => Number(a.price) - Number(b.price) || b.orderCount - a.orderCount);
  };

  // Ekadashi: the fasting list, most-ordered first, with today's figures (until 9 pm IST).
  const ekadashiInsights = () => {
    const day = currentUpvasDay();
    if (!day) return [];
    return EKADASHI_ITEMS
      .map(({ id, figure }) => {
        const dish = dishById.get(id);
        // The extra figures were Ekadashi day's counts; other fasting days use real orders.
        const extra = day.key === "ekadashi" ? figure : 0;
        return dish && dish.provider.isAvailable !== false ? { ...dish, orderCount: (dish.orderCount || 0) + extra, badge: day.label } : null;
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.orderCount - a.orderCount);
  };

  const getInsights = async (tab: string, diet: string) => {
    const inTab = INSIGHT_TABS[tab] || INSIGHT_TABS.all;
    const grouped = await getFoodCollectionItems();
    if (tab === "upvas") return diet === "non-veg" ? [] : ekadashiInsights();
    // Today the fasting dishes lead the "All" list.
    if ((tab === "all" || !INSIGHT_TABS[tab]) && isEkadashiLive() && diet !== "non-veg") {
      const fasting = ekadashiInsights();
      const ids = new Set(fasting.map((dish: any) => dish.id));
      const rest = (await getRegularInsights(tab, diet, grouped, inTab)).filter((dish: any) => !ids.has(dish.id));
      return [...fasting, ...rest].slice(0, INSIGHT_SIZE);
    }
    return getRegularInsights(tab, diet, grouped, inTab);
  };

  const getRegularInsights = async (tab: string, diet: string, grouped: Map<string, any[]>, inTab: (slug: string) => boolean) => {
    if (CURATED_TABS.has(tab as OrderingTab) && orderingCards.some((card) => card.tab === tab)) {
      return getCuratedInsights(tab as OrderingTab, diet);
    }
    const seen = new Map<string, any>();
    for (const [slug, list] of Array.from(grouped.entries())) {
      if (!inTab(slug)) continue;
      for (const dish of visibleNow(list)) {
        if (dish.provider.isAvailable === false || seen.has(dish.id)) continue;
        if (diet === "veg" && !dish.isVeg) continue;
        if (diet === "non-veg" && dish.isVeg) continue;
        seen.set(dish.id, dish);
      }
    }
    // Feed order is kept for dishes that tie, so a short tab is padded with its usual leaders.
    const feed = Array.from(seen.values());
    const ordered = feed.filter((dish) => dish.orderCount > 0).sort((a, b) => b.orderCount - a.orderCount);
    const tagged = feed.filter((dish) => dish.orderCount === 0 && dish.badge)
      .sort((a, b) => dishRotation.get(a.id)! - dishRotation.get(b.id)!);
    // Speciality dishes take turns by restaurant so one long menu does not fill the list.
    const perProvider = new Map<string, any[]>();
    for (const dish of tagged) {
      if (!perProvider.has(dish.providerId)) perProvider.set(dish.providerId, []);
      perProvider.get(dish.providerId)!.push(dish);
    }
    const queues = Array.from(perProvider.values());
    const mixed: any[] = [];
    for (let i = 0; mixed.length < INSIGHT_SIZE && queues.some((queue) => i < queue.length); i++) {
      for (const queue of queues) if (i < queue.length) mixed.push(queue[i]);
    }
    const rest = feed.filter((dish) => dish.orderCount === 0 && !dish.badge);
    return [...ordered, ...mixed, ...rest].slice(0, INSIGHT_SIZE);
  };

  app.get("/api/food-insights", async (req: Request, res: Response) => {
    try {
      res.json(await getInsights(String(req.query.tab || "all"), String(req.query.diet || "all")));
    } catch (error: any) {
      console.error("Get food insights error:", error);
      res.status(500).json({ message: error.message || "Error fetching food insights" });
    }
  });

  // Which "What Shirur is Ordering" list lines found their dish on the live menus, to check the
  // list after a menu change. Lines under `unmatched` are not shown in the app.
  app.get("/api/food-insights/check", async (_req: Request, res: Response) => {
    try {
      await getFoodCollectionItems();
      const describe = (entry: OrderingEntry) => ({ tab: entry.tab, restaurant: entry.provider.source, dish: entry.name.source, figure: entry.figure });
      res.json({
        matched: orderingCards.map((card) => ({
          tab: card.tab,
          dishes: card.variants.map((variant) => ({ label: variant.label || undefined, name: dishById.get(variant.id)?.name, restaurant: dishById.get(variant.id)?.provider.businessName, price: dishById.get(variant.id)?.price })),
        })),
        unmatched: orderingUnmatched.map(describe),
      });
    } catch (error: any) {
      console.error("Food insights check error:", error);
      res.status(500).json({ message: error.message || "Error checking food insights list" });
    }
  });

  // Kept for app versions released before /api/food-insights.
  app.get("/api/trending", async (_req: Request, res: Response) => {
    try {
      res.json(await getInsights("all", "all"));
    } catch (error: any) {
      console.error("Get trending error:", error);
      res.status(500).json({ message: error.message || "Error fetching trending items" });
    }
  });

  // Badge, 24-hour counter and add-on extras of highlighted dishes, keyed by dish id. Restaurant
  // and street food menu pages use it to show the same badges as the home screen.
  app.get("/api/dish-highlights", async (_req: Request, res: Response) => {
    try {
      await getFoodCollectionItems();
      res.json(dishHighlights);
    } catch (error: any) {
      console.error("Get dish highlights error:", error);
      res.status(500).json({ message: error.message || "Error fetching dish highlights" });
    }
  });

  // --- RATINGS & REVIEWS ---
  // A customer can rate a restaurant or street food vendor once an order from it has been
  // delivered. One review per customer per provider; posting again replaces it.

  const hasDeliveredOrder = async (userId: string, providerId: string): Promise<boolean> => {
    const rows = await db.execute(sql`
      SELECT 1 FROM restaurant_orders WHERE user_id = ${userId} AND provider_id = ${providerId} AND status = 'delivered'
      UNION ALL
      SELECT 1 FROM street_food_orders WHERE user_id = ${userId} AND provider_id = ${providerId} AND status = 'delivered'
      LIMIT 1
    `);
    return rows.rows.length > 0;
  };

  app.get("/api/providers/:providerId/reviews", async (req: Request, res: Response) => {
    try {
      const list: any[] = await storage.getProviderReviews(req.params.providerId);
      const total = list.reduce((sum: number, review: any) => sum + review.rating, 0);
      res.json({
        averageRating: list.length ? Number((total / list.length).toFixed(1)) : null,
        reviewCount: list.length,
        reviews: list.map((review: any) => ({
          id: review.id,
          rating: review.rating,
          comment: review.comment,
          createdAt: review.createdAt,
          // Usernames can be a phone number or an email; those are never shown.
          userName: /^[a-z][a-z .'-]{1,30}$/i.test(review.user?.username || "") ? review.user.username : "Shirur Express customer",
        })),
      });
    } catch (error: any) {
      console.error("Get reviews error:", error);
      res.status(500).json({ message: error.message || "Error fetching reviews" });
    }
  });

  // Whether the logged-in customer may review this provider, and their current review if any.
  app.get("/api/providers/:providerId/my-review", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const [canReview, review] = await Promise.all([
        hasDeliveredOrder(req.userId!, req.params.providerId),
        storage.getUserReview(req.userId!, req.params.providerId),
      ]);
      res.json({ canReview, review: review ? { rating: review.rating, comment: review.comment } : null });
    } catch (error: any) {
      console.error("Get my review error:", error);
      res.status(500).json({ message: error.message || "Error fetching review" });
    }
  });

  app.post("/api/providers/:providerId/reviews", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z.object({
        rating: z.number().int().min(1).max(5),
        comment: z.string().trim().max(500).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Please give a rating from 1 to 5 stars." });
      }
      const providerId = req.params.providerId;
      if (!(await hasDeliveredOrder(req.userId!, providerId))) {
        return res.status(403).json({ message: "You can rate this place after an order from it is delivered." });
      }
      const review = await storage.saveReview({
        userId: req.userId!,
        providerId,
        rating: parsed.data.rating,
        comment: parsed.data.comment || null,
      });
      // Provider ratings are shown on cached lists and feeds.
      apiCache.clear();
      res.json({ rating: review.rating, comment: review.comment });
    } catch (error: any) {
      console.error("Save review error:", error);
      res.status(500).json({ message: error.message || "Error saving review" });
    }
  });

  // TEMPORARY: Endpoint to update street food images
  app.get("/api/update-street-food-images", async (_req: Request, res: Response) => {
    try {
      const { updateStreetFoodImagesDirectly } = await import("./update_images");
      const result = await updateStreetFoodImagesDirectly();
      res.json(result);
    } catch (error: any) {
      console.error("Error updating images:", error);
      res.status(500).json({ message: error.message || "Error updating images" });
    }
  });

  // Search items for Admin (Admin only)
  app.get("/api/admin/search-items", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { query, type } = req.query;
      if (!query || !type) {
        return res.status(400).json({ message: "Query and type are required" });
      }
      const results = await storage.searchItemsForAdmin(query as string, type as any);
      res.json(results);
    } catch (error: any) {
      console.error("Admin search items error:", error);
      res.status(500).json({ message: error.message || "Error searching items" });
    }
  });

  // Get menus for a specific provider (Admin only)
  app.get("/api/admin/provider-menu/:type/:providerId", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { type, providerId } = req.params;

      let items = [];
      if (type === 'street_food') {
        items = await db.select().from(streetFoodItems).where(eq(streetFoodItems.providerId, providerId));
      } else if (type === 'restaurant') {
        items = await db.select().from(restaurantMenuItems).where(eq(restaurantMenuItems.providerId, providerId));
      } else if (type === 'cake') {
        items = await db.select().from(cakeProducts).where(eq(cakeProducts.providerId, providerId));
      } else {
        return res.status(400).json({ message: "Invalid type provided" });
      }

      res.json(items);
    } catch (error: any) {
      console.error("Fetch provider menu error:", error);
      res.status(500).json({ message: error.message || "Error fetching provider menu" });
    }
  });

  // Toggle popular status (Admin only)
  app.post("/api/admin/toggle-popular", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { type, id, isPopular, popularOrder } = req.body;
      if (!type || !id || isPopular === undefined) {
        return res.status(400).json({ message: "Type, id, and isPopular are required" });
      }
      const updatedItem = await storage.togglePopularStatus(type, id, isPopular, popularOrder);
      res.json(updatedItem);
    } catch (error: any) {
      console.error("Toggle popular status error:", error);
      res.status(500).json({ message: error.message || "Error updating status" });
    }
  });

  // =========================================
  // ADMIN DISPLAY ORDER MANAGEMENT
  // =========================================

  // Get providers in display order for a given category (Admin only)
  app.get("/api/admin/provider-display-order", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { category } = req.query;
      if (!category) {
        return res.status(400).json({ message: "Category slug is required (e.g., restaurants, street-food, cake-shop)" });
      }
      const providers = await storage.getProviderDisplayOrder(category as string);
      res.json(providers);
    } catch (error: any) {
      console.error("Get provider display order error:", error);
      res.status(500).json({ message: error.message || "Error fetching display order" });
    }
  });

  // Bulk update provider display order (Admin only)
  app.put("/api/admin/provider-display-order", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { updates } = req.body;
      if (!updates || !Array.isArray(updates) || updates.length === 0) {
        return res.status(400).json({ message: "updates array is required with [{id, displayOrder}]" });
      }
      // Validate each update
      for (const u of updates) {
        if (!u.id || typeof u.displayOrder !== 'number') {
          return res.status(400).json({ message: "Each update must have 'id' (string) and 'displayOrder' (number)" });
        }
        if (u.rating !== undefined && typeof u.rating !== 'string') {
          return res.status(400).json({ message: "If rating is provided, it must be a string." });
        }
      }
      await storage.bulkUpdateDisplayOrder(updates);
      // Invalidate cache so changes reflect immediately
      apiCache.delete('homepage_popular');
      res.json({ message: `Display order updated for ${updates.length} providers` });
    } catch (error: any) {
      console.error("Update display order error:", error);
      res.status(500).json({ message: error.message || "Error updating display order" });
    }
  });

  // =========================================
  // ADMIN STREET FOOD MANAGEMENT
  // =========================================

  // Helper: resolve real street-food category UUID
  async function getStreetFoodCategoryId(): Promise<string> {
    const cat = await db.query.serviceCategories.findFirst({
      where: eq(serviceCategories.slug, "street-food")
    });
    return cat?.id || "street_food"; // fallback to literal if category missing
  }

  // One-time auto-migration: fix vendors that were created with wrong categoryId AND clean up old vendors
  (async () => {
    try {
      const realId = await getStreetFoodCategoryId();

      // Step 1: Fix wrong categoryId ('street_food' literal → real UUID)
      if (realId !== "street_food") {
        const result = await db.update(serviceProviders)
          .set({ categoryId: realId })
          .where(eq(serviceProviders.categoryId, "street_food"))
          .returning();
        if (result.length > 0) {
          console.log(`[Migration] Fixed categoryId for ${result.length} street food vendor(s): 'street_food' → '${realId}'`);
        }
      }

      // Step 2: Remove old street food vendors not owned by streetfood_admin
      const adminUser = await db.query.users.findFirst({
        where: eq(users.username, "streetfood_admin")
      });

      if (adminUser) {
        // Get all street food vendors NOT owned by the admin
        const oldVendors = await db.query.serviceProviders.findMany({
          where: and(
            eq(serviceProviders.categoryId, realId),
            sql`${serviceProviders.userId} != ${adminUser.id}`
          )
        });

        if (oldVendors.length > 0) {
          console.log(`[Cleanup] Found ${oldVendors.length} old street food vendor(s) not owned by streetfood_admin. Removing...`);
          for (const vendor of oldVendors) {
            // Delete their menu items first
            await db.delete(streetFoodItems).where(eq(streetFoodItems.providerId, vendor.id));
            // Delete the vendor profile
            await db.delete(serviceProviders).where(eq(serviceProviders.id, vendor.id));
            console.log(`[Cleanup] Deleted old vendor: ${vendor.businessName} (${vendor.id})`);
          }
        }
      }
    } catch (err) {
      console.warn("[Migration] Street food migration/cleanup skipped:", err);
    }
  })();

  // Get all street food vendors
  app.get("/api/admin/street-food/vendors", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const categoryId = await getStreetFoodCategoryId();
      const vendors = await db.query.serviceProviders.findMany({
        where: eq(serviceProviders.categoryId, categoryId),
        orderBy: (providers, { desc }) => [desc(providers.createdAt)]
      });
      res.json(vendors);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch vendors" });
    }
  });

  // Create a new street food vendor
  app.post("/api/admin/street-food/vendors", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { name } = req.body;
      if (!name) return res.status(400).json({ message: "Vendor Profile Name is required" });

      // Assign to the admin's userId
      const adminUserId = req.userId;
      if (!adminUserId) return res.status(401).json({ message: "Admin user ID not found" });

      const categoryId = await getStreetFoodCategoryId();

      const [newVendor] = await db.insert(serviceProviders).values({
        userId: adminUserId.toString(),
        categoryId,
        businessName: name,
        address: "Shirur", // Default required field; streetfood_admin sets the real location later
        isVerified: true,
        isAvailable: true,
      }).returning();

      res.status(201).json(newVendor);
    } catch (error: any) {
      console.error("Create street food vendor error:", error);
      res.status(500).json({ message: error.message || "Failed to create vendor" });
    }
  });

  // Get menu for a specific street food vendor
  app.get("/api/admin/street-food/vendors/:id/menu", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const providerId = req.params.id;
      const menu = await db.query.streetFoodItems.findMany({
        where: eq(streetFoodItems.providerId, providerId),
        orderBy: (items, { desc }) => [desc(items.createdAt)]
      });
      res.json(menu);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch menu" });
    }
  });

  app.post("/api/admin/street-food/vendors/:id/menu", isAdmin, upload.single('image'), async (req: AuthRequest, res: Response) => {
    try {
      const providerId = req.params.id;
      const { name, category, price, description, isVeg, imageUrl: bodyImageUrl } = req.body;

      if (!name || !price) {
        return res.status(400).json({ message: "Name and Price are required" });
      }

      let finalImageUrl = bodyImageUrl;

      // Handle file upload
      if (req.file) {
        try {
          const result = await uploadToCloudinary(req.file.buffer);
          finalImageUrl = result;
        } catch (uploadError: any) {
          console.error("Cloudinary upload failed:", uploadError);
          return res.status(500).json({ message: "Image upload failed" });
        }
      }

      const [newItem] = await db.insert(streetFoodItems).values({
        providerId,
        name,
        category: category || "Recommended",
        price: price.toString(),
        description,
        isVeg: isVeg === 'true' || isVeg === true,
        imageUrl: finalImageUrl,
        isAvailable: true,
      }).returning();

      res.status(201).json(newItem);
    } catch (error: any) {
      console.error("Add street food menu item error:", error);
      res.status(500).json({ message: error.message || "Failed to add menu item" });
    }
  });

  // Edit an existing menu item
  app.put("/api/admin/street-food/vendors/:id/menu/:itemId", isAdmin, upload.single('image'), async (req: AuthRequest, res: Response) => {
    try {
      const { itemId } = req.params;
      const { name, category, price, description, isVeg, imageUrl: bodyImageUrl, isAvailable } = req.body;

      // Find original item
      const existingItem = await db.query.streetFoodItems.findFirst({
        where: eq(streetFoodItems.id, itemId)
      });

      if (!existingItem) {
        return res.status(404).json({ message: "Item not found" });
      }

      let finalImageUrl = bodyImageUrl !== undefined ? bodyImageUrl : existingItem.imageUrl;

      // Handle file upload
      if (req.file) {
        try {
          const result = await uploadToCloudinary(req.file.buffer);
          finalImageUrl = result;
        } catch (uploadError: any) {
          console.error("Cloudinary upload failed:", uploadError);
          return res.status(500).json({ message: "Image upload failed" });
        }
      }

      const updateData: any = {};
      if (name !== undefined) updateData.name = name;
      if (category !== undefined) updateData.category = category;
      if (price !== undefined) updateData.price = price.toString();
      if (description !== undefined) updateData.description = description;
      if (isVeg !== undefined) updateData.isVeg = isVeg === 'true' || isVeg === true;
      if (isAvailable !== undefined) updateData.isAvailable = isAvailable === 'true' || isAvailable === true;

      updateData.imageUrl = finalImageUrl;

      const [updatedItem] = await db.update(streetFoodItems)
        .set(updateData)
        .where(eq(streetFoodItems.id, itemId))
        .returning();

      res.json(updatedItem);
    } catch (error: any) {
      console.error("Edit street food menu item error:", error);
      res.status(500).json({ message: error.message || "Failed to edit menu item" });
    }
  });

  // Delete a menu item
  app.delete("/api/admin/street-food/vendors/:id/menu/:itemId", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { itemId } = req.params;
      await db.delete(streetFoodItems).where(eq(streetFoodItems.id, itemId));
      res.json({ success: true, message: "Item deleted successfully" });
    } catch (error: any) {
      console.error("Delete street food menu item error:", error);
      res.status(500).json({ message: error.message || "Failed to delete item" });
    }
  });

  // Edit Vendor Profile details
  app.put("/api/admin/street-food/vendors/:id", isAdmin, upload.single('image'), async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { businessName, isAvailable } = req.body;

      const updateData: any = {};
      if (businessName) updateData.businessName = businessName;
      if (isAvailable !== undefined) updateData.isAvailable = isAvailable === 'true' || isAvailable === true;

      // Location, rating, cost and description are editable only by the streetfood_admin account
      if (req.user?.username === "streetfood_admin") {
        const { address, latitude, longitude, rating, avgCostPerPerson, description } = req.body;
        if (typeof address === "string" && address.trim()) updateData.address = address.trim();
        if (latitude !== undefined && longitude !== undefined) {
          const lat = latitude === "" ? null : Number(latitude);
          const lng = longitude === "" ? null : Number(longitude);
          if (lat === null || lng === null) {
            updateData.latitude = null;
            updateData.longitude = null;
          } else if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
            updateData.latitude = lat.toString();
            updateData.longitude = lng.toString();
          } else {
            return res.status(400).json({ message: "Invalid latitude/longitude" });
          }
        }
        if (rating !== undefined && rating !== "") {
          const r = Number(rating);
          if (!Number.isFinite(r) || r < 0 || r > 5) return res.status(400).json({ message: "Rating must be between 0 and 5" });
          updateData.rating = r.toFixed(2);
        }
        if (avgCostPerPerson !== undefined) {
          if (avgCostPerPerson === "") {
            updateData.avgCostPerPerson = null;
          } else {
            const c = Math.round(Number(avgCostPerPerson));
            if (!Number.isFinite(c) || c < 0 || c > 100000) return res.status(400).json({ message: "Invalid average cost per person" });
            updateData.avgCostPerPerson = c;
          }
        }
        if (typeof description === "string") updateData.description = description.trim() || null;
      }

      if (req.file) {
        try {
          updateData.profileImageUrl = await uploadToCloudinary(req.file.buffer);
        } catch (uploadError: any) {
          return res.status(500).json({ message: "Image upload failed" });
        }
      }

      const [updatedVendor] = await db.update(serviceProviders)
        .set(updateData)
        .where(eq(serviceProviders.id, id))
        .returning();

      res.json(updatedVendor);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to update vendor" });
    }
  });

  // Delete Vendor Profile Details completely
  app.delete("/api/admin/street-food/vendors/:id", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      await storage.deleteStreetFoodVendor(id);
      res.json({ success: true, message: "Vendor and all menu items deleted successfully" });
    } catch (error: any) {
      console.error("Delete street food vendor error:", error);
      res.status(500).json({ message: error.message || "Failed to delete vendor" });
    }
  });

  // Manage Gallery Images for Street Food Vendors
  app.post("/api/admin/street-food/vendors/:id/gallery", isAdmin, upload.single('image'), async (req: AuthRequest, res: Response) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No image provided" });
      const { id } = req.params;

      const vendor = await db.query.serviceProviders.findFirst({
        where: eq(serviceProviders.id, id)
      });
      if (!vendor) return res.status(404).json({ message: "Vendor not found" });

      const imageUrl = await uploadToCloudinary(req.file.buffer);
      const currentGallery = vendor.galleryImages || [];

      const [updatedVendor] = await db.update(serviceProviders)
        .set({ galleryImages: [...currentGallery, imageUrl] })
        .where(eq(serviceProviders.id, id))
        .returning();

      res.status(201).json({ imageUrl, galleryImages: updatedVendor.galleryImages });
    } catch (error: any) {
      console.error("Upload street food gallery error:", error);
      res.status(500).json({ message: error.message || "Failed to upload image" });
    }
  });

  app.delete("/api/admin/street-food/vendors/:id/gallery", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { imageUrl, index } = req.body;
      const { id } = req.params;

      if (!imageUrl && index === undefined) {
        return res.status(400).json({ message: "imageUrl or index is required" });
      }

      const vendor = await db.query.serviceProviders.findFirst({
        where: eq(serviceProviders.id, id)
      });

      if (!vendor) return res.status(404).json({ message: "Vendor not found" });

      let currentGallery = vendor.galleryImages || [];
      let newGallery = [...currentGallery];

      if (index !== undefined && index >= 0 && index < currentGallery.length) {
         newGallery.splice(index, 1);
      } else if (imageUrl) {
         newGallery = currentGallery.filter(url => url !== imageUrl);
      } else {
         return res.status(400).json({ message: "Invalid image identifier provided." });
      }

      const [updatedVendor] = await db.update(serviceProviders)
        .set({ galleryImages: newGallery })
        .where(eq(serviceProviders.id, id))
        .returning();

      res.json({ success: true, galleryImages: updatedVendor.galleryImages });
    } catch (error: any) {
      console.error("Delete street food gallery image error:", error);
      res.status(500).json({ message: error.message || "Failed to delete image" });
    }
  });

  // =========================================
  // ADMIN OFFER MANAGEMENT (For Street Food)
  // =========================================

  // Get offers for a specific vendor (Admin)
  app.get("/api/admin/street-food/vendors/:id/offers", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const offers = await db.query.providerOffers.findMany({
        where: eq(providerOffers.providerId, id),
        orderBy: (offers, { desc }) => [desc(offers.createdAt)]
      });
      res.json(offers);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch offers" });
    }
  });

  // Create offer for a specific vendor (Admin)
  app.post("/api/admin/street-food/vendors/:id/offers", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const data = insertProviderOfferSchema.parse(req.body);
      
      const [newOffer] = await db.insert(providerOffers).values({
        ...data,
        expiryDate: new Date(data.expiryDate),
        providerId: id,
      }).returning();
      
      res.status(201).json(newOffer);
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Failed to create offer" });
    }
  });

  // Update offer for a specific vendor (Admin)
  app.put("/api/admin/street-food/vendors/:id/offers/:offerId", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { offerId } = req.params;
      const data = req.body;
      
      const [updatedOffer] = await db.update(providerOffers)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(providerOffers.id, offerId))
        .returning();
      
      if (!updatedOffer) return res.status(404).json({ message: "Offer not found" });
      res.json(updatedOffer);
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Failed to update offer" });
    }
  });

  // Delete offer for a specific vendor (Admin)
  app.delete("/api/admin/street-food/vendors/:id/offers/:offerId", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { offerId } = req.params;
      await db.delete(providerOffers).where(eq(providerOffers.id, offerId));
      res.json({ success: true, message: "Offer deleted successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to delete offer" });
    }
  });

  // Search products for a vendor (Admin)
  app.get("/api/admin/street-food/vendors/:id/products/search", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { search, limit } = req.query;
      
      const results = await db.query.streetFoodItems.findMany({
        where: and(
          eq(streetFoodItems.providerId, id),
          ilike(streetFoodItems.name, `%${search || ''}%`)
        ),
        limit: limit ? parseInt(limit as string) : 10
      });
      
      res.json(results);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to search products" });
    }
  });

  // Get product categories for a vendor (Admin)
  app.get("/api/admin/street-food/vendors/:id/products/categories", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const items = await db.select({ category: streetFoodItems.category })
        .from(streetFoodItems)
        .where(eq(streetFoodItems.providerId, id));
      
      const categories = Array.from(new Set(items.map(i => i.category).filter(Boolean)));
      res.json(categories);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch categories" });
    }
  });

  // Public: Check if services and grocery are open (for client banners/modals)
  app.get("/api/platform-status", (_req: Request, res: Response) => {
    res.json({
      servicesEnabled,
      groceryEnabled: isGroceryOpen(),
      gmartWithinHours: isWithinGmartHours(),
      gmartMaintenance: isGmartUnderMaintenance(),
      foodPause: { active: isFoodPaused(), until: FOOD_PAUSE_UNTIL.toISOString(), message: FOOD_PAUSE_MESSAGE },
    });
  });

  // Admin: who tried to order food while it was paused
  app.get("/api/admin/food-pause-attempts", isAdmin, (_req: AuthRequest, res: Response) => {
    res.json({ active: isFoodPaused(), until: FOOD_PAUSE_UNTIL.toISOString(), attempts: foodPauseAttempts });
  });

  // Admin: Get platform status
  app.get("/api/admin/platform-status", isAdmin, (_req: AuthRequest, res: Response) => {
    res.json({ servicesEnabled, groceryEnabled });
  });

  // Admin: Toggle platform services
  app.put("/api/admin/platform-status", isAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { servicesEnabled: newStatus, groceryEnabled: newGroceryStatus } = req.body;
      
      if (typeof newStatus === 'boolean') {
        const existing = await db.query.appSettings.findFirst({
          where: eq(appSettings.key, 'services_enabled'),
        });

        if (existing) {
          await db.update(appSettings)
            .set({ value: String(newStatus), updatedAt: new Date() })
            .where(eq(appSettings.key, 'services_enabled'));
        } else {
          await db.insert(appSettings).values({
            key: 'services_enabled',
            value: String(newStatus),
          });
        }
        servicesEnabled = newStatus;
        console.log(`🔄 Platform services toggled: ${newStatus ? 'OPEN ✅' : 'CLOSED 🔴'} by admin ${req.userId}`);
      }

      if (typeof newGroceryStatus === 'boolean') {
        const existingGrocery = await db.query.appSettings.findFirst({
          where: eq(appSettings.key, 'grocery_enabled'),
        });

        if (existingGrocery) {
          await db.update(appSettings)
            .set({ value: String(newGroceryStatus), updatedAt: new Date() })
            .where(eq(appSettings.key, 'grocery_enabled'));
        } else {
          await db.insert(appSettings).values({
            key: 'grocery_enabled',
            value: String(newGroceryStatus),
          });
        }
        groceryEnabled = newGroceryStatus;

        // Also update grocery providers isAvailable
        const category = await db.query.serviceCategories.findFirst({
          where: eq(serviceCategories.slug, 'grocery')
        });
        if (category) {
          await db.update(serviceProviders)
            .set({ isAvailable: newGroceryStatus })
            .where(eq(serviceProviders.categoryId, category.id));
        }

        console.log(`🛒 Grocery service toggled: ${newGroceryStatus ? 'OPEN ✅' : 'CLOSED 🔴'} by admin ${req.userId}`);
      }

      res.json({ 
        servicesEnabled, 
        groceryEnabled, 
        message: 'Status updated successfully' 
      });
    } catch (error: any) {
      console.error("Toggle platform status error:", error);
      res.status(500).json({ message: error.message || "Error toggling platform status" });
    }
  });

  // =========================================
  // PHONE LISTINGS API (Phone Hub Buy/Sell)
  // =========================================

  // PUBLIC: Get all approved phone listings (for Buy Phone catalog)
  app.get("/api/phone-listings/approved", async (req: Request, res: Response) => {
    try {
      const listings = await storage.getApprovedPhoneListings();
      res.json(listings);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // CUSTOMER: Submit a phone for sale
  app.post("/api/phone-listings", isLoggedIn, upload.array("images", 5), async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      
      // Upload images to Cloudinary
      const imageUrls: string[] = [];
      if (req.files && Array.isArray(req.files)) {
        for (const file of req.files) {
          const url = await uploadToCloudinary(file.buffer, "shirur-express/phone-listings");
          imageUrls.push(url);
        }
      }

      // Parse body and add images
      const listingData = {
        ...req.body,
        images: imageUrls.length > 0 ? imageUrls : JSON.parse(req.body.images || "[]"),
      };

      const parsed = insertPhoneListingSchema.safeParse(listingData);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid data", errors: parsed.error.errors });
      }

      const listing = await storage.createPhoneListing({
        ...parsed.data,
        sellerId: userId,
      });

      // Notify admin about new sell request
      notifyAdmin({
        title: "📱 New Phone Sell Request",
        body: `${parsed.data.sellerName} wants to sell ${parsed.data.brand} ${parsed.data.model}`,
        data: { listingId: String(listing.id) },
      });

      res.status(201).json(listing);
    } catch (error: any) {
      console.error("Create phone listing error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // CUSTOMER: Get my phone listings
  app.get("/api/phone-listings/my", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const listings = await storage.getUserPhoneListings(userId);
      res.json(listings);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // CUSTOMER: Delete own pending listing
  app.delete("/api/phone-listings/:id", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const listing = await storage.getPhoneListing(req.params.id);
      if (!listing) return res.status(404).json({ message: "Listing not found" });
      if (listing.sellerId !== userId) return res.status(403).json({ message: "Not authorized" });
      if (listing.status !== "pending") return res.status(400).json({ message: "Can only delete pending listings" });
      
      await storage.deletePhoneListing(req.params.id);
      res.json({ message: "Listing deleted" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // PUBLIC: Get single phone listing details
  app.get("/api/phone-listings/:id", async (req: Request, res: Response) => {
    try {
      const listing = await storage.getPhoneListing(req.params.id);
      if (!listing) return res.status(404).json({ message: "Listing not found" });
      res.json(listing);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Helper to check if user is admin or electrician provider (Phone Hub operator)
  const canManagePhoneListings = async (userId: string) => {
    const user = await storage.getUser(userId);
    if (!user) return false;
    if (user.role === "admin") return true;

    const provider = await storage.getProviderByUserId(userId);
    if (provider && provider.categoryId) {
      const category = await db.query.serviceCategories.findFirst({
        where: eq(serviceCategories.id, provider.categoryId)
      });
      if (category && (category.slug === "electrician" || category.name.toLowerCase().includes("electrician"))) {
        return true;
      }
    }
    return false;
  };

  // ADMIN & ELECTRICIAN: Get all phone listings (all statuses)
  app.get("/api/admin/phone-listings", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const authorized = await canManagePhoneListings(userId);
      if (!authorized) return res.status(403).json({ message: "Not authorized to manage phone listings" });
      
      const status = req.query.status as string | undefined;
      const listings = await storage.getPhoneListings(status);
      res.json(Array.isArray(listings) ? listings : []);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ADMIN & ELECTRICIAN: Update phone listing (approve/reject/set price)
  app.patch("/api/admin/phone-listings/:id", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const authorized = await canManagePhoneListings(userId);
      if (!authorized) return res.status(403).json({ message: "Not authorized to manage phone listings" });
      
      const { status, adminPrice, adminNote } = req.body;
      const updates: any = {};
      if (status) updates.status = status;
      if (adminPrice !== undefined) updates.adminPrice = adminPrice;
      if (adminNote !== undefined) updates.adminNote = adminNote;
      
      const updated = await storage.updatePhoneListing(req.params.id, updates);
      if (!updated) return res.status(404).json({ message: "Listing not found" });

      // Notify seller about status change
      const listing = await storage.getPhoneListing(req.params.id);
      if (listing?.seller) {
        const tokens = listing.seller.fcmTokens || (listing.seller.fcmToken ? [listing.seller.fcmToken] : []);
        if (tokens.length > 0) {
          const statusMsg = status === "approved" 
            ? `Your ${listing.brand} ${listing.model} has been approved! Price: ₹${adminPrice}`
            : status === "rejected"
            ? `Your ${listing.brand} ${listing.model} listing was rejected. ${adminNote || ""}`
            : `Your ${listing.brand} ${listing.model} status updated to: ${status}`;
          
          for (const token of tokens) {
            await sendPushNotification(token, {
              type: "ORDER_UPDATE",
              title: "📱 Phone Listing Update",
              body: statusMsg,
            }).catch(() => {});
          }
        }
      }

      res.json(updated);
    } catch (error: any) {
      console.error("Update phone listing error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // ADMIN & ELECTRICIAN: Delete any phone listing
  app.delete("/api/admin/phone-listings/:id", isLoggedIn, async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.userId!;
      const authorized = await canManagePhoneListings(userId);
      if (!authorized) return res.status(403).json({ message: "Not authorized to manage phone listings" });
      
      await storage.deletePhoneListing(req.params.id);
      res.json({ message: "Listing deleted" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // =========================================
  // AUTO-SEED: Admin Account
  // =========================================
  (async () => {
    try {
      const adminUsername = "main_branch";
      let adminUser = await db.query.users.findFirst({
        where: eq(users.username, adminUsername)
      });
      if (!adminUser) {
        const hashedPassword = await bcrypt.hash("shirur2seva", 10);
        [adminUser] = await db.insert(users).values({
          username: adminUsername,
          email: "admin@shirurexpress.com",
          password: hashedPassword,
          role: "admin",
        }).returning();
        console.log("✅ Admin account created: main_branch");
      } else if (adminUser.role !== "admin") {
        await db.update(users).set({ role: "admin" }).where(eq(users.id, adminUser.id));
        console.log("✅ Admin role granted to: main_branch");
      } else {
        console.log("✅ Admin account ready: main_branch");
      }

      // Auto-seed Street Food Admin Account
      const streetfoodAdminUsername = "streetfood_admin";
      let streetfoodAdmin = await db.query.users.findFirst({
        where: eq(users.username, streetfoodAdminUsername)
      });
      if (!streetfoodAdmin) {
        const sfHashedPassword = await bcrypt.hash("street123", 10);
        [streetfoodAdmin] = await db.insert(users).values({
          username: streetfoodAdminUsername,
          email: "streetfood@shirurexpress.com",
          password: sfHashedPassword,
          role: "admin", // Using 'admin' role, but we will check username/specific permissions later if needed
        }).returning();
        console.log("✅ Streetfood Admin account created: streetfood_admin");
      } else if (streetfoodAdmin.role !== "admin") {
        await db.update(users).set({ role: "admin" }).where(eq(users.id, streetfoodAdmin.id));
        console.log("✅ Admin role granted to: streetfood_admin");
      } else {
        console.log("✅ Streetfood Admin account ready: streetfood_admin");
      }
    } catch (e: any) {
      console.error("⚠️ Admin seed error:", e.message);
    }
  })();

  // =========================================
  // QR WALK-IN ORDERS (No auth required for customers)
  // =========================================

  // Create a QR walk-in order (no login needed)
  app.post("/api/qr-orders", async (req: Request, res: Response) => {
    try {
      // Platform kill switch
      if (!servicesEnabled) {
        return res.status(503).json({ message: "Services are currently closed. Please try again during business hours." });
      }

      const orderData = insertQrOrderSchema.parse(req.body);

      // Generate daily token number
      const todayCount = await storage.getTodayQrOrderCount(orderData.providerId);
      const tokenNumber = todayCount + 1;

      const order = await storage.createQrOrder({
        ...orderData,
        tokenNumber,
      });

      console.log(`[QR Order] Token #${String(tokenNumber).padStart(3, '0')} created for provider ${orderData.providerId}`);

      // Send push notification to provider
      try {
        const provider = await storage.getServiceProvider(orderData.providerId);
        if (provider && provider.user) {
          const allTokens: string[] = [];
          if (provider.user.fcmTokens && Array.isArray(provider.user.fcmTokens)) {
            allTokens.push(...provider.user.fcmTokens);
          } else if (provider.user.fcmToken) {
            allTokens.push(provider.user.fcmToken);
          }
          const uniqueTokens = Array.from(new Set(allTokens));
          const orderItems = Array.isArray(order.items) ? order.items : [];
          const itemsSummary = orderItems.slice(0, 3).map((i: any) => `${i.quantity}x ${i.name}`).join(', ') + (orderItems.length > 3 ? ` +${orderItems.length - 3} more` : '');

          for (const deviceToken of uniqueTokens) {
            await sendPushNotification(deviceToken, {
              type: 'ORDER_REQUEST',
              title: `🪑 Walk-in Order — Token #${String(tokenNumber).padStart(3, '0')} • ₹${(order as any).totalAmount}`,
              body: `${orderData.customerName ? `👤 ${orderData.customerName}` : '👤 Walk-in'}${orderData.tableNumber ? ` • 🪑 Table ${orderData.tableNumber}` : ''} • 🛒 ${itemsSummary || 'New order'}`,
              data: {
                orderId: order.id,
                orderType: 'qr_walkin',
                customerName: orderData.customerName || 'Walk-in Customer',
                customerPhone: orderData.customerPhone || 'N/A',
                amount: (order as any).totalAmount?.toString() || '0',
                itemsSummary: itemsSummary || 'Walk-in order',
                tokenNumber: String(tokenNumber),
                navigateTo: '/provider/dashboard'
              }
            });
          }
          console.log(`[FCM] QR Order notification sent to ${provider.businessName}`);
        }
      } catch (fcmError) {
        console.error('[FCM Error] QR Order notification failed (non-critical):', fcmError);
      }

      // Also notify admin
      try {
        const prov = await storage.getServiceProvider(orderData.providerId);
        await notifyAdmin({
          title: `🪑 Walk-in Order — Token #${String(tokenNumber).padStart(3, '0')} • ₹${(order as any).totalAmount}`,
          body: `Provider: ${prov?.businessName || 'Unknown'} • ${orderData.customerName || 'Walk-in'}${orderData.tableNumber ? ` • Table ${orderData.tableNumber}` : ''}`,
          data: {
            orderId: order.id,
            orderType: 'qr_walkin',
            tokenNumber: String(tokenNumber),
          }
        });
      } catch (adminErr) {
        console.error('[Admin Notify Error] QR order admin notification failed:', adminErr);
      }

      res.status(201).json(order);
    } catch (error: any) {
      console.error("Create QR order error:", error);
      res.status(400).json({ message: error.message || "Error creating walk-in order" });
    }
  });

  // Get QR order status (no auth — for customer confirmation screen)
  app.get("/api/qr-orders/:id", async (req: Request, res: Response) => {
    try {
      const order = await storage.getQrOrder(req.params.id);
      if (!order) {
        return res.status(404).json({ message: "Order not found" });
      }
      res.json(order);
    } catch (error: any) {
      console.error("Get QR order error:", error);
      res.status(500).json({ message: error.message || "Error fetching order" });
    }
  });

  // Provider: Get all QR orders
  app.get("/api/provider/qr-orders", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const orders = await storage.getQrOrdersByProvider(providerId);
      res.json(orders);
    } catch (error: any) {
      console.error("Get provider QR orders error:", error);
      res.status(500).json({ message: error.message || "Error fetching QR orders" });
    }
  });

  // Provider: Update QR order status
  app.patch("/api/provider/qr-orders/:id/status", isProvider, async (req: CustomRequest, res: Response) => {
    try {
      const providerId = req.provider!.id;
      const { id } = req.params;
      const { status } = req.body;

      // Verify order belongs to this provider
      const order = await storage.getQrOrder(id);
      if (!order || order.providerId !== providerId) {
        return res.status(404).json({ message: "Order not found or access denied" });
      }

      const updatedOrder = await storage.updateQrOrderStatus(id, status);
      res.json(updatedOrder);
    } catch (error: any) {
      console.error("Update QR order status error:", error);
      res.status(500).json({ message: error.message || "Error updating order status" });
    }
  });

    // Register User Analytics & Behavior Routes
  registerAnalyticsRoutes(app, isAdmin);
  registerBillRoutes(app);
  registerSettlementRoutes(app, { isAdmin, isDeliveryPartner });
  registerReviewPromptRoutes(app, isLoggedIn as any);
  registerSnapShareRoutes(app, isLoggedIn as any);
  registerCouponRoutes(app, isLoggedIn, isAdmin);
  registerCoinRoutes(app, isLoggedIn);
  registerGmartAiRoutes(app, { isGroceryEnabled: isGroceryOpen });

  return httpServer;
}
