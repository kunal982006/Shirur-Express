// server/storage.ts (UPDATED FOR ELECTRICIAN FLOW)

import { groceryStage } from "@shared/grocery-status";
import {
  users,
  serviceProviders,
  serviceCategories,
  serviceProblems,
  cakeProducts,
  groceryProducts,
  rentalProperties,
  bookings,
  groceryOrders,
  reviews,
  streetFoodItems,
  restaurantMenuItems,

  invoices, // NAYA IMPORT
  type User,
  type InsertUser,
  type ServiceProvider,
  type InsertServiceProvider,
  type Booking,
  type InsertBooking,
  type GroceryOrder,
  type InsertGroceryOrder,
  type RentalProperty,
  type InsertRentalProperty,
  type ServiceCategory,
  type ServiceProblem,
  type CakeProduct,
  type GroceryProduct,
  type Review,
  type StreetFoodItem,
  type InsertStreetFoodItem,
  type RestaurantMenuItem,

  type Invoice,
  type InsertInvoice, // NAYE TYPES
  serviceTemplates,
  type ServiceTemplate,
  type InsertServiceTemplate,
  serviceOfferings,
  type ServiceOffering,
  type InsertServiceOffering,
  insertServiceOfferingSchema,
  streetFoodOrders,
  type StreetFoodOrder,
  type InsertStreetFoodOrder,
  restaurantOrders,
  type RestaurantOrder,
  type InsertRestaurantOrder,
  providerOffers,
  type ProviderOffer,
  type InsertProviderOffer,
  // DELIVERY PARTNER IMPORTS
  deliveryPartners,
  type DeliveryPartner,
  type InsertDeliveryPartner,
  // QR WALK-IN ORDERS
  qrOrders,
  type QrOrder,
  type InsertQrOrder,
  // PHONE LISTINGS
  phoneListings,
  type PhoneListing,
  type InsertPhoneListing,
} from "@shared/schema";
import { finishBilledBooking } from "./booking-bill";
import { db } from "./db";
import { eq, ne, and, sql, desc, asc, gt, lt, gte, lte, or, ilike } from "drizzle-orm";
// NAYE IMPORTS
import { sendPushNotification } from "./firebase";
import { razorpayInstance } from "./razorpay-client";
import { defaultFoodImage } from "./default-food-image";

/** A shop's old screen must not bring back an order that was cancelled a moment ago. */
const notCancelled = (status: any) => sql`coalesce(${status}, '') not in ('cancelled', 'declined')`;

export interface IStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  countUsersByPhone(phone: string): Promise<number>;
  countUsersByEmail(email: string): Promise<number>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<InsertUser>): Promise<User>;
  deleteUser(id: string): Promise<void>;
  deleteUser(id: string): Promise<void>;
  updateStripeCustomerId(userId: string, customerId: string): Promise<User>;
  updateUserStripeInfo(
    userId: string,
    info: { customerId: string; subscriptionId: string },
  ): Promise<User>;
  updateUserFcmToken(userId: string, token: string): Promise<User>;
  // Service provider operations
  getServiceProviders(
    categorySlug?: string,
    latitude?: number,
    longitude?: number,
    radius?: number,
  ): Promise<(ServiceProvider & { user: User; category: ServiceCategory })[]>;
  getServiceProvider(id: string): Promise<
    | (ServiceProvider & {
      user: User;
      category: ServiceCategory;
      galleryImages?: string[];
    })
    | undefined
  >;
  getProviderByUserId(userId: string): Promise<ServiceProvider | undefined>;
  createServiceProvider(
    provider: InsertServiceProvider & { userId: string; categoryId: string },
  ): Promise<ServiceProvider>;
  updateServiceProvider(
    providerId: string,
    updates: Partial<
      InsertServiceProvider & {
        profileImageUrl?: string;
        galleryImages?: string[];
        isAvailable?: boolean;
      }
    >,
  ): Promise<ServiceProvider | undefined>;
  updateProviderRating(
    providerId: string,
    newRating: number,
    reviewCount: number,
  ): Promise<ServiceProvider>;
  // Service categories
  getServiceCategories(): Promise<ServiceCategory[]>;
  getServiceCategory(slug: string): Promise<ServiceCategory | undefined>;
  // Service problems
  getServiceProblems(
    categoryId: string,
    parentId?: string,
  ): Promise<ServiceProblem[]>;
  // Other services...
  getServiceTemplates(categorySlug: string): Promise<ServiceTemplate[]>;
  bulkUpdateServiceOfferings(
    providerId: string,
    offerings: InsertServiceOffering[]
  ): Promise<ServiceOffering[]>;
  getServiceOfferings(providerId: string): Promise<ServiceOffering[]>;

  getCakeProducts(providerId: string): Promise<CakeProduct[]>;
  getGroceryProducts(
    providerId?: string,
    search?: string,
  ): Promise<GroceryProduct[]>;
  getGroceryProduct(id: string): Promise<GroceryProduct | undefined>;
  getRentalProperties(
    filters: any,
  ): Promise<(RentalProperty & { owner: User })[]>;
  getProviderRentalProperties(ownerId: string): Promise<RentalProperty[]>;
  getRentalProperty(
    id: string,
  ): Promise<(RentalProperty & { owner: User }) | undefined>;
  createRentalProperty(
    property: InsertRentalProperty & { ownerId: string },
  ): Promise<RentalProperty>;
  updateRentalProperty(
    id: string,
    updates: Partial<InsertRentalProperty> & { status?: string },
  ): Promise<RentalProperty | undefined>;
  deleteRentalProperty(id: string): Promise<void>;
  auditRentalProperties(): Promise<RentalProperty[]>;

  // Bookings (UPDATED INTERFACE)
  createBooking(
    booking: InsertBooking & { userId: string; providerId?: string | null },
  ): Promise<Booking>;
  getBooking(
    id: string,
  ): Promise<
    | (Booking & { user: User; provider?: ServiceProvider; invoice?: Invoice })
    | undefined
  >; // Updated
  updateBookingStatus(
    id: string,
    status: string,
    providerId?: string,
  ): Promise<Booking & { provider?: ServiceProvider; user: User }>; // Updated
  getUserBookings(
    userId: string,
  ): Promise<(Booking & { provider?: ServiceProvider; invoice?: Invoice })[]>; // Updated
  getProviderBookings(
    providerId: string,
  ): Promise<(Booking & { user: User; invoice?: Invoice })[]>; // Updated

  // --- NAYE BOOKING FUNCTIONS ---
  markBookingJobDone(
    bookingId: string,
    providerId: string,
  ): Promise<Booking>;
  createInvoiceForBooking(data: InsertInvoice): Promise<Invoice>;

  // --- NAYE INVOICE/PAYMENT FUNCTIONS ---
  getInvoice(id: string): Promise<Invoice | undefined>;
  createPaymentOrderForInvoice(
    invoiceId: string,
    userId: string,
  ): Promise<{
    razorpayOrderId: string;
    amount: number;
    currency: string;
    invoice: Invoice;
  }>;
  verifyInvoicePayment(
    invoiceId: string,
    rzpPaymentId: string,
    rzpOrderId: string,
    rzpSignature: string,
  ): Promise<Invoice>;

  // Orders
  createGroceryOrder(
    order: InsertGroceryOrder & { userId: string },
  ): Promise<GroceryOrder>;
  getGroceryOrder(id: string): Promise<GroceryOrder | undefined>;
  updateOrderPaymentId(
    orderId: string,
    paymentIntentId: string,
  ): Promise<GroceryOrder>;
  updateOrderWithRazorpayOrderId(
    orderId: string,
    razorpayOrderId: string,
    orderType?: 'grocery' | 'street_food' | 'restaurant',
  ): Promise<GroceryOrder | StreetFoodOrder | RestaurantOrder | undefined>;

  updateGroceryOrderRazorpayId(orderId: string, razorpayOrderId: string): Promise<GroceryOrder>;
  updateStreetFoodOrderRazorpayId(orderId: string, razorpayOrderId: string): Promise<StreetFoodOrder>;
  updateRestaurantOrderRazorpayId(orderId: string, razorpayOrderId: string): Promise<RestaurantOrder>;
  updateGroceryOrderStatus(id: string, status: string, razorpayPaymentId?: string, razorpayOrderId?: string): Promise<GroceryOrder>;
  verifyAndUpdateOrderPayment(
    orderId: string,
    rzpPaymentId: string,
    rzpSignature: string,
    orderType?: 'grocery' | 'street_food' | 'restaurant',
  ): Promise<GroceryOrder | StreetFoodOrder | RestaurantOrder | undefined>;

  // Reviews
  createReview(review: {
    userId: string;
    providerId: string;
    bookingId?: string;
    rating: number;
    comment?: string;
  }): Promise<Review>;
  getProviderReviews(providerId: string): Promise<(Review & { user: User })[]>;
  getUserReview(userId: string, providerId: string): Promise<Review | undefined>;
  saveReview(review: { userId: string; providerId: string; rating: number; comment: string | null }): Promise<Review>;
  // Menu items
  getStreetFoodItems(
    providerId?: string,
    search?: string,
  ): Promise<StreetFoodItem[]>;
  getRestaurantMenuItems(providerId?: string): Promise<RestaurantMenuItem[]>;
  // Table bookings
  // Restaurant Orders
  createRestaurantOrder(order: InsertRestaurantOrder & { userId: string }): Promise<RestaurantOrder>;
  getRestaurantOrder(id: string): Promise<RestaurantOrder | undefined>;
  getRestaurantOrders(providerId: string): Promise<RestaurantOrder[]>;
  getRiderOrders(riderId?: string): Promise<RestaurantOrder[]>;
  updateRestaurantOrderStatus(id: string, status: string, riderId?: string | null, razorpayPaymentId?: string, razorpayOrderId?: string): Promise<RestaurantOrder>;
  // Menu Management
  createMenuItem(
    itemData: any,
    providerId: string,
    categorySlug: string,
  ): Promise<any>;
  updateMenuItem(
    itemId: string,
    providerId: string,
    categorySlug: string,
    updates: any,
  ): Promise<any | null>;
  deleteMenuItem(
    itemId: string,
    providerId: string,
    categorySlug: string,
  ): Promise<{ id: string } | null>;
  getProviderMenuItems(
    providerId: string,
    categorySlug: string,
  ): Promise<any[]>;
  bulkAdjustMenuItemPrices(
    providerId: string,
    categorySlug: string,
    options: {
      categoryFilter?: string;
      mode: 'percentage' | 'fixed';
      value: number;
      roundToNearest?: number;
    }
  ): Promise<{ updatedCount: number; updatedItems: any[] }>;
  adminUpdateMenuItemPrice(
    itemId: string,
    categorySlug: string,
    price: string,
  ): Promise<any | null>;

  // Street Food Orders
  createStreetFoodOrder(order: InsertStreetFoodOrder & { userId: string }): Promise<StreetFoodOrder>;
  getStreetFoodOrder(id: string): Promise<StreetFoodOrder | undefined>;
  getRunnerOrders(runnerId?: string): Promise<StreetFoodOrder[]>;
  getAllStreetFoodOrders(): Promise<StreetFoodOrder[]>;
  updateStreetFoodOrderStatus(id: string, status: string, razorpayPaymentId?: string, razorpayOrderId?: string): Promise<StreetFoodOrder>;
  createStreetFoodVendor(vendor: InsertServiceProvider & { userId: string; categoryId: string }): Promise<ServiceProvider>;
  deleteStreetFoodVendor(id: string): Promise<void>;
  createStreetFoodItem(item: InsertStreetFoodItem): Promise<StreetFoodItem>;
  deleteStreetFoodItem(id: string): Promise<void>;
  updateStreetFoodItem(id: string, updates: Partial<InsertStreetFoodItem>): Promise<StreetFoodItem | undefined>;

  // Grocery Order Methods
  getGroceryOrdersByUser(userId: string): Promise<GroceryOrder[]>;
  getGroceryOrdersByProvider(providerId: string): Promise<GroceryOrder[]>;
  updateGroceryOrderStatusByProvider(orderId: string, providerId: string, status: string): Promise<GroceryOrder>;

  // Delivery Partner Operations
  getDeliveryPartnerByUserId(userId: string): Promise<DeliveryPartner | undefined>;
  createDeliveryPartner(partner: InsertDeliveryPartner & { userId: string }): Promise<DeliveryPartner>;
  updateDeliveryPartnerStatus(partnerId: string, isOnline: boolean): Promise<DeliveryPartner>;
  updateDeliveryPartnerLocation(partnerId: string, latitude: string, longitude: string): Promise<DeliveryPartner>;

  // Rider Order Operations (supports both restaurant and grocery orders)
  getAllAvailableOrdersForRider(): Promise<any[]>; // Returns combined orders
  getAllRiderOrders(riderId: string): Promise<any[]>; // Returns rider's orders from all types
  getAvailableOrdersForRider(): Promise<RestaurantOrder[]>;
  getRiderOrders(riderId: string): Promise<RestaurantOrder[]>;
  getAvailableGroceryOrdersForRider(): Promise<GroceryOrder[]>;
  getRiderGroceryOrders(riderId: string): Promise<GroceryOrder[]>;
  getRestaurantOrdersByUserId(userId: string): Promise<any[]>;
  getRestaurantOrdersByProviderId(providerId: string): Promise<RestaurantOrder[]>;
  updateProviderOrderStatus(orderId: string, providerId: string, status: string): Promise<RestaurantOrder>;
  acceptOrderAsRider(orderId: string, riderId: string): Promise<RestaurantOrder>;
  acceptGroceryOrderAsRider(orderId: string, riderId: string): Promise<GroceryOrder>;
  updateOrderStatus(orderId: string, riderId: string, status: string): Promise<RestaurantOrder>;
  updateGroceryOrderStatusByRider(orderId: string, riderId: string, status: string): Promise<GroceryOrder>;
  markOrderPickedUp(orderId: string, riderId: string): Promise<{ order: RestaurantOrder; otp: string }>;
  markGroceryOrderPickedUp(orderId: string, riderId: string): Promise<{ order: GroceryOrder; otp: string }>;
  verifyDeliveryOtp(orderId: string, riderId: string, otp: string): Promise<RestaurantOrder>;
  verifyGroceryDeliveryOtp(orderId: string, riderId: string, otp: string): Promise<GroceryOrder>;
  markOrderDelivered(orderId: string, riderId: string): Promise<RestaurantOrder>;
  markGroceryOrderDelivered(orderId: string, riderId: string): Promise<GroceryOrder>;
  markStreetFoodOrderDelivered(orderId: string, riderId: string): Promise<StreetFoodOrder>;
  getOrderTrackingInfo(orderId: string, userId: string): Promise<any>;
  markOrderReadyForPickup(orderId: string, providerId: string): Promise<RestaurantOrder>;

  // POPULAR ITEMS MANAGEMENT
  togglePopularStatus(type: 'street_food' | 'street_food_vendor' | 'restaurant' | 'cake', id: string, isPopular: boolean, popularOrder?: number): Promise<any>;
  getPopularStreetFood(): Promise<StreetFoodItem[]>;
  getPopularStreetFoodProviders(): Promise<ServiceProvider[]>;
  getPopularRestaurants(): Promise<ServiceProvider[]>;
  getPopularCakes(): Promise<CakeProduct[]>;
  searchItemsForAdmin(query: string, type: 'street_food' | 'street_food_vendor' | 'restaurant' | 'cake'): Promise<any[]>;
  searchGlobal(query: string): Promise<{
    services: any[];
    restaurants: any[];
    streetFood: any[];
    menuItems: any[];
    cakes: any[];
    grocery: any[];
    rentals: any[];
    didYouMean: string | null;
  }>;
  searchSuggestions(query: string): Promise<{ suggestions: string[]; didYouMean: string | null }>;
  getPopularRestaurantMenuItems(): Promise<(RestaurantMenuItem & { provider: ServiceProvider })[]>;
  getAvailableRestaurantMenuItems(): Promise<(RestaurantMenuItem & { provider: ServiceProvider })[]>;
  getAvailableStreetFoodItems(): Promise<(StreetFoodItem & { provider: ServiceProvider })[]>;

  // DISPLAY ORDER MANAGEMENT
  getProviderDisplayOrder(categorySlug: string): Promise<ServiceProvider[]>;
  bulkUpdateDisplayOrder(updates: { id: string; displayOrder: number }[]): Promise<void>;

  // QR WALK-IN ORDERS
  createQrOrder(order: InsertQrOrder & { tokenNumber: number }): Promise<QrOrder>;
  getQrOrder(id: string): Promise<QrOrder | undefined>;
  getQrOrdersByProvider(providerId: string): Promise<QrOrder[]>;
  updateQrOrderStatus(id: string, status: string): Promise<QrOrder>;
  getTodayQrOrderCount(providerId: string): Promise<number>;

  // PHONE LISTINGS (Phone Hub Buy/Sell)
  createPhoneListing(listing: InsertPhoneListing & { sellerId: string }): Promise<PhoneListing>;
  getPhoneListing(id: string): Promise<(PhoneListing & { seller: User }) | undefined>;
  getPhoneListings(status?: string): Promise<(PhoneListing & { seller: User })[]>;
  getApprovedPhoneListings(): Promise<PhoneListing[]>;
  getUserPhoneListings(userId: string): Promise<PhoneListing[]>;
  updatePhoneListing(id: string, updates: Partial<PhoneListing>): Promise<PhoneListing | undefined>;
  deletePhoneListing(id: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  // ... existing methods ...
  // ... I need to be careful with replace_file_content not to delete the whole class.
  // The interface update is lines ~266.
  // The implementation update is lines ~1281.
  // I will do two separate Replace calls or one MULTI replace.

  updateStripeCustomerId(userId: string, customerId: string): Promise<User> {
    throw new Error("Method not implemented.");
  }
  updateUserStripeInfo(userId: string, info: { customerId: string; subscriptionId: string; }): Promise<User> {
    throw new Error("Method not implemented.");
  }
  // --- User Operations (No Change) ---
  async getUser(id: string): Promise<User | undefined> {
    return db.query.users.findFirst({ where: eq(users.id, id) });
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return db.query.users.findFirst({ where: eq(users.username, username) });
  }

  async getUserByPhone(phone: string): Promise<User | undefined> {
    return db.query.users.findFirst({ where: eq(users.phone, phone) });
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return db.query.users.findFirst({ where: eq(users.email, email) });
  }

  async countUsersByPhone(phone: string): Promise<number> {
    const result = await db.select({ count: sql<number>`count(*)` }).from(users).where(eq(users.phone, phone));
    return Number(result[0]?.count || 0);
  }

  async countUsersByEmail(email: string): Promise<number> {
    // Count exact match + any suffixed variants (e.g. user@email.com, user+2@email.com, etc.)
    const baseEmail = email.replace(/\+\d+@/, '@'); // Normalize to base email
    const result = await db.select({ count: sql<number>`count(*)` }).from(users).where(
      or(
        eq(users.email, baseEmail),
        sql`${users.email} LIKE ${baseEmail.replace('@', '+%@')}`
      )
    );
    return Number(result[0]?.count || 0);
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async updateUser(id: string, updates: Partial<InsertUser>): Promise<User> {
    const [updatedUser] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, id))
      .returning();

    if (!updatedUser) {
      throw new Error(`User with id ${id} not found`);
    }
    return updatedUser;
  }

  async deleteUser(id: string): Promise<void> {
    await db.transaction(async (tx) => {
      // 1. Check if user is a service provider and delete associated records
      const provider = await tx.query.serviceProviders.findFirst({
        where: eq(serviceProviders.userId, id),
      });

      if (provider) {
        // Delete provider's specific offerings
        await tx.delete(serviceOfferings).where(eq(serviceOfferings.providerId, provider.id));
        await tx.delete(cakeProducts).where(eq(cakeProducts.providerId, provider.id));
        await tx.delete(groceryProducts).where(eq(groceryProducts.providerId, provider.id));
        await tx.delete(streetFoodItems).where(eq(streetFoodItems.providerId, provider.id));
        await tx.delete(restaurantMenuItems).where(eq(restaurantMenuItems.providerId, provider.id));
        await tx.delete(providerOffers).where(eq(providerOffers.providerId, provider.id));

        // Delete orders meant for this provider
        await tx.delete(restaurantOrders).where(eq(restaurantOrders.providerId, provider.id));
        await tx.delete(streetFoodOrders).where(eq(streetFoodOrders.providerId, provider.id));
        await tx.delete(groceryOrders).where(eq(groceryOrders.providerId, provider.id));

        // Delete provider profile
        await tx.delete(serviceProviders).where(eq(serviceProviders.id, provider.id));
      }

      // 2. Delete Delivery Partner Profile if exists
      await tx.delete(deliveryPartners).where(eq(deliveryPartners.userId, id));

      // 3. Delete user's own orders/bookings/invoices/reviews
      await tx.delete(invoices).where(eq(invoices.userId, id));
      await tx.delete(bookings).where(eq(bookings.userId, id));
      await tx.delete(restaurantOrders).where(eq(restaurantOrders.userId, id));
      await tx.delete(streetFoodOrders).where(eq(streetFoodOrders.userId, id));
      await tx.delete(groceryOrders).where(eq(groceryOrders.userId, id));
      await tx.delete(reviews).where(eq(reviews.userId, id));
      await tx.delete(rentalProperties).where(eq(rentalProperties.ownerId, id));

      // 4. Finally delete the User record
      await tx.delete(users).where(eq(users.id, id));
    });
  }

  async updateUserFcmToken(userId: string, token: string): Promise<User> {
    // First, get the user's existing tokens
    const existingUser = await db.query.users.findFirst({
      where: eq(users.id, userId),
    });

    let tokenList: string[] = [];
    if (existingUser?.fcmTokens && Array.isArray(existingUser.fcmTokens)) {
      tokenList = existingUser.fcmTokens.filter(t => t !== token); // Remove duplicate if re-registering
    }
    tokenList.push(token); // Add the new token at the end

    // Keep max 5 tokens per user (most recent devices)
    if (tokenList.length > 5) {
      tokenList = tokenList.slice(-5);
    }

    const [updatedUser] = await db
      .update(users)
      .set({ fcmToken: token, fcmTokens: tokenList })
      .where(eq(users.id, userId))
      .returning();
    return updatedUser;
  }



  // --- Service Provider Operations (No Change) ---
  async getServiceProviders(
    categorySlug?: string,
    latitude?: number,
    longitude?: number,
    radius?: number,
  ) {
    const conditions = [];
    if (categorySlug) {
      const category = await this.getServiceCategory(categorySlug);
      if (category) {
        conditions.push(eq(serviceProviders.categoryId, category.id));
      } else {
        return [];
      }
    }

    const withRelations: any = { user: true, category: true };
    if (categorySlug === "cake-shop") {
      withRelations.cakeProducts = true;
    }

    const results = await db.query.serviceProviders.findMany({
      where: and(...conditions),
      with: withRelations,
      orderBy: [
        sql`CASE WHEN ${serviceProviders.displayOrder} = 0 THEN 9999 ELSE ${serviceProviders.displayOrder} END ASC`,
        desc(serviceProviders.rating),
      ],
    });

    return results as any;
  }

  async getServiceProvider(id: string) {
    const result = await db.query.serviceProviders.findFirst({
      where: eq(serviceProviders.id, id),
      with: {
        user: true, // CRITICAL: Needed to fetch fcmToken for push notifications
        category: true,
        beautyServices: { with: { template: true } },
        cakeProducts: true,
        streetFoodItems: true,
        restaurantMenuItems: true,
      },
    });

    // Safety check
    if (result && !result.beautyServices) {
      (result as any).beautyServices = [];
    }

    // Debug logging for FCM token
    if (result) {
      console.log(`[getServiceProvider] Fetched provider: ${result.businessName}`);
      console.log(`[getServiceProvider] User object: ${result.user ? 'EXISTS' : 'MISSING'}`);
      console.log(`[getServiceProvider] FCM Token in DB: ${result.user?.fcmToken ? 'FOUND (' + result.user.fcmToken.substring(0, 25) + '...)' : 'NOT SET'}`);
    }

    return result as any;
  }

  async getProviderByUserId(
    userId: string,
  ): Promise<ServiceProvider | undefined> {
    return db.query.serviceProviders.findFirst({
      where: eq(serviceProviders.userId, userId),
    });
  }

  async createServiceProvider(
    provider: InsertServiceProvider & { userId: string; categoryId: string },
  ): Promise<ServiceProvider> {
    const providerToInsert = {
      businessName: provider.businessName,
      description: provider.description,
      experience: provider.experience,
      address: provider.address,
      latitude: provider.latitude,
      longitude: provider.longitude,
      specializations: provider.specializations,
      userId: provider.userId,
      categoryId: provider.categoryId,
    };
    const [newProvider] = await db
      .insert(serviceProviders)
      .values(providerToInsert)
      .returning();
    return newProvider;
  }

  async updateServiceProvider(
    providerId: string,
    updates: Partial<
      InsertServiceProvider & {
        profileImageUrl?: string;
        galleryImages?: string[];
        isAvailable?: boolean;
      }
    >,
  ): Promise<ServiceProvider | undefined> {
    const [updatedProvider] = await db
      .update(serviceProviders)
      .set(updates)
      .where(eq(serviceProviders.id, providerId))
      .returning();
    return updatedProvider;
  }

  async updateProviderRating(
    providerId: string,
    newRating: number,
    reviewCount: number,
  ): Promise<ServiceProvider> {
    const [provider] = await db
      .update(serviceProviders)
      .set({ rating: newRating.toFixed(2), reviewCount })
      .where(eq(serviceProviders.id, providerId))
      .returning();
    return provider;
  }

  // --- Other Functions ---

  async getServiceCategories(): Promise<ServiceCategory[]> {
    return db.query.serviceCategories.findMany();
  }

  async getServiceCategory(slug: string): Promise<ServiceCategory | undefined> {
    return db.query.serviceCategories.findFirst({
      where: eq(serviceCategories.slug, slug),
    });
  }

  async getServiceProblems(
    categoryId: string,
    parentId?: string,
  ): Promise<ServiceProblem[]> {
    const conditions = [eq(serviceProblems.categoryId, categoryId)];
    parentId
      ? conditions.push(eq(serviceProblems.parentId, parentId))
      : conditions.push(sql`${serviceProblems.parentId} IS NULL`);
    return db
      .select()
      .from(serviceProblems)
      .where(and(...conditions));
  }

  // --- BOOKING FUNCTIONS (UPDATED) ---

  async createBooking(
    booking: InsertBooking & { userId: string; providerId?: string | null },
  ): Promise<Booking> {
    const bookingToInsert = {
      serviceType: booking.serviceType,
      problemId: booking.problemId,
      scheduledAt: booking.scheduledAt,
      preferredTimeSlots: booking.preferredTimeSlots,
      userAddress: booking.userAddress,
      userPhone: booking.userPhone,
      notes: booking.notes,
      userId: booking.userId,
      providerId: booking.providerId,
      isUrgent: booking.isUrgent, // NAYA FIELD
      estimatedCost: booking.estimatedCost, // Fix for admin panel price bug
    };
    const [newBooking] = await db
      .insert(bookings)
      .values(bookingToInsert)
      .returning();

    // Yahaan pe aap 20 minute waala auto-decline logic laga sakte ho
    // Abhi ke liye, hum usko skip kar rahe hain aur manual flow pe focus kar rahe hain
    if (booking.isUrgent) {
      // TODO: 20 minute auto-decline timer set karo
      console.log(
        `[Urgent Booking] ${newBooking.id} create hui. Timer start karna hai.`,
      );
    }

    return newBooking;
  }

  async getBooking(id: string) {
    return db.query.bookings.findFirst({
      where: eq(bookings.id, id),
      with: {
        user: true,
        provider: { with: { user: true, category: true } },
        problem: true,
        serviceOffering: { with: { template: true } },
        invoice: true, // NAYA: Invoice bhi fetch karo
      },
    }) as any;
  }

  async updateBookingStatus(
    id: string,
    status: string,
    providerId?: string,
    estimatedCost?: string,
  ): Promise<Booking & { provider?: ServiceProvider; user: User }> {
    const updateData: any = { status };
    if (providerId) {
      updateData.providerId = providerId;
    }
    if (estimatedCost) {
      updateData.estimatedCost = estimatedCost;
    }

    await db.update(bookings).set(updateData).where(eq(bookings.id, id));

    const updatedBooking = (await this.getBooking(id)) as any;

    if (!updatedBooking) {
      console.warn(`[SMS Fail] Update ke baad booking ${id} nahi mili.`);
      return updatedBooking;
    }

    // SMS notification logic moved to routes.ts
    return updatedBooking;
  }

  async getUserBookings(userId: string) {
    return db.query.bookings.findMany({
      where: eq(bookings.userId, userId),
      with: {
        provider: { with: { user: true, category: true } },
        problem: true,
        serviceOffering: { with: { template: true } },
        invoice: true, // NAYA
      },
      orderBy: [desc(bookings.createdAt)],
    }) as any;
  }

  async getProviderBookings(providerId: string) {
    return db.query.bookings.findMany({
      where: eq(bookings.providerId, providerId),
      with: {
        user: true,
        invoice: true,
        problem: true,
        serviceOffering: { with: { template: true } },
      },
      orderBy: [desc(bookings.createdAt)],
    }) as any;
  }

  // --- NAYE FUNCTIONS ELECTRICIAN FLOW KE LIYE ---

  /**
   * Job complete hone par booking ko awaiting_billing ya pending_payment me mark karta hai
   */
  async markBookingJobDone(
    bookingId: string,
    providerId: string,
  ): Promise<Booking> {
    const booking = await db.query.bookings.findFirst({
      where: and(
        eq(bookings.id, bookingId),
        eq(bookings.providerId, providerId),
      ),
    });

    if (!booking) {
      throw new Error("Booking not found or access denied");
    }
    if (booking.status !== "in_progress") {
      throw new Error("Booking is not in progress");
    }

    // The admin or manager already made the bill: no second one.
    if (await finishBilledBooking(bookingId)) return (await this.getBooking(bookingId)) as any;

    if (booking.estimatedCost) {
      console.log(`[Auto-Invoice] Creating invoice for booking ${bookingId} with amount ${booking.estimatedCost}`);

      const invoiceData: InsertInvoice = {
        bookingId: booking.id,
        providerId: booking.providerId!,
        userId: booking.userId,
        sparePartsDetails: [],
        sparePartsTotal: "0",
        serviceCharge: booking.estimatedCost,
        totalAmount: booking.estimatedCost,
      };

      const [newInvoice] = await db.insert(invoices).values(invoiceData).returning();

      const [updatedBooking] = await db
        .update(bookings)
        .set({
          status: "pending_payment",
          invoiceId: newInvoice.id,
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      return updatedBooking;
    } else {
      const [updatedBooking] = await db
        .update(bookings)
        .set({
          status: "awaiting_billing",
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      return updatedBooking;
    }
  }

  /**
   * OTP verify hone ke baad final bill banata hai
   */
  async createInvoiceForBooking(data: InsertInvoice): Promise<Invoice> {
    // 1. Invoice create karo
    const [newInvoice] = await db.insert(invoices).values(data).returning();

    // 2. Booking ko update karo
    await db
      .update(bookings)
      .set({
        status: "pending_payment",
        invoiceId: newInvoice.id,
      })
      .where(eq(bookings.id, data.bookingId));

    return newInvoice;
  }

  async getInvoice(id: string): Promise<Invoice | undefined> {
    return db.query.invoices.findFirst({ where: eq(invoices.id, id) });
  }

  /**
   * Customer ke liye Bill/Invoice ka Razorpay payment order banata hai
   */
  async createPaymentOrderForInvoice(
    invoiceId: string,
    userId: string,
  ): Promise<{
    razorpayOrderId: string;
    amount: number;
    currency: string;
    invoice: Invoice;
  }> {
    const invoice = await this.getInvoice(invoiceId);

    if (!invoice || invoice.userId !== userId) {
      throw new Error("Invoice not found or access denied");
    }
    if (invoice.paymentStatus === "completed") {
      throw new Error("This invoice has already been paid");
    }

    const amountInPaise = Math.round(parseFloat(invoice.totalAmount) * 100);

    const options = {
      amount: amountInPaise,
      currency: "INR",
      receipt: invoice.id,
      notes: {
        databaseInvoiceId: invoice.id,
        bookingId: invoice.bookingId,
        userId: userId,
      },
    };

    const razorpayOrder = await razorpayInstance.orders.create(options);

    // Razorpay Order ID ko invoice table me save karo
    const [updatedInvoice] = await db
      .update(invoices)
      .set({ razorpayOrderId: razorpayOrder.id })
      .where(eq(invoices.id, invoiceId))
      .returning();

    return {
      razorpayOrderId: razorpayOrder.id,
      amount: Number(razorpayOrder.amount),
      currency: razorpayOrder.currency,
      invoice: updatedInvoice,
    };
  }

  /**
   * Invoice payment ko verify aur complete karta hai
   */
  async verifyInvoicePayment(
    invoiceId: string,
    rzpPaymentId: string,
    rzpOrderId: string,
    rzpSignature: string,
  ): Promise<Invoice> {
    const invoice = await this.getInvoice(invoiceId);
    if (!invoice) {
      throw new Error("Invoice not found");
    }
    // (Yahaan `verifyPaymentSignature` helper function use hona chahiye, jo routes.ts me hai)
    // Hum maan rahe hain ki yeh route me verify ho chuka hai.

    // 1. Invoice update karo
    const [updatedInvoice] = await db
      .update(invoices)
      .set({
        paymentStatus: "completed",
        razorpayPaymentId: rzpPaymentId,
      })
      .where(
        and(
          eq(invoices.id, invoiceId),
          eq(invoices.razorpayOrderId, rzpOrderId),
        ),
      )
      .returning();

    if (!updatedInvoice) {
      throw new Error("Invoice not found or Razorpay Order ID mismatch");
    }

    // 2. Booking ko 'completed' mark karo
    await db
      .update(bookings)
      .set({ status: "completed" })
      // A bill paid before the work is done leaves the booking open.
      .where(and(eq(bookings.id, updatedInvoice.bookingId), eq(bookings.status, "pending_payment")));

    return updatedInvoice;
  }

  /**
   * Invoice ko COD (Cash on Delivery) ke through pay karta hai.
   * Yeh verifyInvoicePayment se alag hai kyunki COD me razorpayOrderId nahi hota.
   */
  async payInvoiceByCod(invoiceId: string): Promise<Invoice> {
    const invoice = await this.getInvoice(invoiceId);
    if (!invoice) {
      throw new Error("Invoice not found");
    }
    if (invoice.paymentStatus === "completed") {
      throw new Error("This invoice has already been paid");
    }

    // 1. Invoice update karo - sirf ID se match karo, razorpayOrderId ki zaroorat nahi
    const [updatedInvoice] = await db
      .update(invoices)
      .set({
        paymentStatus: "completed",
        razorpayPaymentId: "COD",
      })
      .where(eq(invoices.id, invoiceId))
      .returning();

    if (!updatedInvoice) {
      throw new Error("Failed to update invoice");
    }

    // 2. Booking ko 'completed' mark karo
    await db
      .update(bookings)
      .set({ status: "completed" })
      // A bill paid before the work is done leaves the booking open.
      .where(and(eq(bookings.id, updatedInvoice.bookingId), eq(bookings.status, "pending_payment")));

    return updatedInvoice;
  }

  /**
   * Customer ne QR scan karke "I Have Paid" click kiya.
   * Invoice status ko "awaiting_confirmation" pe set karta hai.
   * Admin ko confirm karna padega.
   */
  async markInvoiceAwaitingConfirmation(invoiceId: string): Promise<Invoice> {
    const invoice = await this.getInvoice(invoiceId);
    if (!invoice) {
      throw new Error("Invoice not found");
    }
    if (invoice.paymentStatus === "completed") {
      throw new Error("This invoice has already been paid");
    }

    const [updatedInvoice] = await db
      .update(invoices)
      .set({
        paymentStatus: "awaiting_confirmation",
      })
      .where(eq(invoices.id, invoiceId))
      .returning();

    if (!updatedInvoice) {
      throw new Error("Failed to update invoice");
    }

    return updatedInvoice;
  }

  /**
   * Admin ne payment confirm kiya.
   * Invoice status ko "completed" aur booking ko "completed" set karta hai.
   */
  async adminConfirmInvoicePayment(invoiceId: string): Promise<Invoice> {
    const invoice = await this.getInvoice(invoiceId);
    if (!invoice) {
      throw new Error("Invoice not found");
    }
    if (invoice.paymentStatus === "completed") {
      throw new Error("This invoice has already been paid");
    }

    // 1. Invoice update karo
    const [updatedInvoice] = await db
      .update(invoices)
      .set({
        paymentStatus: "completed",
        razorpayPaymentId: "ADMIN_CONFIRMED",
      })
      .where(eq(invoices.id, invoiceId))
      .returning();

    if (!updatedInvoice) {
      throw new Error("Failed to update invoice");
    }

    // 2. Booking ko 'completed' mark karo
    await db
      .update(bookings)
      .set({ status: "completed" })
      // A bill paid before the work is done leaves the booking open.
      .where(and(eq(bookings.id, updatedInvoice.bookingId), eq(bookings.status, "pending_payment")));

    return updatedInvoice;
  }

  // --- BAAKI FUNCTIONS (Grocery, Rental, etc. No Change) ---

  async createGroceryOrder(
    order: InsertGroceryOrder & { userId: string },
  ): Promise<GroceryOrder> {
    const orderToInsert = {
      items: order.items,
      subtotal: order.subtotal,
      platformFee: order.platformFee,
      deliveryFee: order.deliveryFee,
      total: order.total,
      deliveryAddress: order.deliveryAddress,
      userId: order.userId,
      providerId: order.providerId, // NAYA FIELD
      paymentMethod: order.paymentMethod, // NEW FIX
      // Online orders start as "payment_pending"; without it the payment step refuses the order.
      ...((order as any).status ? { status: (order as any).status as string } : {}),
      deliveryMode: order.deliveryMode,
      scheduledDeliveryTime: order.scheduledDeliveryTime,
    };
    const [newOrder] = await db
      .insert(groceryOrders)
      .values(orderToInsert)
      .returning();
    return newOrder;
  }

  async updateOrderPaymentId(
    orderId: string,
    paymentIntentId: string,
  ): Promise<GroceryOrder> {
    const [order] = await db
      .update(groceryOrders)
      .set({ razorpayOrderId: paymentIntentId })
      .where(eq(groceryOrders.id, orderId))
      .returning();
    return order;
  }

  async updateOrderWithRazorpayOrderId(
    orderId: string,
    razorpayOrderId: string,
    orderType: 'grocery' | 'street_food' | 'restaurant' = 'grocery',
  ): Promise<GroceryOrder | StreetFoodOrder | RestaurantOrder | undefined> {
    if (orderType === 'street_food') {
      const [order] = await db
        .update(streetFoodOrders)
        .set({ razorpayOrderId: razorpayOrderId })
        .where(eq(streetFoodOrders.id, orderId))
        .returning();
      return order;
    } else if (orderType === 'restaurant') {
      const [order] = await db
        .update(restaurantOrders)
        .set({ razorpayOrderId: razorpayOrderId })
        .where(eq(restaurantOrders.id, orderId))
        .returning();
      return order;
    } else {
      const [order] = await db
        .update(groceryOrders)
        .set({ razorpayOrderId: razorpayOrderId })
        .where(eq(groceryOrders.id, orderId))
        .returning();
      return order;
    }
  }

  async updateGroceryOrderRazorpayId(orderId: string, razorpayOrderId: string): Promise<GroceryOrder> {
    const [order] = await db
      .update(groceryOrders)
      .set({ razorpayOrderId: razorpayOrderId })
      .where(eq(groceryOrders.id, orderId))
      .returning();
    return order;
  }

  async updateStreetFoodOrderRazorpayId(orderId: string, razorpayOrderId: string): Promise<StreetFoodOrder> {
    const [order] = await db
      .update(streetFoodOrders)
      .set({ razorpayOrderId: razorpayOrderId })
      .where(eq(streetFoodOrders.id, orderId))
      .returning();
    return order;
  }

  async updateRestaurantOrderRazorpayId(orderId: string, razorpayOrderId: string): Promise<RestaurantOrder> {
    const [order] = await db
      .update(restaurantOrders)
      .set({ razorpayOrderId: razorpayOrderId })
      .where(eq(restaurantOrders.id, orderId))
      .returning();
    return order;
  }

  async updateGroceryOrderStatus(id: string, status: string, razorpayPaymentId?: string, razorpayOrderId?: string): Promise<GroceryOrder> {
    const updates: any = { status };
    if (razorpayPaymentId) updates.razorpayPaymentId = razorpayPaymentId;

    const [order] = await db
      .update(groceryOrders)
      .set(updates)
      .where(eq(groceryOrders.id, id))
      .returning();
    return order;
  }

  async verifyAndUpdateOrderPayment(
    orderId: string,
    rzpPaymentId: string,
    rzpSignature: string,
    orderType: 'grocery' | 'street_food' | 'restaurant' = 'grocery',
  ): Promise<GroceryOrder | StreetFoodOrder | RestaurantOrder | undefined> {
    if (orderType === 'street_food') {
      const [order] = await db
        .update(streetFoodOrders)
        .set({
          razorpayPaymentId: rzpPaymentId,
          // razorpaySignature: rzpSignature,
          status: "confirmed", // or "paid"
        })
        .where(eq(streetFoodOrders.id, orderId))
        .returning();
      return order;
    } else if (orderType === 'restaurant') {
      const [order] = await db
        .update(restaurantOrders)
        .set({
          razorpayPaymentId: rzpPaymentId,
          status: "accepted", // Auto-accept upon payment (Direct Payment flow)
        })
        .where(eq(restaurantOrders.id, orderId))
        .returning();
      return order;
    } else {
      const [order] = await db
        .update(groceryOrders)
        .set({
          razorpayPaymentId: rzpPaymentId,
          razorpaySignature: rzpSignature,
          status: "confirmed",
        })
        .where(eq(groceryOrders.id, orderId))
        .returning();
      return order;
    }
  }

  async getGroceryOrdersByUser(userId: string): Promise<GroceryOrder[]> {
    return db.query.groceryOrders.findMany({
      where: eq(groceryOrders.userId, userId),
      orderBy: (groceryOrders, { desc }) => [desc(groceryOrders.createdAt)],
    });
  }

  async getGroceryOrdersByProvider(providerId: string): Promise<any[]> {
    const orders = await db.query.groceryOrders.findMany({
      where: and(eq(groceryOrders.providerId, providerId), ne(groceryOrders.status, 'payment_pending')),
      with: { user: true },
      orderBy: (groceryOrders, { desc }) => [desc(groceryOrders.createdAt)],
    });

    // Manually fetch and attach product details for each item
    // Since items are stored in JSONB, we need to populate them
    const enhancedOrders = await Promise.all(orders.map(async (order) => {
      const itemsWithDetails = await Promise.all((order.items || []).map(async (item: any) => {
        try {
          const product = await db.query.groceryProducts.findFirst({
            where: eq(groceryProducts.id, item.productId)
          });
          return {
            ...item,
            name: product?.name || item.name || "Unknown Product",
            imageUrl: product?.imageUrl || null
          };
        } catch (err) {
          return { ...item, name: item.name || "Unknown Product" };
        }
      }));
      return { ...order, items: itemsWithDetails };
    }));

    return enhancedOrders;
  }

  async createRentalProperty(
    property: InsertRentalProperty & { ownerId: string },
  ): Promise<RentalProperty> {
    const propertyToInsert = {
      title: property.title,
      description: property.description,
      propertyType: property.propertyType,
      rent: property.rent,
      area: property.area,
      bedrooms: property.bedrooms,
      bathrooms: property.bathrooms,
      furnishing: property.furnishing,
      address: property.address,
      locality: property.locality,
      latitude: property.latitude,
      longitude: property.longitude,
      amenities: property.amenities,
      images: property.images,
      ownerId: property.ownerId,
      // New fields
      deposit: property.deposit,
      noticePeriod: property.noticePeriod,
      status: property.status || 'available',
      ownerNote: property.ownerNote,
      contactPhone: property.contactPhone,
      contactEmail: property.contactEmail,
    };
    const [newProperty] = await db
      .insert(rentalProperties)
      .values(propertyToInsert)
      .returning();
    return newProperty;
  }

  async updateRentalProperty(
    id: string,
    updates: Partial<InsertRentalProperty> & { status?: string },
  ): Promise<RentalProperty | undefined> {
    const [updatedProperty] = await db
      .update(rentalProperties)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(rentalProperties.id, id))
      .returning();
    return updatedProperty;
  }

  async deleteRentalProperty(id: string): Promise<void> {
    await db.delete(rentalProperties).where(eq(rentalProperties.id, id));
  }

  async auditRentalProperties(): Promise<RentalProperty[]> {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    return db.query.rentalProperties.findMany({
      where: and(
        lt(rentalProperties.updatedAt, ninetyDaysAgo),
        eq(rentalProperties.status, 'available')
      )
    });
  }

  async getServiceTemplates(categorySlug: string): Promise<ServiceTemplate[]> {
    return db.query.serviceTemplates.findMany({
      where: eq(serviceTemplates.categorySlug, categorySlug),
    });
  }

  async bulkUpdateServiceOfferings(
    providerId: string,
    offerings: InsertServiceOffering[]
  ): Promise<ServiceOffering[]> {
    // 1. Delete existing offerings for this provider
    await db.delete(serviceOfferings).where(eq(serviceOfferings.providerId, providerId));

    if (offerings.length === 0) {
      return [];
    }

    // 2. Insert new offerings
    const offeringsToInsert = offerings.map((s) => ({
      ...s,
      providerId,
    }));

    const insertedOfferings = await db
      .insert(serviceOfferings)
      .values(offeringsToInsert)
      .returning();

    return insertedOfferings;
  }

  async getServiceOfferings(providerId: string): Promise<ServiceOffering[]> {
    return db.query.serviceOfferings.findMany({
      where: eq(serviceOfferings.providerId, providerId),
    });
  }


  async getCakeProducts(providerId: string): Promise<CakeProduct[]> {
    return db.query.cakeProducts.findMany({
      where: eq(cakeProducts.providerId, providerId),
    });
  }

  async getGroceryProducts(
    providerId?: string,
    search?: string,
  ): Promise<GroceryProduct[]> {
    const conditions = [eq(groceryProducts.inStock, true)];
    if (providerId) {
      conditions.push(eq(groceryProducts.providerId, providerId));
    }
    if (search) {
      conditions.push(sql`${groceryProducts.name} ILIKE ${`%${search}%`}`);
    }
    if (!providerId) {
      return [];
    }
    return db
      .select()
      .from(groceryProducts)
      .where(and(...conditions))
      .orderBy(asc(groceryProducts.name));
  }

  async getGroceryProduct(id: string): Promise<GroceryProduct | undefined> {
    const [product] = await db
      .select()
      .from(groceryProducts)
      .where(sql`${groceryProducts.id} = ${parseInt(id)}`);
    return product;
  }
  async getGroceryOrder(id: string): Promise<GroceryOrder | undefined> {
    return db.query.groceryOrders.findFirst({
      where: eq(groceryOrders.id, id),
    });
  }
  async getStreetFoodItems(
    providerId?: string,
    search?: string,
  ): Promise<StreetFoodItem[]> {
    const conditions = [eq(streetFoodItems.isAvailable, true)];
    if (providerId) {
      conditions.push(eq(streetFoodItems.providerId, providerId));
    }
    if (search) {
      conditions.push(sql`${streetFoodItems.name} ILIKE ${`%${search}%`}`);
    }
    return db
      .select()
      .from(streetFoodItems)
      .where(and(...conditions));
  }
  async getRestaurantMenuItems(providerId?: string): Promise<RestaurantMenuItem[]> {
    if (!providerId) {
      return db.query.restaurantMenuItems.findMany({
        where: eq(restaurantMenuItems.isAvailable, true),
        orderBy: (restaurantMenuItems, { asc }) => [asc(restaurantMenuItems.price)],
      });
    }

    const restaurantItems = await db.query.restaurantMenuItems.findMany({
      where: eq(restaurantMenuItems.providerId, providerId),
    });

    const cakes = await db.query.cakeProducts.findMany({
      where: eq(cakeProducts.providerId, providerId),
    });

    const mappedCakes: RestaurantMenuItem[] = cakes.map((cake) => ({
      id: cake.id,
      providerId: cake.providerId,
      name: cake.name,
      description: cake.description || null,
      category: cake.category || "Cakes",
      imageUrl: cake.imageUrl,
      price: cake.price ? String(cake.price) : "0",
      isVeg: true,
      isAvailable: cake.isAvailable !== false,
      cuisine: "Bakery",
      isPopular: cake.isPopular || false,
      popularOrder: null,
    }));

    const merged = [...restaurantItems, ...mappedCakes];
    return merged.sort((a, b) => Number(a.price) - Number(b.price));
  }


  async getRentalProperties(filters: {
    propertyType?: string;
    listingType?: string;
    minRent?: number;
    maxRent?: number;
    furnishing?: string;
    locality?: string;
    bedrooms?: number;
  }) {
    const conditions = [eq(rentalProperties.status, 'available')];

    if (filters.propertyType) {
      conditions.push(eq(rentalProperties.propertyType, filters.propertyType));
    }
    if (filters.listingType) {
      conditions.push(eq(rentalProperties.listingType, filters.listingType));
    }
    if (filters.minRent) {
      conditions.push(gte(rentalProperties.rent, filters.minRent.toString()));
    }
    if (filters.maxRent) {
      conditions.push(lte(rentalProperties.rent, filters.maxRent.toString()));
    }
    if (filters.furnishing) {
      conditions.push(eq(rentalProperties.furnishing, filters.furnishing));
    }
    if (filters.bedrooms) {
      conditions.push(eq(rentalProperties.bedrooms, filters.bedrooms));
    }
    // Locality search (partial match)
    if (filters.locality) {
      conditions.push(sql`${rentalProperties.locality} ILIKE ${`%${filters.locality}%`}`);
    }

    return db.query.rentalProperties.findMany({
      where: and(...conditions),
      with: { owner: true },
      orderBy: [desc(rentalProperties.createdAt)],
    }) as any;
  }

  async getProviderRentalProperties(ownerId: string): Promise<RentalProperty[]> {
    return db.query.rentalProperties.findMany({
      where: eq(rentalProperties.ownerId, ownerId),
      orderBy: [desc(rentalProperties.createdAt)],
    });
  }

  async getRentalProperty(id: string): Promise<(RentalProperty & { owner: User }) | undefined> {
    return db.query.rentalProperties.findFirst({
      where: eq(rentalProperties.id, id),
      with: { owner: true },
    }) as any;
  }

  async createReview(review: {
    userId: string;
    providerId: string;
    bookingId?: string;
    rating: number;
    comment?: string;
  }): Promise<Review> {
    const [newReview] = await db.insert(reviews).values(review).returning();
    const providerReviews = await db
      .select()
      .from(reviews)
      .where(eq(reviews.providerId, review.providerId));
    const avgRating =
      providerReviews.reduce((sum, r) => sum + r.rating, 0) /
      providerReviews.length;
    await this.updateProviderRating(
      review.providerId,
      avgRating,
      providerReviews.length,
    );
    return newReview;
  }
  async getProviderReviews(providerId: string) {
    return db.query.reviews.findMany({
      where: eq(reviews.providerId, providerId),
      with: { user: true },
      orderBy: [desc(reviews.createdAt)],
    }) as any;
  }

  async getUserReview(userId: string, providerId: string): Promise<Review | undefined> {
    const [review] = await db
      .select()
      .from(reviews)
      .where(and(eq(reviews.userId, userId), eq(reviews.providerId, providerId)))
      .orderBy(desc(reviews.createdAt))
      .limit(1);
    return review;
  }

  // One review per customer per provider: a second submission replaces the first. The
  // provider's rating and review count are recalculated from its reviews.
  async saveReview(review: { userId: string; providerId: string; rating: number; comment: string | null }): Promise<Review> {
    const existing = await this.getUserReview(review.userId, review.providerId);
    let saved: Review;
    if (existing) {
      [saved] = await db
        .update(reviews)
        .set({ rating: review.rating, comment: review.comment, createdAt: new Date() })
        .where(eq(reviews.id, existing.id))
        .returning();
    } else {
      [saved] = await db.insert(reviews).values(review).returning();
    }
    const providerReviews = await db.select({ rating: reviews.rating }).from(reviews).where(eq(reviews.providerId, review.providerId));
    const average = providerReviews.reduce((sum, r) => sum + r.rating, 0) / providerReviews.length;
    await this.updateProviderRating(review.providerId, average, providerReviews.length);
    return saved;
  }

  private getMenuTableInfo(categorySlug: string) {
    switch (categorySlug) {

      case "cake-shop":
        return {
          table: cakeProducts,
          idField: cakeProducts.id,
          providerIdField: cakeProducts.providerId,
        };
      case "street-food":
        return {
          table: streetFoodItems,
          idField: streetFoodItems.id,
          providerIdField: streetFoodItems.providerId,
        };
      case "restaurants":
        return {
          table: restaurantMenuItems,
          idField: restaurantMenuItems.id,
          providerIdField: restaurantMenuItems.providerId,
        };
      case "grocery":
        return {
          table: groceryProducts,
          idField: groceryProducts.id,
          providerIdField: groceryProducts.providerId,
        };
      default:
        throw new Error(`Unknown menu category: ${categorySlug}`);
    }
  }
  async createMenuItem(
    itemData: any,
    providerId: string,
    categorySlug: string,
  ): Promise<any> {
    const { table } = this.getMenuTableInfo(categorySlug);
    // Restaurant items added without a photo get a matching default food image.
    if (categorySlug === "restaurants" && !itemData?.imageUrl?.trim?.() && itemData?.name) {
      itemData = { ...itemData, imageUrl: defaultFoodImage(itemData.name, itemData.category) };
    }
    const [newItem] = await db
      .insert(table)
      .values({ ...itemData, providerId })
      .returning();
    return newItem;
  }
  async updateMenuItem(
    itemId: string,
    providerId: string,
    categorySlug: string,
    updates: any,
  ): Promise<any | null> {
    const { table, idField, providerIdField } =
      this.getMenuTableInfo(categorySlug);
    const [itemToUpdate] = await db
      .select()
      .from(table)
      .where(and(eq(idField, itemId), eq(providerIdField, providerId)));

    if (!itemToUpdate) {
      console.log(`[DEBUG] Item not found for update: ${itemId}`);
      return null;
    }

    console.log(`[DEBUG] Updating item ${itemId} with:`, updates);

    const [updatedItem] = await db
      .update(table)
      .set(updates)
      .where(eq(idField, itemId))
      .returning();

    console.log(`[DEBUG] Item updated result:`, updatedItem);
    return updatedItem;
  }
  async deleteMenuItem(
    itemId: string,
    providerId: string,
    categorySlug: string,
  ): Promise<{ id: string } | null> {
    const { table, idField, providerIdField } =
      this.getMenuTableInfo(categorySlug);
    const [itemToUpdate] = await db
      .select()
      .from(table)
      .where(and(eq(idField, itemId), eq(providerIdField, providerId)));
    if (!itemToUpdate) return null;
    const [deletedItem] = await db
      .delete(table)
      .where(eq(idField, itemId))
      .returning({ id: idField });
    return deletedItem;
  }

  async bulkAdjustMenuItemPrices(
    providerId: string,
    categorySlug: string,
    options: {
      categoryFilter?: string;
      mode: 'percentage' | 'fixed';
      value: number;
      roundToNearest?: number;
    }
  ): Promise<{ updatedCount: number; updatedItems: any[] }> {
    const { table, idField, providerIdField } = this.getMenuTableInfo(categorySlug);
    let items = await db.select().from(table).where(eq(providerIdField, providerId));
    if (options.categoryFilter && options.categoryFilter !== 'all') {
      items = items.filter((item: any) => (item.category || '').trim().toLowerCase() === options.categoryFilter!.trim().toLowerCase());
    }

    const updatedItems: any[] = [];
    for (const item of items) {
      const currentPrice = parseFloat((item as any).price || "0");
      if (isNaN(currentPrice) || currentPrice <= 0) continue;

      let newPrice: number;
      if (options.mode === 'percentage') {
        newPrice = currentPrice * (1 + options.value / 100);
      } else {
        newPrice = currentPrice + options.value;
      }
      newPrice = Math.max(1, newPrice);

      if (options.roundToNearest && options.roundToNearest > 1) {
        newPrice = Math.round(newPrice / options.roundToNearest) * options.roundToNearest;
      } else {
        newPrice = Math.round(newPrice);
      }

      const [updated] = await db
        .update(table)
        .set({ price: newPrice.toString() })
        .where(eq(idField, (item as any).id))
        .returning();

      if (updated) updatedItems.push(updated);
    }

    return { updatedCount: updatedItems.length, updatedItems };
  }

  async adminUpdateMenuItemPrice(
    itemId: string,
    categorySlug: string,
    price: string,
  ): Promise<any | null> {
    const { table, idField } = this.getMenuTableInfo(categorySlug);
    const [updatedItem] = await db
      .update(table)
      .set({ price: price.toString() })
      .where(eq(idField, itemId))
      .returning();
    return updatedItem || null;
  }
  async getProviderMenuItems(
    providerId: string,
    categorySlug: string,
    options?: { category?: string; search?: string; limit?: number }
  ): Promise<any[]> {
    const { table, providerIdField } = this.getMenuTableInfo(categorySlug);

    // For grocery, support category filtering + limit for performance
    if (categorySlug === 'grocery' && options) {
      const conditions = [eq(providerIdField, providerId)];
      if (options.category) {
        conditions.push(eq(groceryProducts.category, options.category));
      }
      if (options.search) {
        conditions.push(sql`${groceryProducts.name} ILIKE ${`%${options.search}%`}`);
      }
      return db.select().from(table)
        .where(and(...conditions))
        .orderBy(asc(groceryProducts.name))
        .limit(options.limit || 5000);
    }

    return db.select().from(table).where(eq(providerIdField, providerId));
  }

  // Lightweight: only get category names and counts for grocery provider dashboard
  async getProviderGroceryCategories(providerId: string): Promise<{ name: string; count: number }[]> {
    const result = await db
      .select({
        name: groceryProducts.category,
        count: sql<number>`count(*)::int`,
      })
      .from(groceryProducts)
      .where(eq(groceryProducts.providerId, providerId))
      .groupBy(groceryProducts.category)
      .orderBy(asc(groceryProducts.category));
    return result;
  }

  // --- STREET FOOD ORDER METHODS ---

  async createStreetFoodOrder(order: InsertStreetFoodOrder & { userId: string }): Promise<StreetFoodOrder> {
    const [newOrder] = await db.insert(streetFoodOrders).values(order).returning();
    // Ensure ID is present. If Drizzle fails to return it (rare), we might need to fetch it? 
    // But returning() should work. 
    return newOrder;
  }

  async getStreetFoodOrder(id: string): Promise<StreetFoodOrder | undefined> {
    const [order] = await db.select().from(streetFoodOrders).where(eq(streetFoodOrders.id, id));
    return order;
  }

  async getRunnerOrders(): Promise<StreetFoodOrder[]> {
    return db.select().from(streetFoodOrders).orderBy(desc(streetFoodOrders.createdAt));
  }

  async getAllStreetFoodOrders(): Promise<StreetFoodOrder[]> {
    const orders = await db.select().from(streetFoodOrders).where(ne(streetFoodOrders.status, 'payment_pending')).orderBy(desc(streetFoodOrders.createdAt));
    return orders;
  }

  async updateStreetFoodOrderStatus(id: string, status: string, razorpayPaymentId?: string, razorpayOrderId?: string): Promise<StreetFoodOrder> {
    const updates: any = { status };
    if (razorpayPaymentId) updates.razorpayPaymentId = razorpayPaymentId;

    const [updatedOrder] = await db
      .update(streetFoodOrders)
      .set(updates)
      .where(and(eq(streetFoodOrders.id, id), notCancelled(streetFoodOrders.status)))
      .returning();
    if (!updatedOrder) throw new Error("This order was cancelled.");
    return updatedOrder;
  }

  // --- STREET FOOD MANAGEMENT (RUNNER) ---

  async createStreetFoodVendor(vendor: InsertServiceProvider & { userId: string; categoryId: string }): Promise<ServiceProvider> {
    const providerToInsert = {
      businessName: vendor.businessName,
      description: vendor.description,
      experience: vendor.experience,
      address: vendor.address,
      latitude: vendor.latitude,
      longitude: vendor.longitude,
      specializations: vendor.specializations,
      profileImageUrl: vendor.profileImageUrl,
      userId: vendor.userId,
      categoryId: vendor.categoryId,
    };
    const [newVendor] = await db.insert(serviceProviders).values(providerToInsert).returning();
    return newVendor;
  }

  async deleteStreetFoodVendor(id: string): Promise<void> {
    // First delete related items
    await db.delete(streetFoodItems).where(eq(streetFoodItems.providerId, id));
    // Then delete the vendor
    await db.delete(serviceProviders).where(eq(serviceProviders.id, id));
  }

  async createStreetFoodItem(item: InsertStreetFoodItem): Promise<StreetFoodItem> {
    const [newItem] = await db.insert(streetFoodItems).values(item).returning();
    return newItem;
  }

  async deleteStreetFoodItem(id: string): Promise<void> {
    await db.delete(streetFoodItems).where(eq(streetFoodItems.id, id));
  }

  async updateStreetFoodItem(id: string, updates: Partial<InsertStreetFoodItem>): Promise<StreetFoodItem | undefined> {
    const [updatedItem] = await db
      .update(streetFoodItems)
      .set(updates)
      .where(eq(streetFoodItems.id, id))
      .returning();
    return updatedItem;
  }

  // Restaurant Orders
  async createRestaurantOrder(order: InsertRestaurantOrder & { userId: string }): Promise<RestaurantOrder> {
    const [newOrder] = await db.insert(restaurantOrders).values(order).returning();
    return newOrder;
  }

  async getRestaurantOrder(id: string): Promise<RestaurantOrder | undefined> {
    return db.query.restaurantOrders.findFirst({
      where: eq(restaurantOrders.id, id),
      with: { user: true, provider: true, rider: true },
    });
  }


  async getRestaurantOrders(providerId: string): Promise<RestaurantOrder[]> {
    return db.query.restaurantOrders.findMany({
      where: and(eq(restaurantOrders.providerId, providerId), ne(restaurantOrders.status, 'payment_pending')),
      with: { user: true, rider: true },
      orderBy: [desc(restaurantOrders.createdAt)],
    });
  }

  async getRiderOrders(riderId?: string): Promise<RestaurantOrder[]> {
    if (riderId) {
      return db.query.restaurantOrders.findMany({
        where: eq(restaurantOrders.riderId, riderId),
        with: { user: true, provider: true },
        orderBy: [desc(restaurantOrders.createdAt)],
      });
    } else {
      // Available orders for any rider (pending/accepted/preparing)
      return db.query.restaurantOrders.findMany({
        where: sql`${restaurantOrders.riderId} IS NULL AND ${restaurantOrders.status} IN ('pending', 'accepted', 'preparing')`,
        with: { user: true, provider: true },
        orderBy: [desc(restaurantOrders.createdAt)],
      });
    }
  }

  async getRestaurantOrdersByUserId(userId: string): Promise<any[]> {
    const rOrders = await db.query.restaurantOrders.findMany({
      where: eq(restaurantOrders.userId, userId),
      with: { provider: true, rider: { columns: { id: true, username: true, phone: true } } },
    });

    const sOrders = await db.query.streetFoodOrders.findMany({
      where: eq(streetFoodOrders.userId, userId),
      with: { provider: true, rider: { columns: { id: true, username: true, phone: true } } },
    });

    const combined = [
      ...rOrders.map(o => ({ ...o, orderCategory: 'restaurant' })),
      ...sOrders.map(o => ({ ...o, orderCategory: 'streetfood' }))
    ];

    return combined.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    });
  }

  async getRestaurantOrdersByProviderId(providerId: string): Promise<RestaurantOrder[]> {
    return db.query.restaurantOrders.findMany({
      where: and(eq(restaurantOrders.providerId, providerId), ne(restaurantOrders.status, 'payment_pending')),
      with: { user: true },
      orderBy: [desc(restaurantOrders.createdAt)],
    }) as any;
  }

  async updateProviderOrderStatus(orderId: string, providerId: string, status: string): Promise<RestaurantOrder> {
    // Verify order belongs to this provider
    const order = await db.query.restaurantOrders.findFirst({
      where: and(
        eq(restaurantOrders.id, orderId),
        eq(restaurantOrders.providerId, providerId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or you are not authorized");
    }

    const [updated] = await db
      .update(restaurantOrders)
      .set({ status })
      .where(and(eq(restaurantOrders.id, orderId), notCancelled(restaurantOrders.status)))
      .returning();
    if (!updated) throw new Error("This order was cancelled.");

    return updated;
  }

  async updateRestaurantOrderStatus(id: string, status: string, riderId?: string | null, razorpayPaymentId?: string, razorpayOrderId?: string): Promise<RestaurantOrder> {
    const updates: any = { status };
    if (riderId) {
      updates.riderId = riderId;
    }
    if (razorpayPaymentId) {
      updates.razorpayPaymentId = razorpayPaymentId;
    }
    const [updatedOrder] = await db
      .update(restaurantOrders)
      .set(updates)
      .where(and(eq(restaurantOrders.id, id), notCancelled(restaurantOrders.status)))
      .returning();
    if (!updatedOrder) throw new Error("This order was cancelled.");
    return updatedOrder;
  }

  // =========================================
  // DELIVERY PARTNER METHODS
  // =========================================

  async getDeliveryPartnerByUserId(userId: string): Promise<DeliveryPartner | undefined> {
    return db.query.deliveryPartners.findFirst({
      where: eq(deliveryPartners.userId, userId),
    });
  }

  async createDeliveryPartner(partner: InsertDeliveryPartner & { userId: string }): Promise<DeliveryPartner> {
    const [newPartner] = await db.insert(deliveryPartners).values(partner).returning();
    return newPartner;
  }

  async updateDeliveryPartnerStatus(partnerId: string, isOnline: boolean): Promise<DeliveryPartner> {
    const [updated] = await db
      .update(deliveryPartners)
      .set({ isOnline })
      .where(eq(deliveryPartners.id, partnerId))
      .returning();
    return updated;
  }

  async updateDeliveryPartnerLocation(partnerId: string, latitude: string, longitude: string): Promise<DeliveryPartner> {
    const [updated] = await db
      .update(deliveryPartners)
      .set({
        currentLatitude: latitude,
        currentLongitude: longitude,
        lastLocationUpdate: new Date(),
      })
      .where(eq(deliveryPartners.id, partnerId))
      .returning();
    return updated;
  }

  async getOnlineDeliveryPartnersWithTokens(): Promise<Array<{ userId: string; fcmToken: string | null; fcmTokens: string[] | null }>> {
    const partners = await db.query.deliveryPartners.findMany({
      where: and(
        eq(deliveryPartners.isOnline, true),
        eq(deliveryPartners.isActive, true)
      ),
      with: { user: true },
    });

    return partners
      .filter(p => p.user)
      .map(p => ({
        userId: p.userId,
        fcmToken: p.user?.fcmToken || null,
        fcmTokens: (p.user?.fcmTokens as string[] | null) || null,
      }));
  }

  // =========================================
  // RIDER ORDER METHODS
  // =========================================

  async getAvailableOrdersForRider(): Promise<RestaurantOrder[]> {
    // Get orders that are ready for pickup and don't have a rider assigned
    return db.query.restaurantOrders.findMany({
      where: and(
        eq(restaurantOrders.status, 'ready_for_pickup'),
        sql`${restaurantOrders.riderId} IS NULL`
      ),
      with: {
        user: true,
        provider: true,
      },
      orderBy: [desc(restaurantOrders.createdAt)],
    }) as any;
  }

  async acceptOrderAsRider(orderId: string, riderId: string): Promise<RestaurantOrder> {
    // First check if order is still available
    const order = await db.query.restaurantOrders.findFirst({
      where: eq(restaurantOrders.id, orderId),
    });

    if (!order) {
      throw new Error("Order not found");
    }
    if (order.riderId) {
      throw new Error("Order already claimed by another rider");
    }
    if (order.status !== 'ready_for_pickup') {
      throw new Error("Order is not ready for pickup");
    }

    const [updated] = await db
      .update(restaurantOrders)
      .set({
        riderId,
        status: 'assigned',
        riderAcceptedAt: new Date(),
      })
      .where(eq(restaurantOrders.id, orderId))
      .returning();

    return updated;
  }

  async updateOrderStatus(orderId: string, riderId: string, status: string): Promise<RestaurantOrder> {
    // Verify rider owns this order
    const order = await db.query.restaurantOrders.findFirst({
      where: and(
        eq(restaurantOrders.id, orderId),
        eq(restaurantOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or you are not the assigned rider");
    }

    const [updated] = await db
      .update(restaurantOrders)
      .set({ status })
      .where(eq(restaurantOrders.id, orderId))
      .returning();

    return updated;
  }

  async markOrderPickedUp(orderId: string, riderId: string): Promise<{ order: RestaurantOrder; otp: string }> {
    // Verify rider owns this order
    const order = await db.query.restaurantOrders.findFirst({
      where: and(
        eq(restaurantOrders.id, orderId),
        eq(restaurantOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or you are not the assigned rider");
    }

    // Generate 4-digit OTP for delivery
    const otp = Math.floor(1000 + Math.random() * 9000).toString();

    const [updated] = await db
      .update(restaurantOrders)
      .set({
        status: 'out_for_delivery',
        pickedUpAt: new Date(),
        deliveryOtp: otp,
        deliveryOtpGeneratedAt: new Date(),
      })
      .where(eq(restaurantOrders.id, orderId))
      .returning();

    // TODO: Send OTP to customer via SMS
    // await sendOtpNotification(customerPhone, otp);

    return { order: updated, otp };
  }

  async verifyDeliveryOtp(orderId: string, riderId: string, otp: string): Promise<RestaurantOrder> {
    const order = await db.query.restaurantOrders.findFirst({
      where: and(
        eq(restaurantOrders.id, orderId),
        eq(restaurantOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or you are not the assigned rider");
    }
    if (order.status !== 'out_for_delivery') {
      throw new Error("Order is not out for delivery");
    }
    if (order.deliveryOtp !== otp) {
      throw new Error("Invalid OTP");
    }

    // OTP verified - mark as delivered
    const [updated] = await db
      .update(restaurantOrders)
      .set({
        status: 'delivered',
        deliveredAt: new Date(),
        deliveryOtp: null, // Clear OTP after use
      })
      .where(eq(restaurantOrders.id, orderId))
      .returning();

    // Update rider's delivery count
    const partner = await this.getDeliveryPartnerByUserId(riderId);
    if (partner) {
      await db
        .update(deliveryPartners)
        .set({ totalDeliveries: (partner.totalDeliveries || 0) + 1 })
        .where(eq(deliveryPartners.id, partner.id));
    }

    return updated;
  }

  async getOrderTrackingInfo(orderId: string, userId: string): Promise<any> {
    let orderType = "restaurant";
    let order: any = await db.query.restaurantOrders.findFirst({
      where: and(
        eq(restaurantOrders.id, orderId),
        eq(restaurantOrders.userId, userId)
      ),
      with: {
        provider: true,
        rider: true,
      },
    });

    if (!order) {
      orderType = "street_food";
      order = await db.query.streetFoodOrders.findFirst({
        where: and(
          eq(streetFoodOrders.id, orderId),
          eq(streetFoodOrders.userId, userId)
        ),
        with: {
          provider: true,
          rider: true,
        },
      });
    }

    if (!order) {
      orderType = "grocery";
      order = await db.query.groceryOrders.findFirst({
        where: and(
          eq(groceryOrders.id, orderId),
          eq(groceryOrders.userId, userId)
        ),
        with: {
          provider: true,
          rider: true,
        },
      });
    }

    if (!order) {
      throw new Error("Order not found");
    }

    // If rider is assigned, get their current location
    let riderLocation = null;
    if (order.riderId) {
      const partner = await this.getDeliveryPartnerByUserId(order.riderId);
      if (partner && partner.currentLatitude && partner.currentLongitude) {
        riderLocation = {
          latitude: partner.currentLatitude,
          longitude: partner.currentLongitude,
          lastUpdate: partner.lastLocationUpdate,
        };
      }
    }

    return {
      order: { ...order, orderType },
      riderLocation,
      statusTimeline: this.getStatusTimeline(order, orderType),
    };
  }

  private getStatusTimeline(order: any, orderType: string) {
    if (orderType === 'grocery') {
      const steps = ['placed', 'accepted', 'packaging', 'out_for_delivery', 'delivered'] as const;
      const at = steps.indexOf(groceryStage(order.status) as any);
      return [
        { key: 'pending', label: 'Order Placed', completed: true, time: order.createdAt },
        { key: 'accepted', label: 'Accepted', completed: at >= 1, time: null },
        { key: 'packaging', label: 'Packaging', completed: at >= 2, time: null },
        { key: 'out_for_delivery', label: 'Out for Delivery', completed: at >= 3, time: order.pickedUpAt },
        { key: 'delivered', label: 'Delivered', completed: at >= 4, time: order.deliveredAt },
      ];
    }
    const statuses = [
      { key: 'pending', label: 'Order Placed', completed: true, time: order.createdAt },
      { key: 'accepted', label: 'Order Accepted', completed: ['accepted', 'preparing', 'ready_for_pickup', 'assigned', 'out_for_delivery', 'delivered'].includes(order.status || ''), time: null },
      { key: 'preparing', label: 'Preparing', completed: ['preparing', 'ready_for_pickup', 'assigned', 'out_for_delivery', 'delivered'].includes(order.status || ''), time: null },
      { key: 'ready_for_pickup', label: 'Ready for Pickup', completed: ['ready_for_pickup', 'assigned', 'out_for_delivery', 'delivered'].includes(order.status || ''), time: order.readyAt ?? null },
      { key: 'out_for_delivery', label: 'Out for Delivery', completed: ['out_for_delivery', 'delivered'].includes(order.status || ''), time: order.pickedUpAt },
      { key: 'delivered', label: 'Delivered', completed: order.status === 'delivered', time: order.deliveredAt },
    ];
    return statuses;
  }

  async markOrderReadyForPickup(orderId: string, providerId: string): Promise<RestaurantOrder> {
    const order = await db.query.restaurantOrders.findFirst({
      where: and(
        eq(restaurantOrders.id, orderId),
        eq(restaurantOrders.providerId, providerId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or you are not the provider");
    }

    const [updated] = await db
      .update(restaurantOrders)
      .set({ status: 'ready_for_pickup' })
      .where(and(eq(restaurantOrders.id, orderId), notCancelled(restaurantOrders.status)))
      .returning();
    if (!updated) throw new Error("This order was cancelled.");

    return updated;
  }

  // =========================================
  // GROCERY ORDER METHODS FOR PROVIDERS AND RIDERS
  // =========================================

  async updateGroceryOrderStatusByProvider(orderId: string, providerId: string, status: string): Promise<GroceryOrder> {
    const order = await db.query.groceryOrders.findFirst({
      where: and(
        eq(groceryOrders.id, orderId),
        eq(groceryOrders.providerId, providerId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or you are not authorized");
    }

    const [updated] = await db
      .update(groceryOrders)
      .set({ status })
      .where(and(eq(groceryOrders.id, orderId), notCancelled(groceryOrders.status)))
      .returning();
    if (!updated) throw new Error("This order was cancelled.");

    return updated;
  }

  async getAvailableGroceryOrdersForRider(): Promise<GroceryOrder[]> {
    return db.query.groceryOrders.findMany({
      where: and(
        eq(groceryOrders.status, 'ready_for_pickup'),
        sql`${groceryOrders.riderId} IS NULL`
      ),
      orderBy: [desc(groceryOrders.createdAt)],
    }) as any;
  }

  async getRiderGroceryOrders(riderId: string): Promise<GroceryOrder[]> {
    return db.query.groceryOrders.findMany({
      where: eq(groceryOrders.riderId, riderId),
      orderBy: [desc(groceryOrders.createdAt)],
    }) as any;
  }

  // What a rider may see about the people on an order: name + phone only, never the full user row.
  // Restaurant: name, address, map pin and the owner's phone (for "Call restaurant").
  private riderOrderRelations = {
    user: { columns: { id: true, username: true, phone: true } },
    provider: {
      columns: { id: true, businessName: true, address: true, latitude: true, longitude: true },
      with: { user: { columns: { phone: true } } },
    },
  } as const;

  async getAllAvailableOrdersForRider(): Promise<any[]> {
    // Get available restaurant orders
    const restaurantOrdersList = await db.query.restaurantOrders.findMany({
      where: and(
        eq(restaurantOrders.status, 'ready_for_pickup'),
        sql`${restaurantOrders.riderId} IS NULL`
      ),
      with: this.riderOrderRelations,
      orderBy: [desc(restaurantOrders.createdAt)],
    });

    // Get available grocery orders
    const groceryOrdersList = await db.query.groceryOrders.findMany({
      where: and(
        eq(groceryOrders.status, 'ready_for_pickup'),
        sql`${groceryOrders.riderId} IS NULL`
      ),
      with: this.riderOrderRelations,
      orderBy: [desc(groceryOrders.createdAt)],
    });

    // Get available street food orders
    const streetFoodOrdersList = await db.query.streetFoodOrders.findMany({
      where: and(
        eq(streetFoodOrders.status, 'ready_for_pickup'),
        sql`${streetFoodOrders.riderId} IS NULL`
      ),
      with: this.riderOrderRelations,
      orderBy: [desc(streetFoodOrders.createdAt)],
    });

    // Combine and tag with orderType
    const combined = [
      ...restaurantOrdersList.map(o => ({ ...o, orderType: 'restaurant' })),
      ...groceryOrdersList.map(o => ({ ...o, orderType: 'grocery' })),
      ...streetFoodOrdersList.map(o => ({ ...o, orderType: 'street_food' })),
    ];

    // Sort by createdAt
    combined.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

    return combined;
  }

  async getAllRiderOrders(riderId: string): Promise<any[]> {
    const restaurantOrdersList = await db.query.restaurantOrders.findMany({
      where: eq(restaurantOrders.riderId, riderId),
      with: this.riderOrderRelations,
      orderBy: [desc(restaurantOrders.createdAt)],
    });

    const groceryOrdersList = await db.query.groceryOrders.findMany({
      where: eq(groceryOrders.riderId, riderId),
      with: this.riderOrderRelations,
      orderBy: [desc(groceryOrders.createdAt)],
    });

    const streetFoodOrdersList = await db.query.streetFoodOrders.findMany({
      where: eq(streetFoodOrders.riderId, riderId),
      with: this.riderOrderRelations,
      orderBy: [desc(streetFoodOrders.createdAt)],
    });

    const combined = [
      ...restaurantOrdersList.map(o => ({ ...o, orderType: 'restaurant' })),
      ...groceryOrdersList.map(o => ({ ...o, orderType: 'grocery' })),
      ...streetFoodOrdersList.map(o => ({ ...o, orderType: 'street_food' })),
    ];

    combined.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

    return combined;
  }

  async acceptGroceryOrderAsRider(orderId: string, riderId: string): Promise<GroceryOrder> {
    const order = await db.query.groceryOrders.findFirst({
      where: eq(groceryOrders.id, orderId),
    });

    if (!order) {
      throw new Error("Order not found");
    }
    if (order.riderId) {
      throw new Error("Order already claimed by another rider");
    }
    if (order.status !== 'ready_for_pickup') {
      throw new Error("Order is not ready for pickup");
    }

    const [updated] = await db
      .update(groceryOrders)
      .set({
        riderId,
        status: 'assigned',
        riderAcceptedAt: new Date(),
      })
      .where(eq(groceryOrders.id, orderId))
      .returning();

    return updated;
  }

  async updateGroceryOrderStatusByRider(orderId: string, riderId: string, status: string): Promise<GroceryOrder> {
    const order = await db.query.groceryOrders.findFirst({
      where: and(
        eq(groceryOrders.id, orderId),
        eq(groceryOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or not assigned to you");
    }

    const [updated] = await db
      .update(groceryOrders)
      .set({ status })
      .where(eq(groceryOrders.id, orderId))
      .returning();

    return updated;
  }

  async markGroceryOrderPickedUp(orderId: string, riderId: string): Promise<{ order: GroceryOrder; otp: string }> {
    const order = await db.query.groceryOrders.findFirst({
      where: and(
        eq(groceryOrders.id, orderId),
        eq(groceryOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or not assigned to you");
    }

    // Generate 4-digit OTP
    const otp = Math.floor(1000 + Math.random() * 9000).toString();

    const [updated] = await db
      .update(groceryOrders)
      .set({
        status: 'out_for_delivery',
        deliveryOtp: otp,
        deliveryOtpGeneratedAt: new Date(),
        pickedUpAt: new Date(),
      })
      .where(eq(groceryOrders.id, orderId))
      .returning();

    return { order: updated, otp };
  }

  async verifyGroceryDeliveryOtp(orderId: string, riderId: string, otp: string): Promise<GroceryOrder> {
    const order = await db.query.groceryOrders.findFirst({
      where: and(
        eq(groceryOrders.id, orderId),
        eq(groceryOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or not assigned to you");
    }

    if (order.deliveryOtp !== otp) {
      throw new Error("Invalid OTP");
    }

    const [updated] = await db
      .update(groceryOrders)
      .set({
        status: 'delivered',
        deliveredAt: new Date(),
      })
      .where(eq(groceryOrders.id, orderId))
      .returning();

    return updated;
  }

  async acceptStreetFoodOrderAsRider(orderId: string, riderId: string): Promise<StreetFoodOrder> {
    const order = await db.query.streetFoodOrders.findFirst({
      where: eq(streetFoodOrders.id, orderId),
    });

    if (!order) {
      throw new Error("Order not found");
    }
    if (order.riderId) {
      throw new Error("Order already claimed by another rider");
    }
    if (order.status !== 'ready_for_pickup') {
      throw new Error("Order is not ready for pickup");
    }

    const [updated] = await db
      .update(streetFoodOrders)
      .set({
        riderId,
        status: 'assigned',
        riderAcceptedAt: new Date(),
      })
      .where(eq(streetFoodOrders.id, orderId))
      .returning();

    return updated;
  }

  async updateStreetFoodOrderStatusByRider(orderId: string, riderId: string, status: string): Promise<StreetFoodOrder> {
    const order = await db.query.streetFoodOrders.findFirst({
      where: and(
        eq(streetFoodOrders.id, orderId),
        eq(streetFoodOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or not assigned to you");
    }

    const [updated] = await db
      .update(streetFoodOrders)
      .set({ status })
      .where(eq(streetFoodOrders.id, orderId))
      .returning();

    return updated;
  }

  async markStreetFoodOrderPickedUp(orderId: string, riderId: string): Promise<{ order: StreetFoodOrder; otp: string }> {
    const order = await db.query.streetFoodOrders.findFirst({
      where: and(
        eq(streetFoodOrders.id, orderId),
        eq(streetFoodOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or not assigned to you");
    }

    // Generate 4-digit OTP
    const otp = Math.floor(1000 + Math.random() * 9000).toString();

    const [updated] = await db
      .update(streetFoodOrders)
      .set({
        status: 'out_for_delivery',
        deliveryOtp: otp,
        deliveryOtpGeneratedAt: new Date(),
        pickedUpAt: new Date(),
      })
      .where(eq(streetFoodOrders.id, orderId))
      .returning();

    return { order: updated, otp };
  }

  async verifyStreetFoodDeliveryOtp(orderId: string, riderId: string, otp: string): Promise<StreetFoodOrder> {
    const order = await db.query.streetFoodOrders.findFirst({
      where: and(
        eq(streetFoodOrders.id, orderId),
        eq(streetFoodOrders.riderId, riderId)
      ),
    });

    if (!order) {
      throw new Error("Order not found or not assigned to you");
    }

    if (order.deliveryOtp !== otp) {
      throw new Error("Invalid OTP");
    }

    const [updated] = await db
      .update(streetFoodOrders)
      .set({
        status: 'delivered',
        deliveredAt: new Date(),
      })
      .where(eq(streetFoodOrders.id, orderId))
      .returning();

    return updated;
  }

  // --- DIRECT MARK DELIVERED (OTP removed) ---

  async markOrderDelivered(orderId: string, riderId: string): Promise<RestaurantOrder> {
    const order = await db.query.restaurantOrders.findFirst({
      where: and(
        eq(restaurantOrders.id, orderId),
        eq(restaurantOrders.riderId, riderId)
      ),
    });
    if (!order) throw new Error("Order not found or not assigned to you");
    if (order.status !== 'out_for_delivery') throw new Error("Order is not out for delivery");

    const [updated] = await db
      .update(restaurantOrders)
      .set({ status: 'delivered', deliveredAt: new Date(), deliveryOtp: null })
      .where(eq(restaurantOrders.id, orderId))
      .returning();

    const partner = await this.getDeliveryPartnerByUserId(riderId);
    if (partner) {
      await db.update(deliveryPartners)
        .set({ totalDeliveries: (partner.totalDeliveries || 0) + 1 })
        .where(eq(deliveryPartners.id, partner.id));
    }
    return updated;
  }

  async markGroceryOrderDelivered(orderId: string, riderId: string): Promise<GroceryOrder> {
    const order = await db.query.groceryOrders.findFirst({
      where: and(
        eq(groceryOrders.id, orderId),
        eq(groceryOrders.riderId, riderId)
      ),
    });
    if (!order) throw new Error("Order not found or not assigned to you");

    const [updated] = await db
      .update(groceryOrders)
      .set({ status: 'delivered', deliveredAt: new Date() })
      .where(eq(groceryOrders.id, orderId))
      .returning();

    const partner = await this.getDeliveryPartnerByUserId(riderId);
    if (partner) {
      await db.update(deliveryPartners)
        .set({ totalDeliveries: (partner.totalDeliveries || 0) + 1 })
        .where(eq(deliveryPartners.id, partner.id));
    }
    return updated;
  }

  async markStreetFoodOrderDelivered(orderId: string, riderId: string): Promise<StreetFoodOrder> {
    const order = await db.query.streetFoodOrders.findFirst({
      where: and(
        eq(streetFoodOrders.id, orderId),
        eq(streetFoodOrders.riderId, riderId)
      ),
    });
    if (!order) throw new Error("Order not found or not assigned to you");

    const [updated] = await db
      .update(streetFoodOrders)
      .set({ status: 'delivered', deliveredAt: new Date() })
      .where(eq(streetFoodOrders.id, orderId))
      .returning();

    const partner = await this.getDeliveryPartnerByUserId(riderId);
    if (partner) {
      await db.update(deliveryPartners)
        .set({ totalDeliveries: (partner.totalDeliveries || 0) + 1 })
        .where(eq(deliveryPartners.id, partner.id));
    }
    return updated;
  }

  // --- POPULAR ITEMS MANAGEMENT ---

  async togglePopularStatus(type: 'street_food' | 'street_food_vendor' | 'restaurant' | 'cake', id: string, isPopular: boolean, popularOrder?: number): Promise<any> {
    if (type === 'street_food') {
      const updateData: any = { isPopular };
      if (popularOrder !== undefined) updateData.popularOrder = popularOrder;
      const [item] = await db.update(streetFoodItems)
        .set(updateData)
        .where(eq(streetFoodItems.id, id))
        .returning();
      return item;
    } else if (type === 'restaurant' || type === 'street_food_vendor') {
      // For restaurants and street food vendors, we are toggling the ServiceProvider itself
      const [provider] = await db.update(serviceProviders)
        .set({ isPopular })
        .where(eq(serviceProviders.id, id))
        .returning();
      return provider;
    } else if (type === 'cake') {
      const updateData: any = { isPopular };
      if (popularOrder !== undefined) updateData.popularOrder = popularOrder;
      const [cake] = await db.update(cakeProducts)
        .set(updateData)
        .where(eq(cakeProducts.id, id))
        .returning();
      return cake;
    }
    throw new Error("Invalid type");
  }

  async getPopularStreetFood(): Promise<StreetFoodItem[]> {
    // 1. Get all popular + available street food items
    const items = await db.select()
      .from(streetFoodItems)
      .where(and(eq(streetFoodItems.isPopular, true), eq(streetFoodItems.isAvailable, true)));

    if (items.length === 0) return [];

    // 2. Count how many times each item was ordered from delivered/completed orders
    const orderCounts = await db.execute(sql`
      SELECT item->>'productId' AS product_id, SUM((item->>'quantity')::int) AS total_ordered
      FROM street_food_orders, jsonb_array_elements(items) AS item
      WHERE status IN ('delivered', 'accepted', 'preparing', 'ready_for_pickup', 'picked_up', 'out_for_delivery')
      GROUP BY item->>'productId'
    `);

    // Build a map of productId -> totalOrdered
    const countMap = new Map<string, number>();
    for (const row of orderCounts.rows) {
      countMap.set(row.product_id as string, Number(row.total_ordered));
    }

    // 3. Sort items: most ordered first, then by popularOrder as fallback
    items.sort((a, b) => {
      const countA = countMap.get(a.id) || 0;
      const countB = countMap.get(b.id) || 0;
      if (countB !== countA) return countB - countA; // Most ordered first
      // Fallback to popularOrder
      const orderA = a.popularOrder === 0 ? 9999 : (a.popularOrder || 9999);
      const orderB = b.popularOrder === 0 ? 9999 : (b.popularOrder || 9999);
      return orderA - orderB;
    });

    return items;
  }

  async getPopularStreetFoodProviders(): Promise<ServiceProvider[]> {
    const category = await db.query.serviceCategories.findFirst({
      where: eq(serviceCategories.slug, 'street-food')
    });
    if (!category) return [];

    return db.query.serviceProviders.findMany({
      where: and(
        eq(serviceProviders.isPopular, true),
        eq(serviceProviders.isAvailable, true),
        eq(serviceProviders.categoryId, category.id)
      ),
      with: { category: true }
    });
  }

  async getPopularRestaurants(): Promise<ServiceProvider[]> {
    const category = await db.query.serviceCategories.findFirst({
      where: eq(serviceCategories.slug, 'restaurants')
    });
    if (!category) return [];

    return db.query.serviceProviders.findMany({
      where: and(
        eq(serviceProviders.isPopular, true),
        eq(serviceProviders.isAvailable, true),
        eq(serviceProviders.categoryId, category.id)
      ),
      with: { category: true },
      orderBy: [
        sql`CASE WHEN ${serviceProviders.displayOrder} = 0 THEN 9999 ELSE ${serviceProviders.displayOrder} END ASC`,
        desc(serviceProviders.rating),
      ],
    });
  }

  async getPopularCakes(): Promise<CakeProduct[]> {
    const records = await db.select({ cake: cakeProducts })
      .from(cakeProducts)
      .innerJoin(serviceProviders, eq(cakeProducts.providerId, serviceProviders.id))
      .where(
        and(
          eq(cakeProducts.isPopular, true),
          eq(cakeProducts.isAvailable, true),
          eq(serviceProviders.isAvailable, true)
        )
      )
      .orderBy(sql`CASE WHEN ${cakeProducts.popularOrder} = 0 THEN 9999 ELSE ${cakeProducts.popularOrder} END ASC`);
    return records.map(r => r.cake);
  }

  async searchItemsForAdmin(query: string, type: 'street_food' | 'street_food_vendor' | 'restaurant' | 'cake'): Promise<any[]> {
    const lowerQuery = `%${query.toLowerCase()}%`;

    if (type === 'street_food') {
      return db.select().from(streetFoodItems).where(ilike(streetFoodItems.name, lowerQuery));
    } else if (type === 'street_food_vendor') {
      const sfCategory = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.slug, 'street-food') });
      if (!sfCategory) return [];
      return db.query.serviceProviders.findMany({
        where: and(ilike(serviceProviders.businessName, lowerQuery), eq(serviceProviders.categoryId, sfCategory.id)),
      });
    } else if (type === 'restaurant') {
      const resCategory = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.slug, 'restaurants') });
      if (!resCategory) return [];
      return db.query.serviceProviders.findMany({
        where: and(ilike(serviceProviders.businessName, lowerQuery), eq(serviceProviders.categoryId, resCategory.id)),
      });
    } else if (type === 'cake') {
      return db.select()
        .from(cakeProducts)
        .where(sql`lower(${cakeProducts.name}) LIKE ${lowerQuery}`)
        .limit(20);
    }
    return [];
  }

  // ===== ELASTIC / FUZZY SEARCH ENGINE =====
  
  // Comprehensive synonym dictionary for ALL services
  // Maps common misspellings, alternate names, and aliases to canonical search terms
  private readonly searchSynonyms: Record<string, string[]> = {
    // --- FOOD ITEMS ---
    'shawarma': ['shorma', 'sharma', 'shawrma', 'shwarma', 'shavrma', 'shaurma', 'showrma', 'shawrama'],
    'chicken': ['chiken', 'chikken', 'chkin', 'chickan', 'chiken', 'chikin', 'chcken'],
    'biryani': ['biriyani', 'biriani', 'briyani', 'bryani', 'biryni', 'biryanee', 'biriyanee', 'biryaniii'],
    'paneer': ['panner', 'panir', 'paner', 'panneer', 'pneer'],
    'samosa': ['samossa', 'somosa', 'samoosa', 'smosa'],
    'momos': ['momo', 'momoz', 'momus', 'momoes'],
    'naan': ['nan', 'naaan', 'nann'],
    'chapati': ['chapathi', 'chapatti', 'chapti', 'chapathi'],
    'roti': ['rotii', 'rooti', 'rotti'],
    'pulao': ['pulav', 'pilaf', 'pilau', 'pulau'],
    'dosa': ['dhosa', 'dosai', 'dhosai'],
    'idli': ['idly', 'idaly', 'idlee'],
    'manchurian': ['manchurean', 'manchoorian', 'manchurien', 'manchurain'],
    'gobi': ['gobhi', 'gobbi', 'gobhee'],
    'kebab': ['kabab', 'kebap', 'kabob', 'kababs'],
    'fried rice': ['freid rice', 'frid rice', 'friedrice', 'fry rice'],
    'pizza': ['piza', 'pizaa', 'pizzza', 'piazza'],
    'burger': ['burgar', 'berger', 'burgur', 'burgerr'],
    'sandwich': ['sandwitch', 'sandwish', 'sandwhich', 'sanwich', 'sandwch'],
    'pasta': ['psta', 'pastaa'],
    'noodles': ['noodels', 'nudels', 'noodls', 'noodless'],
    'tandoori': ['tanduri', 'tandoory', 'tandori', 'tandhori'],
    'malai': ['malay', 'malaii', 'mlai'],
    'tikka': ['tika', 'tikaa', 'tikha'],
    'masala': ['masla', 'masalla', 'msala'],
    'dal': ['daal', 'dhal', 'dhaal', 'dall'],
    'paratha': ['parantha', 'pratha', 'paratha', 'partha', 'paratha'],
    'thali': ['thaali', 'thalli', 'thaly'],
    'chole': ['chhole', 'chola', 'cholay', 'choley'],
    'pav bhaji': ['pavbhaji', 'pav baji', 'pavbaji'],
    'vada pav': ['vadapav', 'vada paw', 'vadapaw', 'wada pav'],
    'poha': ['pohe', 'pohaa', 'pohay'],
    'bhel': ['bhell', 'bhel puri', 'bhelpuri'],
    'pani puri': ['panipuri', 'pani poori', 'golgappa', 'gol gappa', 'gol gappe'],
    'chaat': ['chat', 'chatt', 'chaaat'],
    'lassi': ['lasi', 'lassie', 'lasee'],
    'kulfi': ['kulfy', 'kulfee', 'kulphee'],
    'gulab jamun': ['gulabjamun', 'gulab jamoon', 'gulab jaman'],
    'jalebi': ['jaleby', 'jilebi', 'jalebii'],
    'rasgulla': ['rasogulla', 'rasgula', 'rosogulla'],
    'kheer': ['khir', 'khear', 'kher'],
    'milkshake': ['milk shake', 'milkshek', 'milkshake'],
    'juice': ['juce', 'juuce', 'joos'],
    'roll': ['rool', 'rol'],
    'wrap': ['warp', 'wrrap', 'raap'],
    'frankie': ['franky', 'frankee', 'frankii'],
    'schezwan': ['shezwan', 'schezuan', 'szechuan', 'sezwan'],
    'mughlai': ['mughlaii', 'mughlae', 'mughlay'],
    'cake': ['cakee', 'kake', 'caek'],
    'pastry': ['pastri', 'pastree', 'pastery'],
    'brownie': ['brownee', 'browny', 'brownii'],
    'cookie': ['coookie', 'cooky', 'cokie'],
    'ice cream': ['icecream', 'ice creem', 'icecrem'],
    'chocolate': ['choclate', 'chocklate', 'chocolat', 'chocholate', 'chocalate'],
    'vanilla': ['vanila', 'vanilla', 'vanela'],
    'strawberry': ['stawberry', 'strawbery', 'strabery'],
    'butterscotch': ['buterscotch', 'butterscoch', 'butterscoch'],
    
    // --- HOME SERVICES ---
    'electrician': ['electrican', 'electritian', 'electrian', 'eletricain', 'electricin', 'electrisan', 'bijli wala', 'bijliwala'],
    'plumber': ['plumer', 'plumber', 'plummber', 'plamer', 'plumbar', 'nalwala', 'nal wala'],
    'carpenter': ['carpanter', 'carpeter', 'carpnter', 'carpinter', 'mistri'],
    'painter': ['paintar', 'paynter', 'panther', 'penter', 'pentar'],
    'pest control': ['pestcontrol', 'pest contol', 'pest kontrol', 'kide marne wala'],
    'ac repair': ['ac repir', 'ac ripar', 'ac repar', 'air conditioner repair', 'ac service'],
    'appliance repair': ['appliance repir', 'appliance ripar', 'appliance repar'],
    
    // --- BEAUTY / SALON ---
    'beauty parlor': ['beauty parlour', 'beauty parlar', 'buty parlor', 'beauty salon', 'byuti parlar'],
    'haircut': ['hair cut', 'harecut', 'harcut', 'baal katna'],
    'facial': ['facal', 'fecial', 'ficial', 'fecal'],
    'manicure': ['menicure', 'manikure', 'mannicure'],
    'pedicure': ['pedicur', 'pedikure', 'paddikure'],
    'waxing': ['waxin', 'vaxing', 'waksing'],
    'threading': ['threding', 'threeding', 'thrading'],
    'massage': ['masage', 'masaj', 'massage'],
    'bridal': ['bridel', 'bridol', 'braidel', 'bridal makeup'],
    'mehendi': ['mehndi', 'mehandi', 'mehandi', 'heena', 'henna'],
    
    // --- GROCERY ---
    'grocery': ['grocerry', 'grocary', 'grosery', 'groosry', 'kirana'],
    'vegetables': ['vegtables', 'vegatables', 'vegitables', 'sabji', 'sabzi'],
    'fruits': ['fruts', 'froots', 'fuits', 'phal'],
    'milk': ['milkk', 'doodh', 'dudh'],
    'bread': ['bred', 'braed', 'pav'],
    'rice': ['ryce', 'chawal', 'chaval'],
    'flour': ['flowr', 'flor', 'atta', 'aata', 'maida'],
    'sugar': ['suagar', 'suger', 'cheeni', 'chini'],
    'oil': ['oyl', 'tel'],
    'spices': ['spicees', 'masale', 'masalay'],
    'eggs': ['egs', 'ande', 'egg'],
    'butter': ['butar', 'buttar', 'makhan'],
    
    // --- RENTAL / PROPERTY ---
    'rental': ['rentel', 'rantal', 'kiraya', 'rent'],
    'apartment': ['appartment', 'apartmant', 'apartement', 'flat'],
    'house': ['hous', 'ghar', 'home'],
    'room': ['rom', 'ruum', 'kamra'],
    'pg': ['paying guest', 'payingguest'],
    'bhk': ['bedroom', 'bedrom'],
  };

  // Resolve a misspelled query to its canonical term(s)
  private resolveSearchQuery(query: string): { resolvedQuery: string; didYouMean: string | null } {
    const lowerQuery = query.toLowerCase().trim();
    
    // 1. Check if the query itself is a canonical term
    if (this.searchSynonyms[lowerQuery]) {
      return { resolvedQuery: lowerQuery, didYouMean: null };
    }
    
    // 2. Check if the query matches any synonym
    for (const [canonical, aliases] of Object.entries(this.searchSynonyms)) {
      if (aliases.includes(lowerQuery)) {
        return { resolvedQuery: canonical, didYouMean: canonical };
      }
    }
    
    // 3. Partial match — check if query is a substring of any synonym
    for (const [canonical, aliases] of Object.entries(this.searchSynonyms)) {
      for (const alias of aliases) {
        if (alias.startsWith(lowerQuery) || lowerQuery.startsWith(alias)) {
          return { resolvedQuery: canonical, didYouMean: canonical };
        }
      }
    }
    
    // 4. No match — return as-is
    return { resolvedQuery: lowerQuery, didYouMean: null };
  }

  async searchGlobal(query: string) {
    const sanitizedQuery = query.trim();
    if (!sanitizedQuery) {
      return {
        services: [], restaurants: [], streetFood: [], menuItems: [], cakes: [], grocery: [], rentals: [],
        didYouMean: null
      };
    }

    // Step 1: Resolve synonyms first
    const { resolvedQuery, didYouMean } = this.resolveSearchQuery(sanitizedQuery);
    
    // Step 2: Build fuzzy SQL using pg_trgm similarity + ILIKE fallback
    const likePattern = `%${resolvedQuery}%`;
    // Also search with original query in case synonym resolution isn't needed
    const originalLikePattern = `%${sanitizedQuery.toLowerCase()}%`;

    const [services, restaurants, streetFood, menuItems, cakes, grocery, rentals] = await Promise.all([
      // Services — fuzzy match on category name
      db.select({
        id: serviceCategories.id,
        name: serviceCategories.name,
        slug: serviceCategories.slug,
        icon: serviceCategories.icon,
        description: serviceCategories.description,
      }).from(serviceCategories)
        .where(sql`(
          similarity(LOWER(${serviceCategories.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${serviceCategories.name}) LIKE ${likePattern}
          OR LOWER(${serviceCategories.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${serviceCategories.name}), ${resolvedQuery}) DESC`)
        .limit(8),

      // Restaurants & Providers — fuzzy match on business name
      db.query.serviceProviders.findMany({
        where: and(
          sql`(
            similarity(LOWER(${serviceProviders.businessName}), ${resolvedQuery}) > 0.15
            OR LOWER(${serviceProviders.businessName}) LIKE ${likePattern}
            OR LOWER(${serviceProviders.businessName}) LIKE ${originalLikePattern}
          )`,
          eq(serviceProviders.isAvailable, true)
        ),
        with: {
          category: true,
          streetFoodItems: {
            limit: 1,
            columns: { imageUrl: true }
          },
          restaurantMenuItems: {
            limit: 1,
            columns: { imageUrl: true }
          }
        },
        limit: 8
      }),

      // Street Food — fuzzy match on name
      db.select({
        id: streetFoodItems.id,
        name: streetFoodItems.name,
        providerId: streetFoodItems.providerId,
        price: streetFoodItems.price,
        imageUrl: streetFoodItems.imageUrl,
        description: streetFoodItems.description,
        isPopular: streetFoodItems.isPopular,
        isVeg: streetFoodItems.isVeg,
      }).from(streetFoodItems)
        .where(sql`(
          similarity(LOWER(${streetFoodItems.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${streetFoodItems.name}) LIKE ${likePattern}
          OR LOWER(${streetFoodItems.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${streetFoodItems.name}), ${resolvedQuery}) DESC`)
        .limit(10),

      // Restaurant Menu Items — fuzzy match on name, category, cuisine
      db.select({
        id: restaurantMenuItems.id,
        name: restaurantMenuItems.name,
        providerId: restaurantMenuItems.providerId,
        price: restaurantMenuItems.price,
        imageUrl: restaurantMenuItems.imageUrl,
        description: restaurantMenuItems.description,
        isVeg: restaurantMenuItems.isVeg,
        category: restaurantMenuItems.category,
        providerName: serviceProviders.businessName,
        providerImage: serviceProviders.profileImageUrl
      }).from(restaurantMenuItems)
        .leftJoin(serviceProviders, eq(restaurantMenuItems.providerId, serviceProviders.id))
        .where(sql`(
          similarity(LOWER(${restaurantMenuItems.name}), ${resolvedQuery}) > 0.15
          OR similarity(LOWER(COALESCE(${restaurantMenuItems.category}, '')), ${resolvedQuery}) > 0.2
          OR similarity(LOWER(COALESCE(${restaurantMenuItems.cuisine}, '')), ${resolvedQuery}) > 0.2
          OR LOWER(${restaurantMenuItems.name}) LIKE ${likePattern}
          OR LOWER(COALESCE(${restaurantMenuItems.category}, '')) LIKE ${likePattern}
          OR LOWER(COALESCE(${restaurantMenuItems.cuisine}, '')) LIKE ${likePattern}
          OR LOWER(${restaurantMenuItems.name}) LIKE ${originalLikePattern}
          OR LOWER(COALESCE(${restaurantMenuItems.category}, '')) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${restaurantMenuItems.name}), ${resolvedQuery}) DESC`)
        .limit(50),

      // Cakes — fuzzy match on name
      db.select().from(cakeProducts)
        .where(sql`(
          similarity(LOWER(${cakeProducts.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${cakeProducts.name}) LIKE ${likePattern}
          OR LOWER(${cakeProducts.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${cakeProducts.name}), ${resolvedQuery}) DESC`)
        .limit(10),

      // Grocery — fuzzy match on name
      db.select().from(groceryProducts)
        .where(sql`(
          similarity(LOWER(${groceryProducts.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${groceryProducts.name}) LIKE ${likePattern}
          OR LOWER(${groceryProducts.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${groceryProducts.name}), ${resolvedQuery}) DESC`)
        .limit(10),

      // Rental Properties — fuzzy match on title and locality
      db.select().from(rentalProperties)
        .where(sql`(
          similarity(LOWER(${rentalProperties.title}), ${resolvedQuery}) > 0.15
          OR similarity(LOWER(COALESCE(${rentalProperties.locality}, '')), ${resolvedQuery}) > 0.15
          OR LOWER(${rentalProperties.title}) LIKE ${likePattern}
          OR LOWER(COALESCE(${rentalProperties.locality}, '')) LIKE ${likePattern}
          OR LOWER(${rentalProperties.title}) LIKE ${originalLikePattern}
          OR LOWER(COALESCE(${rentalProperties.locality}, '')) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${rentalProperties.title}), ${resolvedQuery}) DESC`)
        .limit(8)
    ]);

    const mappedRestaurants = (restaurants as any[]).map(r => {
      const fallbackImage = r.streetFoodItems?.[0]?.imageUrl || r.restaurantMenuItems?.[0]?.imageUrl || r.galleryImages?.[0] || "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=500&auto=format&fit=crop&q=60";
      return {
        ...r,
        categorySlug: r.category?.slug,
        categoryName: r.category?.name,
        profileImageUrl: r.profileImageUrl || fallbackImage
      };
    });

    return {
      services, restaurants: mappedRestaurants, streetFood, menuItems, cakes, grocery, rentals,
      didYouMean
    };
  }

  async searchSuggestions(query: string): Promise<{ suggestions: string[]; didYouMean: string | null }> {
    if (!query.trim()) return { suggestions: [], didYouMean: null };

    const { resolvedQuery, didYouMean } = this.resolveSearchQuery(query);
    const likePattern = `%${resolvedQuery}%`;
    const originalLikePattern = `%${query.toLowerCase()}%`;

    const [services, restaurants, streetFood, menuItems, cakes, grocery] = await Promise.all([
      db.select({ name: serviceCategories.name }).from(serviceCategories)
        .where(sql`(
          similarity(LOWER(${serviceCategories.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${serviceCategories.name}) LIKE ${likePattern}
          OR LOWER(${serviceCategories.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${serviceCategories.name}), ${resolvedQuery}) DESC`)
        .limit(3),
      db.query.serviceProviders.findMany({
        where: sql`(
            similarity(LOWER(${serviceProviders.businessName}), ${resolvedQuery}) > 0.15
            OR LOWER(${serviceProviders.businessName}) LIKE ${likePattern}
            OR LOWER(${serviceProviders.businessName}) LIKE ${originalLikePattern}
          )`,
        limit: 3,
        columns: { businessName: true }
      }),
      db.select({ name: streetFoodItems.name }).from(streetFoodItems)
        .where(sql`(
          similarity(LOWER(${streetFoodItems.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${streetFoodItems.name}) LIKE ${likePattern}
          OR LOWER(${streetFoodItems.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${streetFoodItems.name}), ${resolvedQuery}) DESC`)
        .limit(3),
      db.select({ name: restaurantMenuItems.name }).from(restaurantMenuItems)
        .where(sql`(
          similarity(LOWER(${restaurantMenuItems.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${restaurantMenuItems.name}) LIKE ${likePattern}
          OR LOWER(${restaurantMenuItems.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${restaurantMenuItems.name}), ${resolvedQuery}) DESC`)
        .limit(4),
      db.select({ name: cakeProducts.name }).from(cakeProducts)
        .where(sql`(
          similarity(LOWER(${cakeProducts.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${cakeProducts.name}) LIKE ${likePattern}
          OR LOWER(${cakeProducts.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${cakeProducts.name}), ${resolvedQuery}) DESC`)
        .limit(3),
      db.select({ name: groceryProducts.name }).from(groceryProducts)
        .where(sql`(
          similarity(LOWER(${groceryProducts.name}), ${resolvedQuery}) > 0.15
          OR LOWER(${groceryProducts.name}) LIKE ${likePattern}
          OR LOWER(${groceryProducts.name}) LIKE ${originalLikePattern}
        )`)
        .orderBy(sql`similarity(LOWER(${groceryProducts.name}), ${resolvedQuery}) DESC`)
        .limit(3),
    ]);

    const allSuggestions = [
      ...services.map(s => s.name),
      ...restaurants.map(r => r.businessName),
      ...streetFood.map(s => s.name),
      ...menuItems.map(m => m.name),
      ...cakes.map(c => c.name),
      ...grocery.map(g => g.name),
    ];

    return {
      suggestions: Array.from(new Set(allSuggestions)).slice(0, 10),
      didYouMean
    };
  }
  // Every available menu item across all restaurant partners (used for cross-restaurant food collections).
  async getAvailableRestaurantMenuItems(): Promise<(RestaurantMenuItem & { provider: ServiceProvider })[]> {
    const category = await db.query.serviceCategories.findFirst({
      where: eq(serviceCategories.slug, 'restaurants')
    });
    if (!category) return [];

    const records = await db.select({ item: restaurantMenuItems, provider: serviceProviders })
      .from(restaurantMenuItems)
      .innerJoin(serviceProviders, eq(restaurantMenuItems.providerId, serviceProviders.id))
      .where(
        and(
          eq(restaurantMenuItems.isAvailable, true),
          eq(serviceProviders.categoryId, category.id)
        )
      );

    return records.map(({ item, provider }) => ({ ...item, provider }));
  }

  async getAvailableStreetFoodItems(): Promise<(StreetFoodItem & { provider: ServiceProvider })[]> {
    const records = await db.select({ item: streetFoodItems, provider: serviceProviders })
      .from(streetFoodItems)
      .innerJoin(serviceProviders, eq(streetFoodItems.providerId, serviceProviders.id))
      .where(eq(streetFoodItems.isAvailable, true));

    return records.map(({ item, provider }) => ({ ...item, provider }));
  }

  async getPopularRestaurantMenuItems(): Promise<(RestaurantMenuItem & { provider: ServiceProvider })[]> {
    // 1. Get all popular + available restaurant menu items with their provider
    const items = await db.query.restaurantMenuItems.findMany({
      where: and(
        eq(restaurantMenuItems.isPopular, true),
        eq(restaurantMenuItems.isAvailable, true)
      ),
      with: {
        provider: true
      },
    }) as any as (RestaurantMenuItem & { provider: ServiceProvider })[];

    if (items.length === 0) return [];

    // 2. Count how many times each menu item was ordered from delivered/completed orders
    const orderCounts = await db.execute(sql`
      SELECT item->>'menuItemId' AS menu_item_id, SUM((item->>'quantity')::int) AS total_ordered
      FROM restaurant_orders, jsonb_array_elements(items) AS item
      WHERE status IN ('delivered', 'accepted', 'preparing', 'ready_for_pickup', 'picked_up', 'out_for_delivery')
      GROUP BY item->>'menuItemId'
    `);

    // Build a map of menuItemId -> totalOrdered
    const countMap = new Map<string, number>();
    for (const row of orderCounts.rows) {
      countMap.set(row.menu_item_id as string, Number(row.total_ordered));
    }

    // 3. Sort items: most ordered first, then by popularOrder as fallback
    items.sort((a, b) => {
      const countA = countMap.get(a.id) || 0;
      const countB = countMap.get(b.id) || 0;
      if (countB !== countA) return countB - countA; // Most ordered first
      // Fallback to popularOrder
      const orderA = a.popularOrder === 0 ? 9999 : (a.popularOrder || 9999);
      const orderB = b.popularOrder === 0 ? 9999 : (b.popularOrder || 9999);
      return orderA - orderB;
    });

    return items;
  }

  // --- DISPLAY ORDER MANAGEMENT ---

  async getProviderDisplayOrder(categorySlug: string): Promise<ServiceProvider[]> {
    const category = await db.query.serviceCategories.findFirst({
      where: eq(serviceCategories.slug, categorySlug)
    });
    if (!category) return [];

    return db.query.serviceProviders.findMany({
      where: eq(serviceProviders.categoryId, category.id),
      with: { category: true },
      orderBy: [
        sql`CASE WHEN ${serviceProviders.displayOrder} = 0 THEN 9999 ELSE ${serviceProviders.displayOrder} END ASC`,
        desc(serviceProviders.rating),
      ],
    });
  }

  async bulkUpdateDisplayOrder(updates: { id: string; displayOrder: number; rating?: string }[]): Promise<void> {
    await db.transaction(async (tx) => {
      for (const update of updates) {
        await tx.update(serviceProviders)
          .set({ 
             displayOrder: update.displayOrder,
             ...(update.rating !== undefined && { rating: update.rating })
          })
          .where(eq(serviceProviders.id, update.id));
      }
    });
  }

  // =========================================
  // QR WALK-IN ORDERS
  // =========================================

  async createQrOrder(order: InsertQrOrder & { tokenNumber: number }): Promise<QrOrder> {
    const [newOrder] = await db.insert(qrOrders).values(order).returning();
    return newOrder;
  }

  async getQrOrder(id: string): Promise<QrOrder | undefined> {
    return db.query.qrOrders.findFirst({
      where: eq(qrOrders.id, id),
      with: { provider: true },
    });
  }

  async getQrOrdersByProvider(providerId: string): Promise<QrOrder[]> {
    return db.query.qrOrders.findMany({
      where: eq(qrOrders.providerId, providerId),
      orderBy: [desc(qrOrders.createdAt)],
    });
  }

  async updateQrOrderStatus(id: string, status: string): Promise<QrOrder> {
    const [updated] = await db.update(qrOrders)
      .set({ status })
      .where(eq(qrOrders.id, id))
      .returning();
    return updated;
  }

  async getTodayQrOrderCount(providerId: string): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const result = await db.select({ count: sql<number>`count(*)` })
      .from(qrOrders)
      .where(
        and(
          eq(qrOrders.providerId, providerId),
          gte(qrOrders.createdAt, today)
        )
      );
    return Number(result[0]?.count || 0);
  }

  // =========================================
  // PHONE LISTINGS (Phone Hub Buy/Sell)
  // =========================================

  async createPhoneListing(listing: InsertPhoneListing & { sellerId: string }): Promise<PhoneListing> {
    const [newListing] = await db.insert(phoneListings).values(listing).returning();
    return newListing;
  }

  async getPhoneListing(id: string): Promise<(PhoneListing & { seller: User }) | undefined> {
    return db.query.phoneListings.findFirst({
      where: eq(phoneListings.id, id),
      with: { seller: true },
    }) as any;
  }

  async getPhoneListings(status?: string): Promise<(PhoneListing & { seller: User })[]> {
    const conditions = status ? [eq(phoneListings.status, status)] : [];
    return db.query.phoneListings.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      with: { seller: true },
      orderBy: [desc(phoneListings.createdAt)],
    }) as any;
  }

  async getApprovedPhoneListings(): Promise<PhoneListing[]> {
    return db.query.phoneListings.findMany({
      where: eq(phoneListings.status, "approved"),
      orderBy: [desc(phoneListings.createdAt)],
    });
  }

  async getUserPhoneListings(userId: string): Promise<PhoneListing[]> {
    return db.query.phoneListings.findMany({
      where: eq(phoneListings.sellerId, userId),
      orderBy: [desc(phoneListings.createdAt)],
    });
  }

  async updatePhoneListing(id: string, updates: Partial<PhoneListing>): Promise<PhoneListing | undefined> {
    const [updated] = await db.update(phoneListings)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(phoneListings.id, id))
      .returning();
    return updated;
  }

  async deletePhoneListing(id: string): Promise<void> {
    await db.delete(phoneListings).where(eq(phoneListings.id, id));
  }
}

export const storage = new DatabaseStorage();
