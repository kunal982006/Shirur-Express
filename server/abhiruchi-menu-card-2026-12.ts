// Hotel Abhiruchi Dosa: new prices from the shop's menu card (Dec 31 2026).
// Customer price = card price x 1.15 (rounded to the whole rupee). What Shirur Express pays
// the shop (menu_item_restaurant_prices) = the card price.
// Dishes are matched by the exact name in the app; dishes not on the card are left as they are.

import { db } from "./db";
import { menuItemRestaurantPrices, restaurantMenuItems } from "../shared/schema";
import { desc, eq } from "drizzle-orm";

const ABHIRUCHI_ID = "bqmtxfria70cy3eze4ls88qt";

/** Name in the app -> price printed on the card. */
export const ABHIRUCHI_CARD: Record<string, number> = {
  // Cheese Ghee Special Dosa
  "Jumbo Ghee Paper Dosa (4 Feet)": 250, "Cheese Roll Dosa": 190, "Schezwan Cheese Cut Dosa": 150, "Mysore Cheese Cut Dosa": 150,
  "Green Cheese Cut Dosa": 150, "Cheese Cut Dosa": 130, "Ghee Paper Dosa": 140, "Chatani Cheese Dosa": 120,
  "Set Cheese Dosa (3 Pes.)": 150, "Sponge Cheese Dosa (2 Pes.)": 120, "Schezwan Cheese Dosa": 120, "Mysore Cheese Dosa": 120,
  "Green Cheese Dosa": 120, "Cheese Masala Dosa": 120,
  // Podi Cheese Dosa
  "Podi Cheese Dosa": 130, "Cheese Green Podi Dosa": 130, "Cheese Schezwan Podi Dosa": 150, "Cheese Mysore Podi Dosa": 150,
  // Podi Dosa
  "Podi Dosa": 100, "Green Podi Dosa": 120, "Schezwan Podi Dosa": 120, "Mysore Podi Dosa": 120,
  // Butter Dosa
  "Butter Paper Dosa": 110, "Butter Set Dosa (3 Pes.)": 100, "Butter Sponge Dosa (2 Pes.)": 90, "Butter Schezwan Dosa": 90,
  "Butter Mysore Dosa": 90, "Butter Green Dosa": 90, "Butter Chatani Dosa": 100, "Butter Topi Dosa": 90, "Butter Cut Dosa": 110,
  "Butter Masala Dosa": 80,
  // Plain Dosa
  "Masala Dosa (Amboli)": 70, "Loni Dosa": 90, "Chatani Dosa": 90, "Schezwan Dosa": 80, "Mysore Dosa": 80, "Green Dosa": 80,
  "Set Masala Dosa (3 Pes.)": 100, "Sponge Dosa (2 Pes.)": 90, "Paper Dosa": 100, "Topi Dosa": 80, "Ghee Masala Dosa": 90,
  // Abhiruchi Special Uttapam
  "Jain Special Uttapam": 140, "Masala Cheese Uttapam": 130, "Special Cheese Uttapam": 130, "Onion Tomato Cheese Uttapam": 120,
  "Tomato Cheese Uttapam": 110, "Onion Cheese Uttapam": 110,
  // Abhiruchi Butter Uttapam
  "Butter Masala Uttapam": 110, "Butter Onion Tomato Uttapam": 100, "Butter Tomato Uttapam": 90, "Butter Onion Uttapam": 90,
  // Abhiruchi Uttapam
  "Masala Uttapam": 100, "Onion Tomato Uttapam": 100, "Tomato Uttapam": 90, "Onion Uttapam": 90,
  // Pavbhaji
  "Cheese Pavbhaji": 110, "Butter Pavbhaji": 100, "Pavbhaji": 80, "Extra Butter Pav 2 pis.": 20,
  // Idli
  "Idli": 70, "Idli Wada": 80, "Medu Wada": 80,
  // Misal
  "Dahi Misal": 90, "Butter Misal": 90, "Misal": 80, "Extra Pav 2 pis.": 10,
  // Shake
  "Mango Shake": 80, "Strawberry Shake": 80, "Vanilla Shake": 80, "Chocolate Shake": 80, "Cold Coffee": 90,
  // Hot (the card has two curd bowls, 10 and 20; the app sells the 20 one)
  "Special Tea": 25, "Coffee": 30, "Black Tea": 20, "Plain Milk": 25, "Milk Glass": 50, "Curd Bowl": 20,
  // Cold Drink
  "Lassi": 40, "Tak": 30,
};

export const abhiruchiCustomerPrice = (card: number) => Math.round((card * 115) / 100);

export async function updateAbhiruchiMenuCard() {
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(restaurantMenuItems).where(eq(restaurantMenuItems.providerId, ABHIRUCHI_ID));
    let matched = 0;
    for (const row of rows) {
      const card = ABHIRUCHI_CARD[row.name.trim()];
      if (!card) continue;
      matched++;
      await tx.update(restaurantMenuItems)
        .set({ price: abhiruchiCustomerPrice(card).toFixed(2) })
        .where(eq(restaurantMenuItems.id, row.id));
      // Past orders keep the old shop price: a new row applies from now on.
      const [latest] = await tx.select().from(menuItemRestaurantPrices)
        .where(eq(menuItemRestaurantPrices.itemId, row.id))
        .orderBy(desc(menuItemRestaurantPrices.effectiveFrom)).limit(1);
      if (!latest || Number(latest.restaurantPrice) !== card) {
        await tx.insert(menuItemRestaurantPrices).values({ itemId: row.id, restaurantPrice: card.toFixed(2) });
      }
    }
    console.log(`[data-migration] Abhiruchi menu card: ${matched} of ${rows.length} dishes repriced`);
  });
}
