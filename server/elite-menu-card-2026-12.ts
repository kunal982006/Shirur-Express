// Elite Juice and Snacks: new prices from the shop's menu card (Dec 30 2026).
// Customer price = card price x 1.12 (rounded to the whole rupee). What Shirur Express pays
// the shop (menu_item_restaurant_prices) = the card price.
// Dishes are matched by the exact name in the app; dishes not on the card are left as they are.

import { db } from "./db";
import { menuItemRestaurantPrices, restaurantMenuItems } from "../shared/schema";
import { desc, eq } from "drizzle-orm";

const ELITE_ID = "oig6pewj42lgbrh65va882ht";

// The card calls this Elite Special a mastani; the app had it as a milk shake.
const OLD_GOOD_NIGHT = "Good Night Dry Fruit Milk Shake";
const NEW_GOOD_NIGHT = "Good Night Dry Fruit Mastani";

/** Name in the app -> price printed on the card. */
export const ELITE_CARD: Record<string, number> = {
  // Fries
  "Salted Fries": 110, "Peri Peri French Fries": 120, "Special Loaded Fries": 170, "Crunchy Finger": 140,
  // Sandwiches
  "Cheese Sandwich": 100, "Chutney Sandwich": 70, "Veg Club Sandwich": 120, "Bread Butter": 50,
  // Grills
  "Cheese Grill": 120, "Veg Cheese Grill Sandwich": 130, "Cheese Chilly Grill": 130, "Veg Mayo Grill (Mayonnaise)": 140,
  "Paneer Makhani Grill": 150, "Chocolate Grill Sandwich": 120, "Chocolate Cheese Grill Sandwich": 150,
  "Elite Special Loaded Grill Sandwich": 180,
  // Ice-Cream (Scoop)
  "Vanilla Ice-Cream": 30, "Strawberry Ice-Cream": 30, "Pista Ice-Cream": 30, "Kesar Pista Ice-Cream": 60,
  "Butter Scotch Ice-Cream": 50, "Anjeer Ice-Cream": 70, "Black Current Ice-Cream": 50, "Sitafal Ice-Cream (Seasonal)": 70,
  "Rajbhog Ice-Cream": 70, "American Nuts Ice-Cream": 50, "Chocolate Ice-Cream": 50,
  // Novelties
  "Cassatta": 60, "Matka Kulfi": 60, "Malai Kulfi": 40, "Chocobar": 30, "Raspberry Dolly": 20, "Mango Dolly": 20,
  "Zulu Bar": 50, "Block Buster Candy": 70,
  // Cone
  "Butter Scotch Cone": 35, "Chocolate Cone": 50, "Raspberry Cone": 40, "Dark Chocolate Cone": 50,
  "Block Buster Cone": 100, "World Cone": 100,
  // Espresso
  "Espresso Coffee": 100, "Hot Chocolate": 120,
  // Seasonal Special
  "Fresh Mango Sundae": 240, "Mango Blast": 200, "Fresh Strawberry Blast": 160, "Fresh Strawberry Sundae": 200,
  // Mixtures
  "Choco Cafe": 80, "Chiku Chocolate": 100, "Mango Rose": 110,
  // Sundaes
  "Single Sundae": 90, "Double Sundae": 130, "Triple Sundae": 170,
  // Drinks
  "Cold Drinks": 50, "Lassi": 70, "Special Lassi": 110,
  // Fresh Juice
  "Sweet Lime (Mosambi) Juice": 70, "Orange Juice": 70, "Ganga-Jamuna Juice": 70, "Pomegranate Juice": 70,
  "Water Melon Juice": 70, "Pineapple Juice": 70, "Jamun Juice": 160,
  // Fresh Fruit Pulp, Elite Special, Shots
  "Jamun Thick Shake": 180, "Sitafal Thick Shake": 160, [NEW_GOOD_NIGHT]: 280, "Jamun Shots": 40,
  // Mastani
  "Mango Mastani": 140, "Mix Fruit Mastani": 130, "Chickoo Mastani": 130, "Rose Mastani": 120, "Strawberry Mastani": 120,
  "Pista Mastani": 150, "Vanilla Mastani": 130, "Sitafal Mastani": 190, "Butter Scotch Mastani": 130,
  "Chocolate Mastani": 120, "Special Cold Coffee": 120,
  // Fresh Fruit Milk Shakes
  "Mix Fruit Milk Shake": 80, "Chiku Milk Shake": 80, "Mango Milk Shake": 90, "Apple Milk Shake": 80,
  "Pineapple Milk Shake": 80, "Banana Milk Shake": 70, "Papaya Milk Shake": 70,
  // Milk Shakes
  "Rose Milk Shake": 80, "Strawberry Milk Shake": 80, "Pista Milk Shake": 100, "Vanilla Milk Shake": 90,
  "Thandai Milk Shake": 120, "Butter Scotch Milk Shake": 90, "Black Current Milk Shake": 90,
  // Chocolate
  "Chocolate Milk Shake": 60, "Cold Coffee": 60, "Oreo Shake": 100, "Oreo Overload Shake": 150, "Cold Brew (frappe)": 140,
};

export const eliteCustomerPrice = (card: number) => Math.round((card * 112) / 100);

/** The dish's name on the card. */
export const eliteCardName = (name: string) => (name.trim() === OLD_GOOD_NIGHT ? NEW_GOOD_NIGHT : name.trim());

export async function updateEliteMenuCard() {
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(restaurantMenuItems).where(eq(restaurantMenuItems.providerId, ELITE_ID));
    let matched = 0;
    for (const row of rows) {
      const name = eliteCardName(row.name);
      const card = ELITE_CARD[name];
      if (!card) continue;
      matched++;
      await tx.update(restaurantMenuItems)
        .set({ name, price: eliteCustomerPrice(card).toFixed(2) })
        .where(eq(restaurantMenuItems.id, row.id));
      // Past orders keep the old shop price: a new row applies from now on.
      const [latest] = await tx.select().from(menuItemRestaurantPrices)
        .where(eq(menuItemRestaurantPrices.itemId, row.id))
        .orderBy(desc(menuItemRestaurantPrices.effectiveFrom)).limit(1);
      if (!latest || Number(latest.restaurantPrice) !== card) {
        await tx.insert(menuItemRestaurantPrices).values({ itemId: row.id, restaurantPrice: card.toFixed(2) });
      }
    }
    console.log(`[data-migration] Elite menu card: ${matched} of ${rows.length} dishes repriced`);
  });
}
