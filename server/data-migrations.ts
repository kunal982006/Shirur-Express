// One-time data changes that run when the server starts.
// Each migration runs once: its name is recorded in app_data_migrations after it succeeds,
// so later restarts skip it and any edits the vendor makes afterwards are left alone.

import { db, pool } from "./db";
import { menuItemRestaurantPrices, restaurantMenuItems, serviceProviders, streetFoodItems } from "../shared/schema";
import { and, eq, ilike, or } from "drizzle-orm";
import { updateGangaGrandMenuCard } from "./ganga-menu-card-2026-12";
import { closeShopUntil } from "./shop-closures";
import { updateAbhiruchiMenuCard } from "./abhiruchi-menu-card-2026-12";
import { updateEliteMenuCard } from "./elite-menu-card-2026-12";
import { updateSadguruMenuCard } from "./sadguru-menu-card-2026-12";
import { JOY_MEAL, WOODLAND_BURGER_COMBO, WOODLAND_PIZZA_COMBO, type ComboOffer } from "../shared/offers";

type Migration = { name: string; run: () => Promise<void> };

// ---------------------------------------------------------------------------
// Rudra Pure Veg Chinese Center: new menu card (Nov 2026), prices +15%.
// Pav bhaji & pulav are no longer sold. Card prices are listed next to each
// item; the price used is card price x 1.15, rounded half up.
// ---------------------------------------------------------------------------
const RUDRA_ID = "ja4ec18df2ig0zypl6t1bedy";
const IMG = (id: string) => `https://res.cloudinary.com/mlijtrrb/image/upload/${id}`;

type RudraItem = {
  name: string;
  category: string;
  price: number;
  description?: string;
  from?: string; // current item name to update (keeps its photo and id)
  image?: string; // photo for a new item
};

const RUDRA_MENU: RudraItem[] = [
  // Starters
  { category: "Starters", name: "Masala Manchurian", price: 81, from: "Manchurian Gravy" }, // 70
  { category: "Starters", name: "Soyabean Chilli", price: 115, from: "Soyabean Chilli" }, // 100
  { category: "Starters", name: "Paneer Chilli", price: 173, from: "Paneer chilli" }, // 150
  // Soups
  { category: "Soups", name: "Manchow Soup", price: 58, from: "Manchow soup" }, // 50
  { category: "Soups", name: "Tomato Soup", price: 58, from: "Tomato soup" }, // 50
  { category: "Soups", name: "Manchurian Soup", price: 81, from: "Manchurian soup" }, // 70
  // Rice
  { category: "Rice", name: "Fried Rice (Half)", price: 81, description: "Half", from: "Fried rice (Half)" }, // 70
  { category: "Rice", name: "Fried Rice (Full)", price: 138, description: "Full", from: "Fried rice (Full)" }, // 120
  { category: "Rice", name: "Shejwan Rice (Half)", price: 104, description: "Half", from: "Shejwan rice (Half)" }, // 90
  { category: "Rice", name: "Shejwan Rice (Full)", price: 150, description: "Full", from: "Shejwan rice (Full)" }, // 130
  { category: "Rice", name: "Manchurian Fried Rice (Half)", price: 115, description: "Half", from: "Manchurian fried rice (Half)" }, // 100
  { category: "Rice", name: "Manchurian Fried Rice (Full)", price: 161, description: "Full", from: "Manchurian fried rice (Full)" }, // 140
  { category: "Rice", name: "Paneer Fried Rice (Half)", price: 115, description: "Half", image: IMG("v1789578582/tywzzz5rh") }, // 100
  { category: "Rice", name: "Paneer Fried Rice (Full)", price: 173, description: "Full", image: IMG("v1789578565/sw6dxgvou") }, // 150
  // Noodles
  { category: "Noodles", name: "Hakka Noodles (Half)", price: 81, description: "Half", from: "Hakka noodles (Half)" }, // 70
  { category: "Noodles", name: "Hakka Noodles (Full)", price: 138, description: "Full", from: "Hakka noodles (Full)" }, // 120
  { category: "Noodles", name: "Shejwan Noodles (Half)", price: 104, description: "Half", from: "Shejwan noodles (Half)" }, // 90
  { category: "Noodles", name: "Shejwan Noodles (Full)", price: 150, description: "Full", from: "Shejwan noodles (Full)" }, // 130
  { category: "Noodles", name: "Manchurian Shejwan Noodles (Half)", price: 115, description: "Half", from: "Manchurian Shejwan noodles (Half)" }, // 100
  { category: "Noodles", name: "Manchurian Shejwan Noodles (Full)", price: 161, description: "Full", from: "Manchurian Shejwan noodles (Full)" }, // 140
  { category: "Noodles", name: "Paneer Shejwan Noodles (Half)", price: 115, description: "Half", from: "Paneer Shejwan noodles (Half)" }, // 100
  { category: "Noodles", name: "Paneer Shejwan Noodles (Full)", price: 173, description: "Full", from: "Paneer Shejwan noodles (Full)" }, // 150
  // Specials
  { category: "Specials", name: "Special Chinese Bhel", price: 115, image: "/images/menu-items/chinese_bhel.jpg" }, // 100
  { category: "Specials", name: "Special Triple Rice (Half)", price: 115, description: "Half", image: IMG("v1789578634/irheo1nmo") }, // 100
  { category: "Specials", name: "Special Triple Rice (Full)", price: 173, description: "Full", image: IMG("v1789578553/dphphesu9") }, // 150
  { category: "Specials", name: "Special Triple Noodles (Half)", price: 115, description: "Half", image: IMG("v1789578581/t3aqfr9sy") }, // 100
  { category: "Specials", name: "Special Triple Noodles (Full)", price: 173, description: "Full", image: IMG("v1789578580/xdlfxycpf") }, // 150
  // Potato spring rolls
  { category: "Potato Spring Rolls", name: "Peri Peri Mayo", price: 81, from: "Peri Peri Mayo" }, // 70
  { category: "Potato Spring Rolls", name: "Peri Peri Cheese", price: 115, from: "Peri Peri Cheese" }, // 100
  { category: "Potato Spring Rolls", name: "Tandoori Sauce", price: 115, from: "Tandoori Sauce" }, // 100
  { category: "Potato Spring Rolls", name: "Special Potato Spring Roll", price: 173, from: "Special potato spring roll" }, // 150
];

async function updateRudraMenu() {
  await db.transaction(async (tx) => {
    const current = await tx.select().from(streetFoodItems).where(eq(streetFoodItems.providerId, RUDRA_ID));
    if (current.length === 0) {
      console.log("[data-migration] Rudra stall has no items here, skipping menu update");
      return;
    }
    const byName = new Map(current.map((i) => [i.name.trim().toLowerCase(), i]));
    const kept = new Set<string>();

    for (const item of RUDRA_MENU) {
      // Match the current item by its card name first (a menu already updated), else by its old name.
      const existing = byName.get(item.name.toLowerCase()) ?? (item.from ? byName.get(item.from.toLowerCase()) : undefined);
      const values = {
        name: item.name,
        category: item.category,
        price: String(item.price),
        description: item.description ?? null,
        isVeg: true,
        isAvailable: true,
      };
      if (existing && !kept.has(existing.id)) {
        kept.add(existing.id);
        await tx.update(streetFoodItems).set(values).where(eq(streetFoodItems.id, existing.id));
      } else {
        await tx.insert(streetFoodItems).values({
          ...values,
          providerId: RUDRA_ID,
          imageUrl: item.image ?? (existing?.imageUrl || null),
        });
      }
    }

    // Everything not on the new card (pav bhaji, tava pulav, butter pav) is removed.
    // Past orders keep their own copy of item names and prices, so they are unaffected.
    for (const old of current) {
      if (!kept.has(old.id)) {
        await tx.delete(streetFoodItems).where(eq(streetFoodItems.id, old.id));
      }
    }
    console.log(`[data-migration] Rudra menu: ${RUDRA_MENU.length} items, ${kept.size} updated, ${current.length - kept.size} removed`);
  });
}

// ---------------------------------------------------------------------------
// Café of Joy: undo the Nov 2026 menu-card changes (card prices +15%, Black Coffee added, items not
// on the card hidden). The owner asked for the menu to stay as it was. Each part is undone only if
// that change was applied on this database; a price the vendor has changed since is left alone.
// ---------------------------------------------------------------------------
const CAFE_OF_JOY_PRICE_CHANGES: { name: string; was: number; changedTo: number }[] = [
  { name: "Hot Coffee", was: 20, changedTo: 23 },
  { name: "Haldi Milk", was: 20, changedTo: 29 },
  { name: "Normal Cold Coffee", was: 50, changedTo: 58 },
  { name: "Thick Cold Coffee", was: 60, changedTo: 69 },
  { name: "Cold Coffee with Crush", was: 70, changedTo: 81 },
  { name: "Cold Coffee with Ice Cream", was: 80, changedTo: 92 },
];
const CAFE_OF_JOY_KEPT = /^(hot coffee|black coffee|haldi milk|normal cold coffee|thick cold coffee|cold coffee with crush|cold coffee with ice cream|salted fries|french fries|iced? tea|lemon tea|orange juice|coffee|espresso|americano|cappuccino|latte|mocha|caramel latte|milk ?shake|.+ shake)$/;

const wasApplied = async (name: string) =>
  Boolean((await pool.query(`SELECT 1 FROM app_data_migrations WHERE name = $1`, [name])).rowCount);

async function undoCafeOfJoyCardChanges() {
  const [cafe] = await db.select().from(serviceProviders).where(ilike(serviceProviders.businessName, "%of joy%"));
  if (!cafe) return;
  const pricesChanged = await wasApplied("2026-11-cafe-of-joy-menu-card-plus-15pct");
  const itemsHidden = await wasApplied("2026-11-cafe-of-joy-hide-off-card-items");
  if (!pricesChanged && !itemsHidden) {
    console.log("[data-migration] Café of Joy card changes were never applied here, nothing to undo");
    return;
  }
  await db.transaction(async (tx) => {
    const items = await tx.select().from(restaurantMenuItems).where(eq(restaurantMenuItems.providerId, cafe.id));
    let restored = 0;
    let shown = 0;
    if (pricesChanged) {
      for (const change of CAFE_OF_JOY_PRICE_CHANGES) {
        const item = items.find((i) => i.name.trim().toLowerCase() === change.name.toLowerCase());
        if (item && Number(item.price) === change.changedTo) {
          await tx.update(restaurantMenuItems).set({ price: String(change.was) }).where(eq(restaurantMenuItems.id, item.id));
          restored++;
        }
      }
      // Black Coffee was added by that change; past orders keep their own copy of the item.
      for (const item of items.filter((i) => i.name.trim().toLowerCase() === "black coffee")) {
        await tx.delete(restaurantMenuItems).where(eq(restaurantMenuItems.id, item.id));
      }
    }
    if (itemsHidden) {
      for (const item of items) {
        if (item.isAvailable === false && !CAFE_OF_JOY_KEPT.test(item.name.trim().toLowerCase())) {
          await tx.update(restaurantMenuItems).set({ isAvailable: true }).where(eq(restaurantMenuItems.id, item.id));
          shown++;
        }
      }
    }
    console.log(`[data-migration] Café of Joy card changes undone: ${restored} prices restored, ${shown} items shown again`);
  });
}

// ---------------------------------------------------------------------------
// Biryani King (new restaurant, Dec 2026): first menu. It sells one biryani (Chicken Dum Biryani) in two sizes.
// Customer price = restaurant's card price + ₹30. The card price is saved as the
// restaurant price, so the admin panel and rider settlement show what the restaurant gets.
// ---------------------------------------------------------------------------
const BIRYANI_KING_ID = "wa9xz5qu39gynck3nv4t448a";
const BIRYANI_KING_MENU = [
  { name: "Chicken Dum Biryani (Full)", description: "Full plate", cardPrice: 140 },
  { name: "Chicken Dum Biryani (Half)", description: "Half plate", cardPrice: 100 },
];
const BIRYANI_KING_MARKUP = 30;

async function addBiryaniKingMenu() {
  await db.transaction(async (tx) => {
    const [shop] = await tx.select({ id: serviceProviders.id }).from(serviceProviders).where(eq(serviceProviders.id, BIRYANI_KING_ID));
    if (!shop) {
      console.log("[data-migration] Biryani King not found here, skipping menu");
      return;
    }
    for (const item of BIRYANI_KING_MENU) {
      const [existing] = await tx.select().from(restaurantMenuItems)
        .where(and(eq(restaurantMenuItems.providerId, BIRYANI_KING_ID), ilike(restaurantMenuItems.name, item.name)));
      if (existing) continue; // already on the menu (added by hand): leave it
      const [created] = await tx.insert(restaurantMenuItems).values({
        providerId: BIRYANI_KING_ID,
        name: item.name,
        description: item.description,
        category: "Biryani",
        cuisine: "Biryani",
        price: String(item.cardPrice + BIRYANI_KING_MARKUP),
        isVeg: false,
        isAvailable: true,
      }).returning();
      await tx.insert(menuItemRestaurantPrices).values({ itemId: created.id, restaurantPrice: String(item.cardPrice) });
    }
    console.log("[data-migration] Biryani King menu added: Full ₹170 (card ₹140), Half ₹130 (card ₹100)");
  });
}

// Biryani King's full Chicken Dum Biryani in the home screen's "Popular food near you" row.
async function markBiryaniKingFullPopular() {
  const updated = await db.update(restaurantMenuItems)
    .set({ isPopular: true, popularOrder: 1 })
    .where(and(eq(restaurantMenuItems.providerId, BIRYANI_KING_ID), ilike(restaurantMenuItems.name, "Chicken Dum Biryani (Full)")))
    .returning({ id: restaurantMenuItems.id });
  console.log(`[data-migration] Biryani King full biryani marked popular: ${updated.length} item(s)`);
}

// Biryani King: menu descriptions for both sizes. Only replaces the placeholder text
// ("Full plate" / "Half plate"), so a description the restaurant writes later is kept.
const BIRYANI_KING_DESCRIPTIONS = [
  {
    name: "Chicken Dum Biryani (Full)",
    placeholder: "Full plate",
    description: "Our best seller. Tender chicken and fragrant rice slow-cooked together on dum, so every grain soaks up the spices. Full plate, a filling meal.",
  },
  {
    name: "Chicken Dum Biryani (Half)",
    placeholder: "Half plate",
    description: "The same slow-cooked dum biryani with tender chicken and spiced, fragrant rice, in a half plate. Just right for a lighter meal.",
  },
];

async function describeBiryaniKingMenu() {
  let changed = 0;
  for (const item of BIRYANI_KING_DESCRIPTIONS) {
    const rows = await db.update(restaurantMenuItems)
      .set({ description: item.description })
      .where(and(
        eq(restaurantMenuItems.providerId, BIRYANI_KING_ID),
        ilike(restaurantMenuItems.name, item.name),
        eq(restaurantMenuItems.description, item.placeholder),
      ))
      .returning({ id: restaurantMenuItems.id });
    changed += rows.length;
  }
  console.log(`[data-migration] Biryani King descriptions updated: ${changed} item(s)`);
}

// Admin account main_branch: sign out of every device (Dec 2026). Removes all its login sessions
// and its saved notification devices, so old phones stop getting admin order alerts. The next
// login on a phone registers it again.
async function logoutMainBranchEverywhere() {
  const admin = await pool.query(`SELECT id FROM users WHERE username = 'main_branch'`);
  const id = admin.rows[0]?.id;
  if (!id) {
    console.log("[data-migration] main_branch not found, nothing to sign out");
    return;
  }
  const sessions = await pool.query(`DELETE FROM "session" WHERE sess::jsonb->>'userId' = $1`, [id]);
  await pool.query(`UPDATE users SET fcm_token = NULL, fcm_tokens = NULL WHERE id = $1`, [id]);
  console.log(`[data-migration] main_branch signed out of ${sessions.rowCount} session(s); notification devices cleared`);
}

// ---------------------------------------------------------------------------
// Dec 2026: restaurant prices go from menu card +15% to menu card +12%.
// - Dish with a menu card price (menu_item_restaurant_prices): card x 1.12.
// - Dish without one: its price is taken to be card +15%, so price / 1.15 x 1.12.
// Rounded to the whole rupee. A price is only ever lowered, never raised (dishes
// already at +10% or at card price stay as they are). Left out: Biryani King and
// Yash Biryani (own markups), and dishes without a card price in Ganga Grand and
// Abhiruchi (their markups are mixed). Street food is not included. What Shirur
// Express pays the restaurants is not changed.
// ---------------------------------------------------------------------------
const CARD_PLUS_12_PLAN_SQL = `
  WITH card AS (
    SELECT DISTINCT ON (item_id) item_id, restaurant_price AS card
    FROM menu_item_restaurant_prices
    WHERE effective_from <= now()
    ORDER BY item_id, effective_from DESC
  ),
  plan AS (
    SELECT m.id, m.provider_id, m.price AS old_price, COALESCE(c.card > 0, false) AS from_card,
      CASE WHEN c.card > 0 THEN GREATEST(1, ROUND(c.card * 1.12))
           ELSE GREATEST(1, ROUND(m.price / 1.15 * 1.12)) END AS new_price
    FROM restaurant_menu_items m
    JOIN service_providers sp ON sp.id = m.provider_id
    LEFT JOIN card c ON c.item_id = m.id
    WHERE m.price > 0
      AND m.provider_id NOT IN ('wa9xz5qu39gynck3nv4t448a', 'g8o1gj9mx1pg8xshkcwu5vkj') -- Biryani King, Yash Biryani
      AND (c.card > 0 OR m.provider_id NOT IN ('s7f2xhvq5tdzcpoi89stmdjq', 'bqmtxfria70cy3eze4ls88qt')) -- Ganga Grand, Abhiruchi
  )
  SELECT * FROM plan WHERE new_price < old_price
`;

async function restaurantPricesCardPlus12() {
  const result = await pool.query(
    `UPDATE restaurant_menu_items m SET price = p.new_price
     FROM (${CARD_PLUS_12_PLAN_SQL}) p
     WHERE m.id = p.id`,
  );
  console.log(`[data-migration] Restaurant prices card +15% -> +12%: ${result.rowCount} dishes lowered`);
}

// ---------------------------------------------------------------------------
// Dec 12 2026: restaurant prices go back from menu card +12% to menu card +15%.
// Undoes the +12% change above (and the Ganga Grand card at +12%):
// - Dish with a menu card price: only if it is at card +12% right now
//   (price = card x 1.12, rounded), it becomes card x 1.15. Dishes at another
//   price (card price, +10%, a price the restaurant set later) are left alone.
// - Dish without one: its price was lowered by price / 1.15 x 1.12, so it goes
//   back up by price / 1.12 x 1.15.
// Rounded to the whole rupee (half up). A price is only ever raised, never lowered.
// Left out, same as the +12% change: Biryani King and Yash Biryani (own prices),
// dishes without a card price in Ganga Grand and Abhiruchi, and street food.
// What Shirur Express pays the restaurants is not changed.
// ---------------------------------------------------------------------------
export const CARD_PLUS_15_PLAN_SQL = `
  WITH card AS (
    SELECT DISTINCT ON (item_id) item_id, restaurant_price AS card
    FROM menu_item_restaurant_prices
    WHERE effective_from <= now()
    ORDER BY item_id, effective_from DESC
  ),
  plan AS (
    SELECT m.id, m.provider_id, sp.business_name, m.name, m.price AS old_price,
      COALESCE(c.card > 0, false) AS from_card, c.card,
      CASE WHEN c.card > 0 THEN GREATEST(1, ROUND(c.card * 1.15))
           ELSE GREATEST(1, ROUND(m.price / 1.12 * 1.15)) END AS new_price
    FROM restaurant_menu_items m
    JOIN service_providers sp ON sp.id = m.provider_id
    LEFT JOIN card c ON c.item_id = m.id
    WHERE m.price > 0
      AND m.provider_id NOT IN ('wa9xz5qu39gynck3nv4t448a', 'g8o1gj9mx1pg8xshkcwu5vkj') -- Biryani King, Yash Biryani
      AND (
        (c.card > 0 AND m.price = GREATEST(1, ROUND(c.card * 1.12))) -- at card +12% now
        OR (COALESCE(c.card, 0) <= 0
            AND m.provider_id NOT IN ('s7f2xhvq5tdzcpoi89stmdjq', 'bqmtxfria70cy3eze4ls88qt')) -- Ganga Grand, Abhiruchi
      )
  )
  SELECT * FROM plan WHERE new_price > old_price
`;

async function restaurantPricesCardPlus15() {
  const result = await pool.query(
    `UPDATE restaurant_menu_items m SET price = p.new_price
     FROM (${CARD_PLUS_15_PLAN_SQL}) p
     WHERE m.id = p.id`,
  );
  console.log(`[data-migration] Restaurant prices card +12% -> +15%: ${result.rowCount} dishes raised`);
}

// Sadguru: "Sabudana Khichadi" showed a photo of parathas. It gets the sabudana khichadi photo
// (the one on its "Sabudana Vada"). Only changed if it still has the paratha photo.
async function fixSadguruKhichadiPhoto() {
  const KHICHADI_ID = "z74u9opv6qfecvrmbycb0fwj";
  const PARATHA_PHOTO = "f3zo8axqapit00c9pnpc";
  const KHICHADI_PHOTO = "https://res.cloudinary.com/mlijtrrb/image/upload/f_auto,q_auto,c_limit,w_500/v1789578778/cji0vkztvkxfodg52s10.png";
  const [item] = await db.select().from(restaurantMenuItems).where(eq(restaurantMenuItems.id, KHICHADI_ID));
  if (!item || !(item.imageUrl || "").includes(PARATHA_PHOTO)) {
    console.log("[data-migration] Sadguru khichadi photo already changed, skipping");
    return;
  }
  await db.update(restaurantMenuItems).set({ imageUrl: KHICHADI_PHOTO }).where(eq(restaurantMenuItems.id, KHICHADI_ID));
  console.log("[data-migration] Sadguru Sabudana Khichadi now shows the khichadi photo");
}

// ---------------------------------------------------------------------------
// Restaurant listing (Dec 21, 2026): Cafe of Joy 3rd, Nikhara 4th, Biryani King 5th. The others
// keep their order around them and are renumbered 1, 2, 3 … in that order.
// ---------------------------------------------------------------------------
const CAFE_OF_JOY_ID = "w8kernbbl90x8syvht2z0rt7";
const NIKHARA_ID = "vbommp2r09kny23sxu43tijt";

async function cafeOfJoyNikharaBiryaniKingTop() {
  const [cafe] = await db.select({ categoryId: serviceProviders.categoryId }).from(serviceProviders).where(eq(serviceProviders.id, CAFE_OF_JOY_ID));
  if (!cafe) {
    console.warn("[data-migration] Cafe of Joy not found; restaurant order unchanged");
    return;
  }
  const rows = await db
    .select({ id: serviceProviders.id, displayOrder: serviceProviders.displayOrder })
    .from(serviceProviders)
    .where(eq(serviceProviders.categoryId, cafe.categoryId));
  // Same order as the listing: numbered ones first (lowest first), unnumbered (0) last.
  const rank = (n: number | null) => (n && n > 0 ? n : 9999);
  const ordered = rows
    .filter((r) => r.id !== CAFE_OF_JOY_ID && r.id !== NIKHARA_ID && r.id !== BIRYANI_KING_ID)
    .sort((a, b) => rank(a.displayOrder) - rank(b.displayOrder));
  const numbered = ordered.filter((r) => (r.displayOrder || 0) > 0).map((r) => r.id);
  const moved = [CAFE_OF_JOY_ID, NIKHARA_ID, BIRYANI_KING_ID].filter((id) => rows.some((r) => r.id === id));
  const final = [...numbered.slice(0, 2), ...moved, ...numbered.slice(2)];
  for (let i = 0; i < final.length; i++) {
    await db.update(serviceProviders).set({ displayOrder: i + 1 }).where(eq(serviceProviders.id, final[i]));
  }
  console.log(`[data-migration] Restaurant listing renumbered: Cafe of Joy 3rd, Nikhara 4th, Biryani King 5th (${final.length} restaurants)`);
}

// ---------------------------------------------------------------------------
// Cafe of Joy "Joy Meal" combo (Dec 2026): Veg Burger + Salted Fries + Thums Up
// for ₹128. It's an ordinary dish, so the home banner popup adds it to the cart.
// ---------------------------------------------------------------------------
// What the delivery partner pays Cafe of Joy at the counter (server only, never sent to customers).
const JOY_MEAL_COUNTER_PRICE = 90;

async function addCafeOfJoyJoyMeal() {
  const [shop] = await db.select({ id: serviceProviders.id }).from(serviceProviders).where(eq(serviceProviders.id, JOY_MEAL.providerId));
  if (!shop) {
    console.log("[data-migration] Cafe of Joy not found here, skipping Joy Meal");
    return;
  }
  const [existing] = await db.select({ id: restaurantMenuItems.id }).from(restaurantMenuItems)
    .where(and(eq(restaurantMenuItems.providerId, JOY_MEAL.providerId), ilike(restaurantMenuItems.name, JOY_MEAL.dishName)));
  if (existing) return;
  const [created] = await db.insert(restaurantMenuItems).values({
    providerId: JOY_MEAL.providerId,
    name: JOY_MEAL.dishName,
    description: "Combo offer: 1 Veg Burger, 1 Salted Fries and 1 Thums Up",
    category: "Combo Offers",
    imageUrl: `https://shirur-express.onrender.com${JOY_MEAL.image}`,
    price: JOY_MEAL.price.toFixed(2),
    isVeg: true,
    isAvailable: true,
  }).returning({ id: restaurantMenuItems.id });
  // What the delivery partner pays Cafe of Joy at the counter.
  await db.insert(menuItemRestaurantPrices).values({ itemId: created.id, restaurantPrice: JOY_MEAL_COUNTER_PRICE.toFixed(2) });
  console.log(`[data-migration] Cafe of Joy: Joy Meal combo added at ₹${JOY_MEAL.price} (counter price ₹${JOY_MEAL_COUNTER_PRICE})`);
}

// ---------------------------------------------------------------------------
// Woodland Cafe Christmas combos (24 & 25 Dec 2026): Veg Cheese Burger + Thums Up 200 ml
// for ₹79 and Mixed Veg Pizza + Thums Up 200 ml for ₹124. Ordinary dishes; the menu
// hides them and orders refuse them outside their dates (shared/offers.ts).
// ---------------------------------------------------------------------------
async function addComboDish(offer: ComboOffer) {
  const [shop] = await db.select({ id: serviceProviders.id }).from(serviceProviders).where(eq(serviceProviders.id, offer.providerId));
  if (!shop) {
    console.log(`[data-migration] ${offer.shopName} not found here, skipping ${offer.title}`);
    return;
  }
  const [existing] = await db.select({ id: restaurantMenuItems.id }).from(restaurantMenuItems)
    .where(and(eq(restaurantMenuItems.providerId, offer.providerId), ilike(restaurantMenuItems.name, offer.dishName)));
  if (existing) return;
  await db.insert(restaurantMenuItems).values({
    providerId: offer.providerId,
    name: offer.dishName,
    description: offer.description || offer.title,
    category: "Combo Offers",
    imageUrl: `https://shirur-express.onrender.com${offer.image}`,
    price: offer.price.toFixed(2),
    isVeg: true,
    isAvailable: true,
  });
  console.log(`[data-migration] ${offer.shopName}: ${offer.title} added at ₹${offer.price}`);
}

async function addWoodlandChristmasCombos() {
  await addComboDish(WOODLAND_BURGER_COMBO);
  await addComboDish(WOODLAND_PIZZA_COMBO);
}

// Rename shops: "Pocket Cafe" → "Pokket Cafe", "Elite Kuice and Snacks" → "Elite Juice and Snacks".
// Matched by pattern since the exact stored spelling may vary; skipped unless exactly one shop matches.
async function renamePokketAndElite() {
  const renames = [
    { pattern: "%pocket%", name: "Pokket Cafe" },
    { pattern: "%elite%snacks%", name: "Elite Juice and Snacks" },
  ];
  for (const r of renames) {
    const found = await db.select({ id: serviceProviders.id, businessName: serviceProviders.businessName })
      .from(serviceProviders).where(ilike(serviceProviders.businessName, r.pattern));
    if (found.length !== 1) {
      console.warn(`[migration] rename to "${r.name}": ${found.length} shops match ${r.pattern}, skipped`, found.map(f => f.businessName));
      continue;
    }
    await db.update(serviceProviders).set({ businessName: r.name }).where(eq(serviceProviders.id, found[0].id));
    console.log(`[migration] renamed "${found[0].businessName}" → "${r.name}"`);
  }
}

// Sangram Palace & Banquet Hall charges 5% GST on food (the only shop that does).
async function sangramPalaceGst() {
  const found = await db.select({ id: serviceProviders.id, businessName: serviceProviders.businessName })
    .from(serviceProviders).where(ilike(serviceProviders.businessName, "%sangram%"));
  if (found.length !== 1) {
    console.warn(`[migration] Sangram GST: ${found.length} shops match, skipped`, found.map(f => f.businessName));
    return;
  }
  await db.update(serviceProviders).set({ gstPercent: 5 }).where(eq(serviceProviders.id, found[0].id));
  console.log(`[migration] 5% GST on for "${found[0].businessName}"`);
}

// Hotel Radhika's logo as its profile photo (restaurant cards and menu page).
async function hotelRadhikaLogo() {
  const found = await db.select({ id: serviceProviders.id, businessName: serviceProviders.businessName })
    .from(serviceProviders).where(ilike(serviceProviders.businessName, "%radhika%"));
  if (found.length !== 1) {
    console.warn(`[migration] Hotel Radhika logo: ${found.length} shops match, skipped`, found.map(f => f.businessName));
    return;
  }
  await db.update(serviceProviders)
    .set({ profileImageUrl: "https://shirur-express.onrender.com/images/providers/hotel-radhika.jpg" })
    .where(eq(serviceProviders.id, found[0].id));
}

// Hotel Aaichi Recipe (आईची रेसिपी): its logo as the profile photo.
async function aaichiRecipeLogo() {
  const found = await db.select({ id: serviceProviders.id, businessName: serviceProviders.businessName })
    .from(serviceProviders)
    .where(or(ilike(serviceProviders.businessName, "%आईची%"), ilike(serviceProviders.businessName, "%aaichi%"), ilike(serviceProviders.businessName, "%aai chi%")));
  if (found.length !== 1) {
    console.warn(`[migration] Aaichi Recipe logo: ${found.length} shops match, skipped`, found.map(f => f.businessName));
    return;
  }
  await db.update(serviceProviders)
    .set({ profileImageUrl: "https://shirur-express.onrender.com/images/providers/aaichi-recipe.jpg" })
    .where(eq(serviceProviders.id, found[0].id));
}

const MIGRATIONS: Migration[] = [
  { name: "2026-11-rudra-new-menu-card-plus-15pct", run: updateRudraMenu },
  // Applied again (Nov 21): the live menu didn't match the card. Makes it exactly the card +15%.
  { name: "2026-11-21-rudra-menu-card-reapply", run: updateRudraMenu },
  { name: "2026-11-cafe-of-joy-undo-card-changes", run: undoCafeOfJoyCardChanges },
  { name: "2026-12-biryani-king-first-menu", run: addBiryaniKingMenu },
  { name: "2026-12-biryani-king-full-popular", run: markBiryaniKingFullPopular },
  { name: "2026-12-biryani-king-descriptions", run: describeBiryaniKingMenu },
  { name: "2026-12-03-main-branch-logout-all-devices", run: logoutMainBranchEverywhere },
  { name: "2026-12-04-sadguru-khichadi-photo", run: fixSadguruKhichadiPhoto },
  { name: "2026-12-04-restaurant-prices-card-plus-12pct", run: restaurantPricesCardPlus12 },
  { name: "2026-12-05-ganga-grand-menu-card-plus-12pct", run: updateGangaGrandMenuCard },
  { name: "2026-12-12-restaurant-prices-card-plus-15pct", run: restaurantPricesCardPlus15 },
  { name: "2026-12-21-cafe-of-joy-3rd-nikhara-4th-biryani-king-5th", run: cafeOfJoyNikharaBiryaniKingTop },
  { name: "2026-12-21-cafe-of-joy-joy-meal-combo", run: addCafeOfJoyJoyMeal },
  { name: "2026-12-23-woodland-christmas-combos", run: addWoodlandChristmasCombos },
  { name: "2026-12-27-sadguru-menu-card-plus-15pct", run: updateSadguruMenuCard },
  { name: "2026-12-28-rename-pokket-cafe-elite-juice", run: renamePokketAndElite },
  { name: "2026-12-28-sangram-palace-gst-5pct", run: sangramPalaceGst },
  { name: "2026-12-28-hotel-radhika-logo", run: hotelRadhikaLogo },
  { name: "2026-12-28-aaichi-recipe-logo", run: aaichiRecipeLogo },
  { name: "2026-12-30-elite-menu-card-plus-15pct", run: updateEliteMenuCard },
  { name: "2026-12-31-abhiruchi-menu-card-plus-15pct", run: updateAbhiruchiMenuCard },
  // Aroma Cafe: closed until Jan 2, 8 AM.
  { name: "2027-01-01-aroma-cafe-closed-until-jan-2-8am", run: () => closeShopUntil("vzqcfcvxgi7hg1y38q4r78c6", new Date("2027-01-02T08:00:00+05:30")) },
];

export async function runDataMigrations() {
  try {
    await pool.query(
      `CREATE TABLE IF NOT EXISTS app_data_migrations (name text PRIMARY KEY, applied_at timestamp DEFAULT now())`,
    );
    for (const m of MIGRATIONS) {
      const done = await pool.query(`SELECT 1 FROM app_data_migrations WHERE name = $1`, [m.name]);
      if (done.rowCount) continue;
      console.log(`[data-migration] running ${m.name}`);
      await m.run();
      await pool.query(`INSERT INTO app_data_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING`, [m.name]);
    }
  } catch (err) {
    // Never block the server from starting because of a data change.
    console.error("[data-migration] failed:", err);
  }
}
