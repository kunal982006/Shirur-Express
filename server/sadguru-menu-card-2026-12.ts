// Sadguru Hotel: price update from the printed menu cards (Dec 27, 2026).
// Customer price = card price x 1.15, rounded to the whole rupee (half up).
// What Shirur Express pays the hotel (menu_item_restaurant_prices) = the card price.
// Only prices change: names, photos, categories and availability stay as they are.
// Dishes are matched by category group + the English name in brackets.

import { db } from "./db";
import { menuItemRestaurantPrices, restaurantMenuItems } from "../shared/schema";
import { desc, eq } from "drizzle-orm";

const SADGURU_ID = "pdz6mm81kz55n7731u7o4ks7";

// English name in the app (the part in brackets, plus any " - Regular" / " - Black Curry") -> card price.
export const SADGURU_CARD: Record<string, number> = {
  // Hot and cold
  "Tea": 15, "Black/Green Tea": 15, "Nescafe": 25, "Milk Glass": 40, "Milk Cup": 25, "Cold Coffee": 50,
  "Spl. Lassi Icecream": 60, "Plain Lassi Half": 30, "Plain Lassi Full": 45, "Masala Tak": 40, "Plain Tak": 30,
  // Milkshake / juice
  "Apple Milk Shake": 60, "Pineapple Milk Shake": 70, "Banana Milk Shake": 50, "Mango Milk Shake": 60,
  "Mosambi Juice": 50, "Pineapple Juice": 60, "Apple Juice": 50,
  // Pizza / burger / sandwich
  "Vegetable Pizza": 140, "Sweet Corn Pizza": 150, "Paneer Tikka Pizza": 160, "Veg Burger": 70, "Veg Cheese Burger": 90,
  "Veg Sandwich": 55, "Veg Cheese Sandwich": 70, "Veg Cheese Grill Sandwich": 90, "Cheese Sandwich": 80,
  "Bread Butter": 40, "Bread Toast Butter": 50, "Bread Slice (2 pcs)": 30,
  // Nashta (photo card)
  "Poha": 30, "Vada Pav": 20, "Patties": 25, "Kanda Bhaji Khekda": 50, "Batata Bhaji": 50, "Kanda Bhaji Gol": 50,
  "Dahi Vada": 70, "Spl. Misal Pav": 100, "Dahi Misal": 90, "Misal Pav": 80, "Single Batata Vada Sambar": 70,
  "Double Batata Vada Sambar": 80, "Single Medu Vada Sambar": 50, "Single Medu Vada (1 pc)": 30, "Double Medu Vada Sambar": 70,
  "Tomato Omelette": 100, "Paneer Pakoda": 110, "Aloo Paratha (Wheat)": 80, "Aloo Paratha (Tandoor)": 70, "Paneer Paratha": 110,
  "Cheese Paratha": 120, "Methi Paratha": 70, "Thecha Paratha": 90, "Aloo Methi Paratha": 80, "Aloo Cheese Paratha": 110,
  "Sabudana Khichadi": 60, "Sabudana Vada": 60, "Finger Chips": 90,
  // Nashta 1-21
  "Sadguru Sp. Pavbhaji": 110, "Pavbhaji": 80, "Paneer Pavbhaji": 90, "Cheese Butter Pavbhaji": 100, "Masala Dosa": 80,
  "Paper Masala Dosa": 140, "Cheese Masala Dosa": 150, "Mysur Masala Dosa": 100, "Mysur Cheese Masala Dosa": 140, "Cut Dosa": 100,
  "Onion Uttappa": 70, "Cheese Onion Uttappa": 90, "Tomato Uttappa": 80, "Onion Tomato Uttappa": 80, "Plain Uttappa": 60,
  "Chatni Wada": 20, "Puri Bhaji": 80, "Extra Puri (1)": 10, "Butter Pav (1)": 10, "Masala Pav (2)": 30, "Single Pav Plain": 5,
  // Tandoor starter 22-27
  "Paneer Tikka Kabab": 210, "Paneer Banjara Kabab": 220, "Veg. Seek Kabab": 200, "Paneer Lemon Tikka": 230, "Paneer Malai Tikka": 240,
  "Veg. Harabhara Kabab": 190,
  // Papad 28-31, soup 32-35 (card says only "Soup" for tomato soup)
  "Roasted Papad": 20, "Fry Papad": 25, "Masala Papad": 40, "Nachani Papad": 35, "Nachani Masala Papad": 45,
  "Tomato Soup": 90, "Veg. Manchaw Soup": 90, "Hot & Sor Soup": 100, "Mushroom Soup": 100,
  // Chinese starter 36-48
  "Soyabean Chilly": 160, "Veg. Manchurian dry": 160, "Veg. Manchurian Gravey": 180, "Veg. 65": 180, "Paneer 65": 200,
  "Paneer Manchurian": 190, "Paneer Manchurian Gravey": 210, "Paneer Chilly Dry": 180, "Paneer Chilly Gravey": 200,
  "Gobi Manchurian": 160, "Mushroom Chilly": 190, "Paneer Crispy": 200, "Veg. Crispy": 180,
  // Indian main course 49-73, 82-99
  "Mix Veg": 170, "Veg Kolhapuri": 190, "Veg. Kurma": 210, "Veg. Maratha": 210, "Veg. Kadhai": 200, "Veg. Bhuna": 210,
  "Veg. Khima": 220, "Malai Methi Matar": 210, "Veg. Hydrabadi": 220, "Chana Masala Fry": 180, "Dum Aloo Panjabi": 200,
  "Methi Masala": 160, "Stuff Simla": 160, "Stuff Tomato": 150, "Aloo Methi Masala": 170, "Green Peas Curry": 140,
  "Green Peas Masala": 150, "Malai Methi": 180, "Rani Palak": 160, "Aloo Gobi Masala": 150, "Soyabean Masala": 150,
  "Aloo Baingan Masala": 160, "Veg. Kofta": 180, "Besan Pithala": 150, "Lasuni Methi": 150,
  "Subji Milan": 230, "Mushrum Kadhai": 200, "Mushroom Masala": 190, "Kaju Curry (Sweet)": 200, "Kaju Masala": 210,
  "Chana Masala": 150, "Matki Masala": 150, "Matki Fry": 140, "Akkha Masoor": 150, "Baingan Masala": 150, "Baingan Bharta": 170,
  "Bhendi Masala": 160, "Bhendi Fry": 150, "Lasuni Palak": 160, "Plain Palak": 140, "Dal Fry": 100, "Dal Tadka": 110,
  "Kolhapuri Dal Tadka": 120,
  // Black curry 100-107
  "Paneer Masala - Black Curry": 200, "Shevbhaji - Black Curry": 160, "Mix Veg. - Black Curry": 180, "Soyabean Masala - Black Curry": 170,
  "Shevga Masala - Black Curry": 170, "Baingan Masala - Black Curry": 170, "Mushroom Masala - Black Curry": 210,
  "Green Peas Masala - Black Curry": 160,
  // Paneer special 108-132 (Paneer Bhurji is misprinted "3230" on the card: 230)
  "Paneer Lasuni": 190, "Palak Paneer": 170, "Shahi Paneer": 200, "Paneer Banjara": 220, "Paneer Tikka Masala": 210, "Paneer Bhurji": 230,
  "Paneer Lababdar": 210, "Paneer Masala": 180, "Paneer Kaju Masala": 220, "Paneer Mushroom Masala": 200, "Paneer Ghungru": 210,
  "Paneer Kadhai": 200, "Paneer Chingari": 210, "Paneer Tufani": 190, "Paneer Do Pyaza": 210, "Paneer Tawa": 200, "Paneer Kurma": 210,
  "Paneer Kasturi": 190, "Paneer Kolhapuri": 190, "Paneer Aloo Matar": 200, "Matar Paneer": 180, "Paneer Makkhanwala": 200,
  "Paneer Masala Curry": 170, "Paneer Butter Masala": 190, "Paneer Kofta": 200,
  // Handi 133-156
  "Veg Handi Half - Regular": 220, "Veg Handi Full - Regular": 320, "Veg Handi Half - Black Curry": 250, "Veg Handi Full - Black Curry": 350,
  "Paneer Handi Half - Regular": 250, "Paneer Handi Full - Regular": 350, "Paneer Handi Half - Black Curry": 280, "Paneer Handi Full - Black Curry": 380,
  "Baingan Handi Half - Regular": 170, "Baingan Handi Full - Regular": 270, "Baingan Handi Half - Black Curry": 210, "Baingan Handi Full - Black Curry": 310,
  "Shevbhaji Handi Half - Regular": 170, "Shevbhaji Handi Full - Regular": 270, "Shevbhaji Handi Half - Black Curry": 200, "Shevbhaji Handi Full - Black Curry": 300,
  "Maswadi Handi Half - Regular": 200, "Maswadi Handi Full - Regular": 300, "Maswadi Handi Half - Black Curry": 230, "Maswadi Handi Full - Black Curry": 330,
  "Shevga Handi Half - Regular": 170, "Shevga Handi Full - Regular": 300, "Shevga Handi Half - Black Curry": 230, "Shevga Handi Full - Black Curry": 330,
  // Sadguru special 157-175
  "Sadguru Sp.Veg.": 290, "Veg.Tiranga": 300, "Veg.Anguri": 210, "Veg.Maharaja": 200, "Veg.Dilkhush": 210, "Veg.Shamsavera": 240,
  "Veg.Cheese Chandgad": 240, "Veg.Malvani": 240, "Veg.Banjara Masala": 200, "Veg.Seek Kabab Masala": 210, "Veg.Angara": 210,
  "Paneer Angara": 240, "Paneer Pasanda": 260, "Paneer Rajwada": 230, "Paneer Lahori Masala": 210, "Paneer Malvani": 260,
  "Malai Kofta": 200, "Cheese Anguri": 240, "Paneer Patiyala": 210,
  // Roti 176-185
  "Tandoor Roti": 15, "Butter Tandoor Roti": 20, "Wheat Roti": 20, "Butter Wheat Roti": 25, "Naan": 30, "Butter Naan": 40,
  "Laccha / Paratha": 30, "Butter Laccha / Paratha": 40, "Kulcha": 25, "Butter Kulcha": 35, "Garlic Naan": 45, "Butter Garlic Naan": 50,
  "Cheese Garlic Naan": 60, "Butter Cheese Garlic Naan": 70, "Chapati": 15, "Butter Chapati": 20, "Bajari Bhakari": 30,
  "Butter Bajari Bhakari": 35, "Jawari Bhakari": 35, "Butter Jawari Bhakari": 40,
  // Rice & noodles 186-199, 191-195
  "Steam Rice Full": 100, "Steam Rice Half": 60, "Jeera Rice Full": 110, "Jeera Rice Half": 70, "Veg Pulav": 150, "Paneer Pulav": 160,
  "Paneer Tikka Biryani": 180, "Veg Dum Biryani": 180, "Veg Hydrabadi Biryani": 170, "Greenpeas Pulav": 140, "Curd Rice": 140,
  "Masala Rice": 160, "Dal Khichadi": 140, "Butter Dal Khichadi": 150, "Veg Fried Rice": 150, "Veg Scezwan Rice": 160,
  "Veg Tripple Fried Rice": 200, "Veg Tawa Pulav": 170, "Paneer Tawa Pulav": 180, "Veg Hakka Noodles": 160, "Veg Shezwan Noodles": 170,
  // Thali 196-200
  "Sadhi Thali": 140, "Punjabi Thali": 230, "Maharashtrian Thali": 170, "Maswadi Thali": 190, "Pithla Bhakri": 170,
};

// Card numbers 74-81 look printed one line off (e.g. Alu Jeera 210, Veg Tawa 150). Their prices
// are not changed until the hotel confirms them.
export const SADGURU_UNCONFIRMED = [
  "Veg. Chilly Miri", "Shevbhaji", "Shev Tamatar", "Veg. Patiyala", "Veg. Jaypuri", "Veg. Tava", "Aloo Matar", "Aloo Jeera",
];

/** "पनीर हंडी हाफ (Paneer Handi Half) - Regular" -> "Paneer Handi Half - Regular" */
export function sadguruKey(name: string): string {
  const open = name.search(/\((?=[A-Za-z])/);
  const close = name.lastIndexOf(")");
  if (open < 0 || close < open) return name.trim();
  return (name.slice(open + 1, close) + name.slice(close + 1)).trim();
}

export const sadguruCustomerPrice = (card: number) => Math.round((card * 115) / 100);

export async function updateSadguruMenuCard() {
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(restaurantMenuItems).where(eq(restaurantMenuItems.providerId, SADGURU_ID));
    let changed = 0;
    let matched = 0;
    for (const row of rows) {
      const card = SADGURU_CARD[sadguruKey(row.name)];
      if (!card) continue;
      matched++;
      const price = sadguruCustomerPrice(card);
      if (Number(row.price) !== price) {
        await tx.update(restaurantMenuItems).set({ price: price.toFixed(2) }).where(eq(restaurantMenuItems.id, row.id));
        changed++;
      }
      // What the delivery partner pays the hotel = card price. Only add a row if it differs.
      const [latest] = await tx.select().from(menuItemRestaurantPrices)
        .where(eq(menuItemRestaurantPrices.itemId, row.id))
        .orderBy(desc(menuItemRestaurantPrices.effectiveFrom)).limit(1);
      if (!latest || Number(latest.restaurantPrice) !== card) {
        await tx.insert(menuItemRestaurantPrices).values({ itemId: row.id, restaurantPrice: card.toFixed(2) });
      }
    }
    console.log(`[data-migration] Sadguru menu card: ${matched} dishes matched, ${changed} customer prices changed`);
  });
}
