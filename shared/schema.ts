import { pgTable, text, varchar, integer, serial, decimal, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createId } from "@paralleldrive/cuid2";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// =========================================
// 1. BASE TABLES (Users, Categories, Templates)
// =========================================

export const users = pgTable("users", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  password: text("password").notNull(),
  role: text("role").default("customer"),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  isVerified: boolean("is_verified").default(false),
  address: text("address"),
  fcmToken: text("fcm_token"), // For Push Notifications (legacy single token)
  fcmTokens: jsonb("fcm_tokens").$type<string[]>(), // Multi-device push tokens
  createdAt: timestamp("created_at").defaultNow(),
});

export const serviceCategories = pgTable("service_categories", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  icon: text("icon"),
  description: text("description"),
});

export const serviceTemplates = pgTable("service_templates", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  categorySlug: text("category_slug").notNull(),
  subCategory: text("sub_category").notNull(),
  name: text("name").notNull(),
  defaultPrice: decimal("default_price", { precision: 10, scale: 2 }).notNull(),
  imageUrl: text("image_url"),
});

// =========================================
// 2. CORE PROVIDER TABLES
// =========================================

export const serviceProviders = pgTable("service_providers", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id").notNull(), // Relation defined below
  categoryId: varchar("category_id").notNull(), // Relation defined below
  businessName: text("business_name").notNull(),
  description: text("description"),
  profileImageUrl: text("profile_image_url"),
  galleryImages: jsonb("gallery_images").$type<string[]>(),
  experience: integer("experience_years"),
  rating: decimal("rating", { precision: 3, scale: 2 }).default("4.50"),
  reviewCount: integer("review_count").default(0),
  address: text("address").notNull(),
  latitude: decimal("latitude", { precision: 10, scale: 8 }),
  longitude: decimal("longitude", { precision: 11, scale: 8 }),
  serviceArea: integer("service_area_km").default(10),
  isVerified: boolean("is_verified").default(false),
  isAvailable: boolean("is_available").default(true),
  isPopular: boolean("is_popular").default(false), // New field for Popular Restaurants
  displayOrder: integer("display_order").default(0), // Admin-controlled display position (lower = shown first)
  specializations: jsonb("specializations").$type<string[]>(),
  // Number admins/riders/customers call for this shop. Separate from the owner's login phone
  // (users.phone), so it need not be unique. Empty → fall back to the login phone.
  contactPhone: varchar("contact_phone"),
  gstPercent: integer("gst_percent"), // GST % this shop charges on food (null = none). See shared/gst.ts
  avgCostPerPerson: integer("avg_cost_per_person"), // Street food: average cost for one person (₹)
  createdAt: timestamp("created_at").defaultNow(),
});

export const serviceOfferings = pgTable("service_offerings", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  providerId: varchar("provider_id").notNull(), // Linked in relations
  templateId: text("template_id"),    // Nullable for custom services
  name: text("name"), // For custom services or overriding template name
  description: text("description"),
  duration: integer("duration_minutes"), // New: Duration in minutes
  imageUrl: text("image_url"),
  categorySlug: text("category_slug"), // Needed for custom services grouping
  subCategory: text("sub_category"),   // Level 2: Haircut
  section: text("section"),            // Level 1: Hair, Skin Care, Makeover
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// =========================================
// 3. BOOKINGS & INVOICES (Circular Dependency Broken Here)
// =========================================

export const bookings = pgTable("bookings", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id").notNull(),
  providerId: varchar("provider_id"),
  serviceType: text("service_type").notNull(),
  problemId: varchar("problem_id"),
  status: text("status").default("pending"),
  scheduledAt: timestamp("scheduled_at"),
  preferredTimeSlots: jsonb("preferred_time_slots").$type<string[]>(),
  userAddress: text("user_address").notNull(),
  userPhone: text("user_phone").notNull(),
  notes: text("notes"),
  estimatedCost: decimal("estimated_cost", { precision: 10, scale: 2 }),
  createdAt: timestamp("created_at").defaultNow(),
  isUrgent: boolean("is_urgent").default(false),
  serviceOtp: text("service_otp"),
  serviceOtpExpiresAt: timestamp("service_otp_expires_at"),
  // Removed .references() to stop crash. Relation handles it.
  invoiceId: text("invoice_id"),
  paymentMethod: text("payment_method").default("cod"),
});

export const invoices = pgTable("invoices", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  // Removed .references() to stop crash. Relation handles it.
  bookingId: varchar("booking_id").notNull(),
  providerId: varchar("provider_id").notNull(),
  userId: varchar("user_id").notNull(),
  sparePartsDetails: jsonb("spare_parts_details").$type<Array<{ part: string; cost: number }>>(),
  sparePartsTotal: decimal("spare_parts_total", { precision: 10, scale: 2 }).default("0.00"),
  serviceCharge: decimal("service_charge", { precision: 10, scale: 2 }).notNull(),
  totalAmount: decimal("total_amount", { precision: 10, scale: 2 }).notNull(),
  paymentStatus: text("payment_status").default("pending"),
  razorpayOrderId: text("razorpay_order_id"),
  razorpayPaymentId: text("razorpay_payment_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

// =========================================
// 4. OTHER PRODUCT TABLES
// =========================================

export const serviceProblems = pgTable("service_problems", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  categoryId: varchar("category_id").notNull(),
  name: text("name").notNull(),
  parentId: varchar("parent_id"),
  imageUrl: text("image_url"),
});

export const cakeProducts = pgTable("cake_products", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  providerId: varchar("provider_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  category: text("category"),
  imageUrl: text("image_url"),
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  weight: text("weight"), // Added weight field
  weightOptions: jsonb("weight_options").$type<Array<{ weight: string; price: number }>>(),
  isCustomizable: boolean("is_customizable").default(false),
  isPopular: boolean("is_popular").default(false),
  popularOrder: integer("popular_order").default(0),
  isAvailable: boolean("is_available").default(true),
});

export const groceryProducts = pgTable("grocery_products", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  providerId: varchar("provider_id").notNull(),
  name: varchar("name", { length: 256 }).notNull(),
  description: text("description"),
  category: varchar("category", { length: 256 }).notNull(),
  brand: varchar("brand", { length: 256 }),
  price: varchar("price", { length: 50 }).notNull(),
  mrp: varchar("mrp", { length: 50 }),
  weight: varchar("weight", { length: 100 }),
  unit: varchar("unit", { length: 50 }),
  inStock: boolean("in_stock").default(true).notNull(),
  stockQuantity: integer("stock_quantity").default(0).notNull(),
  imageUrl: varchar("image_url", { length: 256 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const streetFoodItems = pgTable("street_food_items", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  providerId: text("provider_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  category: text("category"),
  price: text("price").notNull(),
  isVeg: boolean("is_veg").default(true),
  isAvailable: boolean("is_available").default(true),
  spicyLevel: text("spicy_level"),
  isPopular: boolean("is_popular").default(false), // New field
  popularOrder: integer("popular_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

export const restaurantMenuItems = pgTable("restaurant_menu_items", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  providerId: varchar("provider_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  category: text("category"),
  imageUrl: text("image_url"),
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  isVeg: boolean("is_veg").default(true),
  isAvailable: boolean("is_available").default(true),
  cuisine: text("cuisine"),
  isPopular: boolean("is_popular").default(false), // New field
  popularOrder: integer("popular_order").default(0),
});



export const reviews = pgTable("reviews", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id").notNull(),
  providerId: varchar("provider_id").notNull(),
  bookingId: varchar("booking_id"),
  rating: integer("rating").notNull(),
  comment: text("comment"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const rentalProperties = pgTable("rental_properties", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  ownerId: varchar("owner_id").notNull(),
  listingType: text("listing_type").default("rent").notNull(), // rent or sell
  title: text("title").notNull(),
  description: text("description"),
  propertyType: text("property_type").notNull(),
  rent: decimal("rent", { precision: 10, scale: 2 }).notNull(),
  area: integer("area_sqft"),
  bedrooms: integer("bedrooms"),
  bathrooms: integer("bathrooms"),
  furnishing: text("furnishing"),
  address: text("address").notNull(),
  locality: text("locality"),
  latitude: decimal("latitude", { precision: 10, scale: 8 }),
  longitude: decimal("longitude", { precision: 11, scale: 8 }),
  amenities: jsonb("amenities").$type<string[]>(),
  images: jsonb("images").$type<string[]>(),
  // Enhanced fields
  deposit: decimal("deposit", { precision: 10, scale: 2 }),
  noticePeriod: text("notice_period"),
  status: text("status").default("available"), // available, rented, sold, unavailable
  ownerNote: text("owner_note"),
  contactPhone: text("contact_phone"),
  contactEmail: text("contact_email"),
  updatedAt: timestamp("updated_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const groceryOrders = pgTable("grocery_orders", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id").notNull(),
  items: jsonb("items").$type<Array<{ productId: string; quantity: number; price: number }>>(),
  subtotal: decimal("subtotal", { precision: 10, scale: 2 }).notNull(),
  platformFee: decimal("platform_fee", { precision: 10, scale: 2 }).notNull(),
  deliveryFee: decimal("delivery_fee", { precision: 10, scale: 2 }).notNull(),
  total: decimal("total", { precision: 10, scale: 2 }).notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  status: text("status").default("pending"),
  paymentMethod: text("payment_method").default("online"),
  razorpayOrderId: text("razorpay_order_id"),
  razorpayPaymentId: text("razorpay_payment_id"),
  razorpaySignature: text("razorpay_signature"),
  providerId: varchar("provider_id"),
  riderId: varchar("rider_id"), // Delivery partner assigned
  deliveryOtp: text("delivery_otp"),
  deliveryOtpGeneratedAt: timestamp("delivery_otp_generated_at"),
  riderAcceptedAt: timestamp("rider_accepted_at"),
  pickedUpAt: timestamp("picked_up_at"),
  deliveredAt: timestamp("delivered_at"),
  deliveryMode: text("delivery_mode").default("now"), // "now" or "scheduled"
  scheduledDeliveryTime: text("scheduled_delivery_time"), // e.g. "2:00 PM", "Custom: 5:45 PM"
  couponCode: text("coupon_code"), // Set by the server when a coupon was applied
  discountAmount: decimal("discount_amount", { precision: 10, scale: 2 }).default("0"), // Coupon discount (items + delivery)
  createdAt: timestamp("created_at").defaultNow(),
});

// =========================================
// DELIVERY PARTNERS TABLE
// =========================================

export const deliveryPartners = pgTable("delivery_partners", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id").notNull().unique(), // Links to users table
  vehicleType: text("vehicle_type").notNull(), // bike, scooter, car
  vehicleNumber: text("vehicle_number"),
  licenseNumber: text("license_number"),
  profileImageUrl: text("profile_image_url"),
  isActive: boolean("is_active").default(true),
  isOnline: boolean("is_online").default(false), // Currently accepting orders
  currentLatitude: decimal("current_latitude", { precision: 10, scale: 8 }),
  currentLongitude: decimal("current_longitude", { precision: 11, scale: 8 }),
  lastLocationUpdate: timestamp("last_location_update"),
  totalDeliveries: integer("total_deliveries").default(0),
  rating: decimal("rating", { precision: 3, scale: 2 }).default("5.00"),
  createdAt: timestamp("created_at").defaultNow(),
});

// =========================================
// PROVIDER OFFERS TABLE (Dynamic Offers Carousel)
// =========================================

export const providerOffers = pgTable("provider_offers", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  providerId: varchar("provider_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  imageUrl: text("image_url").notNull(), // Poster image from Cloudinary
  productType: text("product_type").notNull(), // grocery, restaurant, cake, street_food
  productIds: jsonb("product_ids").$type<string[]>(), // Array of product IDs
  discountedPrices: jsonb("discounted_prices").$type<Record<string, number>>(), // productId -> discounted price
  comboDetails: jsonb("combo_details").$type<Array<{
    name: string;
    originalPrice: number;
    discountedPrice: number;
    productIds: string[];
  }>>(),
  expiryDate: timestamp("expiry_date").notNull(),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

// =========================================
// ADMIN PROMOTIONAL OFFERS TABLE (Dynamic Pop-ups)
// =========================================

export const adminPromotionalOffers = pgTable("admin_promotional_offers", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  title: text("title").notNull(),
  thumbnailImageUrl: text("thumbnail_image_url").notNull(),
  popupImageUrl: text("popup_image_url").notNull(),
  redirectUrl: text("redirect_url").notNull(),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

// =========================================
// APP SETTINGS TABLE (Platform-wide settings)
// =========================================

export const appSettings = pgTable("app_settings", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// =========================================
// QR WALK-IN ORDERS TABLE (No login required)
// =========================================

export const qrOrders = pgTable("qr_orders", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  providerId: varchar("provider_id").notNull(),
  tokenNumber: integer("token_number").notNull(), // Daily sequential token (resets each day)
  customerName: text("customer_name"), // Optional guest name
  customerPhone: text("customer_phone"), // Optional phone for notification
  tableNumber: text("table_number"), // Optional table number
  items: jsonb("items").$type<Array<{ menuItemId: string; name: string; quantity: number; price: number }>>(),
  totalAmount: decimal("total_amount", { precision: 10, scale: 2 }).notNull(),
  status: text("status").default("pending"), // pending, preparing, ready, completed, cancelled
  notes: text("notes"), // Special instructions
  createdAt: timestamp("created_at").defaultNow(),
});

// =========================================
// PHONE LISTINGS TABLE (Phone Hub Buy/Sell)
// =========================================

export const phoneListings = pgTable("phone_listings", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  sellerId: varchar("seller_id").notNull(), // User who submitted
  brand: text("brand").notNull(),
  model: text("model").notNull(),
  storage: text("storage"),
  ram: text("ram"),
  color: text("color"),
  condition: text("condition").notNull(), // excellent, good, fair, poor
  age: text("age"),
  description: text("description"),
  images: jsonb("images").$type<string[]>(),
  sellerPhone: text("seller_phone").notNull(),
  sellerName: text("seller_name").notNull(),
  sellerAddress: text("seller_address"),
  // Admin-controlled fields
  status: text("status").default("pending"), // pending, approved, rejected, sold
  adminPrice: decimal("admin_price", { precision: 10, scale: 2 }),
  adminNote: text("admin_note"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// =========================================
// 5. ZOD SCHEMAS (Defined after tables)
// =========================================

export const insertUserSchema = createInsertSchema(users).pick({
  username: true, email: true, phone: true, password: true, role: true, address: true,
});
export const insertServiceProviderSchema = createInsertSchema(serviceProviders).pick({
  businessName: true, description: true, experience: true, address: true,
  latitude: true, longitude: true, specializations: true, profileImageUrl: true,
});
export const insertBookingSchema = createInsertSchema(bookings).pick({
  serviceType: true, problemId: true, scheduledAt: true, preferredTimeSlots: true,
  userAddress: true, userPhone: true, notes: true, isUrgent: true, providerId: true,
  paymentMethod: true, estimatedCost: true,
});
export const insertGroceryOrderSchema = createInsertSchema(groceryOrders).pick({
  items: true, subtotal: true, platformFee: true, deliveryFee: true, total: true, deliveryAddress: true, providerId: true, paymentMethod: true, deliveryMode: true, scheduledDeliveryTime: true,
});
export const insertRentalPropertySchema = createInsertSchema(rentalProperties).pick({
  listingType: true, title: true, description: true, propertyType: true, rent: true, area: true,
  bedrooms: true, bathrooms: true, furnishing: true, address: true, locality: true,
  latitude: true, longitude: true, amenities: true, images: true,
  deposit: true, noticePeriod: true, status: true, ownerNote: true,
  contactPhone: true, contactEmail: true,
});

export const insertInvoiceSchema = createInsertSchema(invoices).pick({
  bookingId: true, providerId: true, userId: true, sparePartsDetails: true,
  sparePartsTotal: true, serviceCharge: true, totalAmount: true,
});
export const insertServiceTemplateSchema = createInsertSchema(serviceTemplates).pick({
  categorySlug: true, subCategory: true, name: true, defaultPrice: true, imageUrl: true,
});
export const insertStreetFoodItemSchema = createInsertSchema(streetFoodItems).pick({
  name: true, description: true, imageUrl: true, category: true, price: true, isVeg: true, isAvailable: true, spicyLevel: true, providerId: true
});
export const insertServiceOfferingSchema = z.object({
  providerId: z.string(),
  templateId: z.string().optional(),
  name: z.string().optional(),
  description: z.string().nullable().optional(),
  duration: z.number().optional(), // minutes
  imageUrl: z.string().nullable().optional(),
  categorySlug: z.string().optional(),
  subCategory: z.string().optional(),
  section: z.string().optional(),
  price: z.string(),
  isActive: z.boolean().optional(),
});

// Types
export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type ServiceProvider = typeof serviceProviders.$inferSelect;
export type InsertServiceProvider = z.infer<typeof insertServiceProviderSchema>;
export type Booking = typeof bookings.$inferSelect;
export type InsertBooking = z.infer<typeof insertBookingSchema>;
export type GroceryOrder = typeof groceryOrders.$inferSelect;
export type InsertGroceryOrder = z.infer<typeof insertGroceryOrderSchema>;
export type RentalProperty = typeof rentalProperties.$inferSelect;
export type InsertRentalProperty = z.infer<typeof insertRentalPropertySchema>;
export type ServiceCategory = typeof serviceCategories.$inferSelect;
export type ServiceProblem = typeof serviceProblems.$inferSelect;
export type CakeProduct = typeof cakeProducts.$inferSelect;
export type GroceryProduct = typeof groceryProducts.$inferSelect;
export type StreetFoodItem = typeof streetFoodItems.$inferSelect;
export type RestaurantMenuItem = typeof restaurantMenuItems.$inferSelect;

export type Review = typeof reviews.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type InsertInvoice = z.infer<typeof insertInvoiceSchema>;
export type ServiceTemplate = typeof serviceTemplates.$inferSelect;
export type InsertServiceTemplate = z.infer<typeof insertServiceTemplateSchema>;
export type InsertStreetFoodItem = z.infer<typeof insertStreetFoodItemSchema>;
export type ServiceOffering = typeof serviceOfferings.$inferSelect;
export type InsertServiceOffering = z.infer<typeof insertServiceOfferingSchema>;
export type DeliveryPartner = typeof deliveryPartners.$inferSelect;

export const insertDeliveryPartnerSchema = createInsertSchema(deliveryPartners).pick({
  vehicleType: true, vehicleNumber: true, licenseNumber: true, profileImageUrl: true,
});
export type InsertDeliveryPartner = z.infer<typeof insertDeliveryPartnerSchema>;

// Phone Listings schema and types
export const insertPhoneListingSchema = z.object({
  brand: z.string().min(1, "Brand is required"),
  model: z.string().min(1, "Model is required"),
  storage: z.string().optional(),
  ram: z.string().optional(),
  color: z.string().optional(),
  condition: z.enum(["excellent", "good", "fair", "poor"]),
  age: z.string().optional(),
  description: z.string().optional(),
  images: z.array(z.string()).min(1, "At least one image is required"),
  sellerPhone: z.string().min(1, "Phone number is required"),
  sellerName: z.string().min(1, "Name is required"),
  sellerAddress: z.string().optional(),
});
export type PhoneListing = typeof phoneListings.$inferSelect;
export type InsertPhoneListing = z.infer<typeof insertPhoneListingSchema>;

// Provider Offers schema and types
export const insertProviderOfferSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  imageUrl: z.string().min(1, "Poster image is required"),
  productType: z.enum(["grocery", "restaurant", "cake", "street_food", "beauty_parlor"]),
  productIds: z.array(z.string()).optional(),
  discountedPrices: z.record(z.string(), z.number()).optional(),
  comboDetails: z.array(z.object({
    name: z.string(),
    originalPrice: z.number(),
    discountedPrice: z.number(),
    productIds: z.array(z.string()),
  })).optional(),
  expiryDate: z.string().or(z.date()),
  isActive: z.boolean().optional(),
});
export type ProviderOffer = typeof providerOffers.$inferSelect;
export type InsertProviderOffer = z.infer<typeof insertProviderOfferSchema>;

export const insertAdminPromotionalOfferSchema = createInsertSchema(adminPromotionalOffers).pick({
  title: true,
  thumbnailImageUrl: true,
  popupImageUrl: true,
  redirectUrl: true,
  isActive: true,
});
export type AdminPromotionalOffer = typeof adminPromotionalOffers.$inferSelect;
export type InsertAdminPromotionalOffer = z.infer<typeof insertAdminPromotionalOfferSchema>;

// QR Walk-in Orders schema and types
export const insertQrOrderSchema = z.object({
  providerId: z.string(),
  customerName: z.string().optional(),
  customerPhone: z.string().optional(),
  tableNumber: z.string().optional(),
  items: z.array(z.object({
    menuItemId: z.string(),
    name: z.string(),
    quantity: z.number(),
    price: z.number(),
  })),
  totalAmount: z.string(),
  notes: z.string().optional(),
});
export type QrOrder = typeof qrOrders.$inferSelect;
export type InsertQrOrder = z.infer<typeof insertQrOrderSchema>;

// =========================================
// 6. RELATIONS (STRICTLY AT THE BOTTOM)
// =========================================

export const usersRelations = relations(users, ({ many, one }) => ({
  serviceProviders: many(serviceProviders),
  bookings: many(bookings),
  reviews: many(reviews),
  rentalProperties: many(rentalProperties),
  groceryOrders: many(groceryOrders),
  invoices: many(invoices),
  deliveryPartner: one(deliveryPartners, { fields: [users.id], references: [deliveryPartners.userId] }),
}));

export const deliveryPartnersRelations = relations(deliveryPartners, ({ one }) => ({
  user: one(users, { fields: [deliveryPartners.userId], references: [users.id] }),
}));

export const bookingsRelations = relations(bookings, ({ one }) => ({
  user: one(users, { fields: [bookings.userId], references: [users.id] }),
  provider: one(serviceProviders, { fields: [bookings.providerId], references: [serviceProviders.id] }),
  problem: one(serviceProblems, { fields: [bookings.problemId], references: [serviceProblems.id] }),
  serviceOffering: one(serviceOfferings, { fields: [bookings.problemId], references: [serviceOfferings.id] }),
  invoice: one(invoices, { fields: [bookings.invoiceId], references: [invoices.id] }),
}));

export const invoicesRelations = relations(invoices, ({ one }) => ({
  booking: one(bookings, { fields: [invoices.bookingId], references: [bookings.id] }),
  provider: one(serviceProviders, { fields: [invoices.providerId], references: [serviceProviders.id] }),
  user: one(users, { fields: [invoices.userId], references: [users.id] }),
}));

export const groceryProductsRelations = relations(groceryProducts, ({ one }) => ({
  provider: one(serviceProviders, { fields: [groceryProducts.providerId], references: [serviceProviders.id] }),
}));

export const serviceProvidersRelations = relations(serviceProviders, ({ one, many }) => ({
  user: one(users, { fields: [serviceProviders.userId], references: [users.id] }),
  category: one(serviceCategories, { fields: [serviceProviders.categoryId], references: [serviceCategories.id] }),
  bookings: many(bookings),
  reviews: many(reviews),
  // The ALIAS that matches your Backend Code
  beautyServices: many(serviceOfferings),
  cakeProducts: many(cakeProducts),
  streetFoodItems: many(streetFoodItems),
  restaurantMenuItems: many(restaurantMenuItems),
  restaurantOrders: many(restaurantOrders),
  groceryProducts: many(groceryProducts),
  invoices: many(invoices),
  offers: many(providerOffers), // Dynamic Offers Carousel
}));

export const serviceOfferingsRelations = relations(serviceOfferings, ({ one }) => ({
  provider: one(serviceProviders, { fields: [serviceOfferings.providerId], references: [serviceProviders.id] }),
  template: one(serviceTemplates, { fields: [serviceOfferings.templateId], references: [serviceTemplates.id] }),
}));

// =========================================
// MISSING RELATIONS (Add these at the bottom)
// =========================================

export const cakeProductsRelations = relations(cakeProducts, ({ one }) => ({
  provider: one(serviceProviders, {
    fields: [cakeProducts.providerId],
    references: [serviceProviders.id],
  }),
}));

export const streetFoodItemsRelations = relations(streetFoodItems, ({ one }) => ({
  provider: one(serviceProviders, {
    fields: [streetFoodItems.providerId],
    references: [serviceProviders.id],
  }),
}));

export const restaurantMenuItemsRelations = relations(restaurantMenuItems, ({ one }) => ({
  provider: one(serviceProviders, {
    fields: [restaurantMenuItems.providerId],
    references: [serviceProviders.id],
  }),
}));

export const rentalPropertiesRelations = relations(rentalProperties, ({ one }) => ({
  owner: one(users, {
    fields: [rentalProperties.ownerId],
    references: [users.id],
  }),
}));



export const reviewsRelations = relations(reviews, ({ one }) => ({
  user: one(users, {
    fields: [reviews.userId],
    references: [users.id],
  }),
  provider: one(serviceProviders, {
    fields: [reviews.providerId],
    references: [serviceProviders.id],
  }),
}));

// =========================================
// 7. STREET FOOD ORDERS (NEW)
// =========================================


export const streetFoodOrders = pgTable("street_food_orders", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id").notNull(),
  providerId: varchar("provider_id").notNull(), // Street food orders might be single provider too
  riderId: varchar("rider_id"), // Nullable initially
  items: jsonb("items").$type<Array<{ productId: string; quantity: number; price: number; name: string; providerId: string }>>(),
  totalAmount: decimal("total_amount", { precision: 10, scale: 2 }).notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  status: text("status").default("pending"), // pending, accepted, preparing, ready_for_pickup, picked_up, out_for_delivery, delivered, declined, cancelled
  paymentMethod: text("payment_method").default("online"),
  razorpayOrderId: text("razorpay_order_id"),
  razorpayPaymentId: text("razorpay_payment_id"),
  deliveryOtp: text("delivery_otp"),
  deliveryOtpGeneratedAt: timestamp("delivery_otp_generated_at"),
  riderAcceptedAt: timestamp("rider_accepted_at"),
  readyAt: timestamp("ready_at"), // When the food was ready (set by a DB trigger); drives the 20-minute countdown
  pickedUpAt: timestamp("picked_up_at"),
  deliveredAt: timestamp("delivered_at"),
  deliveryMode: text("delivery_mode").default("now"), // "now" or "scheduled"
  scheduledDeliveryTime: text("scheduled_delivery_time"), // e.g. "2:00 PM", "Custom: 5:45 PM"
  couponCode: text("coupon_code"), // Set by the server when a coupon was applied
  discountAmount: decimal("discount_amount", { precision: 10, scale: 2 }).default("0"), // Coupon discount (items + delivery), plus delivery paid for with coins
  coinsRedeemed: integer("coins_redeemed").default(0), // Express Coins spent on free delivery
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertStreetFoodOrderSchema = createInsertSchema(streetFoodOrders).pick({
  items: true, totalAmount: true, deliveryAddress: true, providerId: true, paymentMethod: true, deliveryMode: true, scheduledDeliveryTime: true,
});

export type StreetFoodOrder = typeof streetFoodOrders.$inferSelect;
export type InsertStreetFoodOrder = z.infer<typeof insertStreetFoodOrderSchema>;

export const restaurantOrders = pgTable("restaurant_orders", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id").notNull(),
  providerId: varchar("provider_id").notNull(),
  riderId: varchar("rider_id"), // Nullable initially
  items: jsonb("items").$type<Array<{ menuItemId: string; quantity: number; name: string; price: number }>>(),
  totalAmount: decimal("total_amount", { precision: 10, scale: 2 }).notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  status: text("status").default("pending"), // pending, accepted, preparing, ready_for_pickup, picked_up, out_for_delivery, delivered, declined, cancelled
  paymentMethod: text("payment_method").default("online"),
  razorpayOrderId: text("razorpay_order_id"),
  razorpayPaymentId: text("razorpay_payment_id"),
  deliveryOtp: text("delivery_otp"),
  deliveryOtpGeneratedAt: timestamp("delivery_otp_generated_at"),
  riderAcceptedAt: timestamp("rider_accepted_at"),
  readyAt: timestamp("ready_at"), // When the food was ready (set by a DB trigger); drives the 20-minute countdown
  pickedUpAt: timestamp("picked_up_at"),
  deliveredAt: timestamp("delivered_at"),
  deliveryMode: text("delivery_mode").default("now"), // "now" or "scheduled"
  scheduledDeliveryTime: text("scheduled_delivery_time"), // e.g. "2:00 PM", "Custom: 5:45 PM"
  couponCode: text("coupon_code"), // Set by the server when a coupon was applied
  discountAmount: decimal("discount_amount", { precision: 10, scale: 2 }).default("0"), // Coupon discount (items + delivery), plus delivery paid for with coins
  coinsRedeemed: integer("coins_redeemed").default(0), // Express Coins spent on free delivery
  gstAmount: decimal("gst_amount", { precision: 10, scale: 2 }).default("0"), // GST charged by the shop (only GST shops)
  createdAt: timestamp("created_at").defaultNow(),
});

// One "Share Snap" per delivered order (see server/snap-share.ts).
export const snapShares = pgTable("snap_shares", {
  orderId: text("order_id").primaryKey(),
  userId: varchar("user_id").notNull(),
  sharedAt: timestamp("shared_at").defaultNow(),
});

export const insertRestaurantOrderSchema = createInsertSchema(restaurantOrders).pick({
  items: true, totalAmount: true, deliveryAddress: true, providerId: true, paymentMethod: true, deliveryMode: true, scheduledDeliveryTime: true,
});

export type RestaurantOrder = typeof restaurantOrders.$inferSelect;
export type InsertRestaurantOrder = z.infer<typeof insertRestaurantOrderSchema>;

export const streetFoodOrdersRelations = relations(streetFoodOrders, ({ one }) => ({
  user: one(users, {
    fields: [streetFoodOrders.userId],
    references: [users.id],
  }),
  provider: one(serviceProviders, {
    fields: [streetFoodOrders.providerId],
    references: [serviceProviders.id],
  }),
  rider: one(users, {
    fields: [streetFoodOrders.riderId],
    references: [users.id],
  }),
}));

export const groceryOrdersRelations = relations(groceryOrders, ({ one }) => ({
  user: one(users, {
    fields: [groceryOrders.userId],
    references: [users.id],
  }),
  provider: one(serviceProviders, {
    fields: [groceryOrders.providerId],
    references: [serviceProviders.id],
  }),
  rider: one(users, {
    fields: [groceryOrders.riderId],
    references: [users.id],
  }),
}));

export const restaurantOrdersRelations = relations(restaurantOrders, ({ one }) => ({
  user: one(users, {
    fields: [restaurantOrders.userId],
    references: [users.id],
  }),
  provider: one(serviceProviders, {
    fields: [restaurantOrders.providerId],
    references: [serviceProviders.id],
  }),
  rider: one(users, {
    fields: [restaurantOrders.riderId],
    references: [users.id],
  }),
}));

// =========================================
// PROVIDER OFFERS RELATIONS
// =========================================

export const providerOffersRelations = relations(providerOffers, ({ one }) => ({
  provider: one(serviceProviders, {
    fields: [providerOffers.providerId],
    references: [serviceProviders.id],
  }),
}));

export const qrOrdersRelations = relations(qrOrders, ({ one }) => ({
  provider: one(serviceProviders, {
    fields: [qrOrders.providerId],
    references: [serviceProviders.id],
  }),
}));

// =========================================
// PHONE LISTINGS RELATIONS
// =========================================

export const phoneListingsRelations = relations(phoneListings, ({ one }) => ({
  seller: one(users, {
    fields: [phoneListings.sellerId],
    references: [users.id],
  }),
}));

// =========================================
// USER ANALYTICS EVENTS TABLE
// =========================================

export const userAnalyticsEvents = pgTable("user_analytics_events", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id"), // nullable for anonymous
  sessionId: text("session_id").notNull(),
  eventType: text("event_type").notNull(), // page_view, click, search, service_use, order, add_to_cart, scroll_depth
  page: text("page").notNull(), // /restaurants, /grocery, /home etc.
  referrer: text("referrer"), // previous page
  metadata: jsonb("metadata").$type<Record<string, any>>(), // extra data (search query, item clicked, etc.)
  duration: integer("duration_seconds"), // time spent on page in seconds
  deviceType: text("device_type"), // mobile, desktop, tablet
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const userSessions = pgTable("user_sessions", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id"), // nullable for anonymous
  sessionId: text("session_id").notNull().unique(),
  startedAt: timestamp("started_at").defaultNow(),
  endedAt: timestamp("ended_at"),
  totalPages: integer("total_pages").default(0),
  entryPage: text("entry_page"),
  exitPage: text("exit_page"),
  deviceType: text("device_type"),
  userAgent: text("user_agent"),
});

export const userAnalyticsEventsRelations = relations(userAnalyticsEvents, ({ one }) => ({
  user: one(users, {
    fields: [userAnalyticsEvents.userId],
    references: [users.id],
  }),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, {
    fields: [userSessions.userId],
    references: [users.id],
  }),
}));
// =========================================
// DELIVERY BILLS (printed on the Bluetooth thermal printer)
// =========================================

export type BillItem = { name: string; quantity: number; price: number };

// Extra receipt info for bills made from an app order or service booking.
export type BillDetails = {
  orderLabel?: string; // "Food Delivery", "Electrician Service", ...
  storeName?: string; // restaurant / shop / technician
  orderedAt?: string;
  completedAt?: string;
  chargesLabel?: string; // what the extra charge line is called
};

export const deliveryBills = pgTable("delivery_bills", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  billNumber: serial("bill_number").notNull().unique(), // Running number printed as SE-000123
  orderRef: text("order_ref"), // Optional link to an app order
  customerName: text("customer_name"),
  customerPhone: text("customer_phone"),
  customerAddress: text("customer_address"),
  items: jsonb("items").$type<BillItem[]>().notNull(),
  subtotal: decimal("subtotal", { precision: 10, scale: 2 }).notNull(),
  deliveryCharge: decimal("delivery_charge", { precision: 10, scale: 2 }).notNull().default("0"),
  discount: decimal("discount", { precision: 10, scale: 2 }).notNull().default("0"),
  total: decimal("total", { precision: 10, scale: 2 }).notNull(),
  paymentMode: text("payment_mode").notNull().default("cash"), // cash, upi, online, pending
  note: text("note"),
  createdByUserId: varchar("created_by_user_id").notNull(),
  createdByName: text("created_by_name"),
  createdByRole: text("created_by_role").notNull(), // admin, delivery_partner
  printCount: integer("print_count").notNull().default(0),
  // Set when the bill was generated from an app order: one bill per order.
  sourceType: text("source_type"), // grocery, restaurant, street_food, booking
  sourceId: text("source_id"),
  details: jsonb("details").$type<BillDetails>(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type DeliveryBill = typeof deliveryBills.$inferSelect;

// What Shirur Express pays the restaurant / vendor for one of a dish, from their
// own menu card. Kept apart from the menu and orders so customers never receive
// it. Each change adds a row, so past orders keep the price that applied then.
export const menuItemRestaurantPrices = pgTable("menu_item_restaurant_prices", {
  id: serial("id").primaryKey(),
  itemId: text("item_id").notNull(), // restaurant_menu_items.id or street_food_items.id
  restaurantPrice: decimal("restaurant_price", { precision: 10, scale: 2 }).notNull(),
  effectiveFrom: timestamp("effective_from").defaultNow().notNull(),
});

// =========================================
// COUPONS
// =========================================

// A discount code customers enter at checkout. Created by the admin.
export const coupons = pgTable("coupons", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  code: text("code").notNull().unique(), // Upper case, no spaces
  description: text("description"),
  discountType: text("discount_type").notNull().$type<"percent" | "flat" | "free_delivery" | "flat_free_delivery">(),
  discountValue: decimal("discount_value", { precision: 10, scale: 2 }).notNull().default("0"),
  maxDiscount: decimal("max_discount", { precision: 10, scale: 2 }), // Cap for percent coupons
  minOrderAmount: decimal("min_order_amount", { precision: 10, scale: 2 }).notNull().default("0"),
  appliesTo: text("applies_to").notNull().default("all").$type<"all" | "food" | "grocery">(),
  startsAt: timestamp("starts_at", { withTimezone: true }), // null = valid right away
  endsAt: timestamp("ends_at", { withTimezone: true }), // null = never expires
  maxTotalUses: integer("max_total_uses"), // null = unlimited; 1 = one-time code
  maxUsesPerUser: integer("max_uses_per_user"), // null = unlimited
  firstOrderOnly: boolean("first_order_only").notNull().default(false),
  isPublic: boolean("is_public").notNull().default(false), // Listed in the checkout's offers
  isActive: boolean("is_active").notNull().default(true),
  batchId: text("batch_id"), // Codes generated together share this
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type Coupon = typeof coupons.$inferSelect;

// One row per order placed with a coupon. A use stops counting once its order is
// cancelled or declined, so the customer can use the code again.
export const couponRedemptions = pgTable("coupon_redemptions", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  couponId: text("coupon_id").notNull(),
  code: text("code").notNull(),
  userId: varchar("user_id").notNull(),
  orderType: text("order_type").notNull(), // grocery, restaurant, street_food
  orderId: text("order_id").notNull(),
  discountAmount: decimal("discount_amount", { precision: 10, scale: 2 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type CouponRedemption = typeof couponRedemptions.$inferSelect;

// =========================================
// EXPRESS COINS
// =========================================

// Coins earned on food orders and spent on free delivery. The balance is worked out from
// these rows and their orders: an order that is cancelled or declined no longer counts, so
// coins it earned are taken back and coins spent on it are returned.
export const coinTransactions = pgTable("coin_transactions", {
  id: text("id").$defaultFn(() => createId()).primaryKey(),
  userId: varchar("user_id").notNull(),
  kind: text("kind").notNull().$type<"earn" | "redeem">(),
  coins: integer("coins").notNull(), // Always positive
  orderType: text("order_type").notNull().$type<"restaurant" | "street_food">(),
  orderId: text("order_id").notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }), // Earned coins: when the customer tapped Claim
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type CoinTransaction = typeof coinTransactions.$inferSelect;
