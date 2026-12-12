// Ganga Grand Hotel: price update from the printed menu card (Dec 2026).
// Customer price = card price x 1.15 (rounded to the whole rupee). It was x 1.12 when this
// first ran on Dec 5 2026; the Dec 12 migration in data-migrations.ts moves those dishes to +15%.
// What Shirur Express pays the hotel (menu_item_restaurant_prices) = the card price.
// Dishes already in the app are matched by their English name and get the new price;
// dishes on the card that are not in the app are added. Dishes in the app that are
// not on the card are left exactly as they are.

import { db, pool } from "./db";
import { menuItemRestaurantPrices, restaurantMenuItems } from "../shared/schema";
import { desc, eq } from "drizzle-orm";

const GANGA_ID = "s7f2xhvq5tdzcpoi89stmdjq";

type Dish = {
  cat: string; // category (same names the app already uses)
  mr: string; // Marathi name
  en: string; // English name (used for matching)
  card: number; // price printed on the menu card
  veg: boolean;
  alias?: string[]; // other English names this dish may already have in the app
};

const V = true;
const N = false;

export const GANGA_CARD: Dish[] = [
  // ---- Soup
  { cat: "Soup", mr: "टोमॅटो सूप", en: "Tomato Soup", card: 70, veg: V },
  { cat: "Soup", mr: "व्हेज मंचाऊ सूप", en: "Veg Manchow Soup", card: 70, veg: V },
  { cat: "Soup", mr: "व्हेज मनचोरीयन सूप", en: "Veg Manchurian Soup", card: 85, veg: V },
  { cat: "Soup", mr: "व्हेज क्लिअर सूप", en: "Veg Clear Soup", card: 70, veg: V },
  // ---- Starter (veg)
  { cat: "Starter", mr: "रोस्टेड पापड", en: "Roasted Papad", card: 20, veg: V },
  { cat: "Starter", mr: "फ्राय पापड", en: "Fry Papad", card: 25, veg: V },
  { cat: "Starter", mr: "मसाला पापड", en: "Masala Papad", card: 30, veg: V },
  { cat: "Starter", mr: "हराभरा कबाब", en: "Hara Bhara Kebab", card: 180, veg: V },
  { cat: "Starter", mr: "पनीर मंचुरीयन", en: "Paneer Manchurian", card: 190, veg: V },
  { cat: "Starter", mr: "मशरूम हिल टॉप", en: "Mushroom Hill Top", card: 200, veg: V },
  { cat: "Starter", mr: "पनीर चिली ड्राय", en: "Paneer Chilli Dry", card: 180, veg: V },
  { cat: "Starter", mr: "पनीर चिली ग्रेव्ही", en: "Paneer Chilli Gravy", card: 200, veg: V },
  { cat: "Starter", mr: "सोयाबीन चिली ड्राय", en: "Soyabean Chilli Dry", card: 130, veg: V },
  { cat: "Starter", mr: "सोयाबीन चिली ग्रेव्ही", en: "Soyabean Chilli Gravy", card: 170, veg: V },
  { cat: "Starter", mr: "मशरूम चिली ड्राय", en: "Mushroom Chilli Dry", card: 190, veg: V },
  { cat: "Starter", mr: "मशरूम चिली ग्रेव्ही", en: "Mushroom Chilli Gravy", card: 200, veg: V },
  { cat: "Starter", mr: "व्हेज मंचुरीयन ड्राय", en: "Veg Manchurian Dry", card: 160, veg: V },
  { cat: "Starter", mr: "व्हेज मंचुरीयन ग्रेव्ही", en: "Veg Manchurian Gravy", card: 180, veg: V },
  { cat: "Starter", mr: "पनीर हॉट पॅन", en: "Paneer Hot Pan", card: 200, veg: V },
  // ---- Indian Veg
  { cat: "Indian Veg", mr: "व्हेज कोल्हापुरी", en: "Veg Kolhapuri", card: 150, veg: V },
  { cat: "Indian Veg", mr: "व्हेज मराठा", en: "Veg Maratha", card: 160, veg: V },
  { cat: "Indian Veg", mr: "मिक्स व्हेज", en: "Mix Veg", card: 140, veg: V },
  { cat: "Indian Veg", mr: "ग्रीन पिस मसाला", en: "Green Peas Masala", card: 130, veg: V },
  { cat: "Indian Veg", mr: "मशरूम मसाला", en: "Mushroom Masala", card: 170, veg: V },
  { cat: "Indian Veg", mr: "मटकी फ्राय", en: "Matki Fry", card: 130, veg: V },
  { cat: "Indian Veg", mr: "मटकी मसाला", en: "Matki Masala", card: 130, veg: V },
  { cat: "Indian Veg", mr: "आलू मटर", en: "Aloo Matar", card: 130, veg: V },
  { cat: "Indian Veg", mr: "बैंगन मसाला", en: "Baingan Masala", card: 130, veg: V },
  { cat: "Indian Veg", mr: "सोयाबीन मसाला", en: "Soyabean Masala", card: 130, veg: V },
  { cat: "Indian Veg", mr: "आलू पालक", en: "Aloo Palak", card: 130, veg: V },
  { cat: "Indian Veg", mr: "प्लेन पालक", en: "Plain Palak", card: 130, veg: V },
  { cat: "Indian Veg", mr: "लसूणी पालक", en: "Lasooni Palak", card: 140, veg: V },
  { cat: "Indian Veg", mr: "शेवगा मसाला", en: "Shevga Masala", card: 150, veg: V },
  { cat: "Indian Veg", mr: "शेवगा करी", en: "Shevga Curry", card: 150, veg: V },
  { cat: "Indian Veg", mr: "शेवभाजी", en: "Shev Bhaji", card: 120, veg: V },
  { cat: "Indian Veg", mr: "शेव तडका", en: "Shev Tadka", card: 130, veg: V, alias: ["Shev Tamatar"] },
  { cat: "Indian Veg", mr: "भेंडी फ्राय", en: "Bhendi Fry", card: 130, veg: V },
  { cat: "Indian Veg", mr: "बेसन", en: "Besan", card: 140, veg: V },
  { cat: "Indian Veg", mr: "आलू जीरा", en: "Aloo Jeera", card: 130, veg: V },
  // ---- Kaju Special
  { cat: "Kaju Special", mr: "काजू करी", en: "Kaju Curry", card: 160, veg: V },
  { cat: "Kaju Special", mr: "काजू मसाला", en: "Kaju Masala", card: 160, veg: V },
  { cat: "Kaju Special", mr: "काजू पनीर मसाला", en: "Kaju Paneer Masala", card: 165, veg: V },
  { cat: "Kaju Special", mr: "काजू चंदीगढ", en: "Kaju Chandigarh", card: 220, veg: V, alias: ["Kaju Chandigad"] },
  // ---- Paneer Special
  { cat: "Paneer Special", mr: "पनीर लपेटा", en: "Paneer Lapeta", card: 285, veg: V },
  { cat: "Paneer Special", mr: "पनीर रारा", en: "Paneer Rara", card: 280, veg: V },
  { cat: "Paneer Special", mr: "पनीर भुर्जी करी", en: "Paneer Bhurji Curry", card: 190, veg: V },
  { cat: "Paneer Special", mr: "पनीर मसाला", en: "Paneer Masala", card: 160, veg: V },
  { cat: "Paneer Special", mr: "पालक पनीर", en: "Palak Paneer", card: 160, veg: V },
  { cat: "Paneer Special", mr: "मटर पनीर", en: "Matar Paneer", card: 150, veg: V },
  { cat: "Paneer Special", mr: "पनीर टिक्का मसाला", en: "Paneer Tikka Masala", card: 180, veg: V },
  { cat: "Paneer Special", mr: "बटर पनीर मसाला", en: "Butter Paneer Masala", card: 180, veg: V },
  { cat: "Paneer Special", mr: "पनीर भुर्जी", en: "Paneer Bhurji", card: 200, veg: V },
  { cat: "Paneer Special", mr: "पनीर कोफ्ता", en: "Paneer Kofta", card: 230, veg: V },
  { cat: "Paneer Special", mr: "पनीर पटीयाला", en: "Paneer Patiala", card: 230, veg: V },
  { cat: "Paneer Special", mr: "पनीर अंगारा", en: "Paneer Angara", card: 240, veg: V },
  { cat: "Paneer Special", mr: "पनीर कस्तुरी", en: "Paneer Kasturi", card: 240, veg: V },
  { cat: "Paneer Special", mr: "पनीर पसंदा", en: "Paneer Pasanda", card: 240, veg: V },
  { cat: "Paneer Special", mr: "पनीर कढाई", en: "Paneer Kadhai", card: 240, veg: V },
  { cat: "Paneer Special", mr: "पनीर लबाबदार", en: "Paneer Lababdar", card: 290, veg: V },
  { cat: "Paneer Special", mr: "पनीर मुस्सल्लम हाफ", en: "Paneer Mussallam Half", card: 350, veg: V },
  { cat: "Paneer Special", mr: "पनीर मुस्सल्लम फुल", en: "Paneer Mussallam Full", card: 550, veg: V },
  // ---- Handi Special (veg)  card shows F/H: Full / Half
  { cat: "Handi Special", mr: "व्हेज हंडी हाफ", en: "Veg Handi Half", card: 300, veg: V },
  { cat: "Handi Special", mr: "व्हेज हंडी फुल", en: "Veg Handi Full", card: 450, veg: V },
  { cat: "Handi Special", mr: "शेवगा हंडी हाफ", en: "Shevga Handi Half", card: 300, veg: V },
  { cat: "Handi Special", mr: "शेवगा हंडी फुल", en: "Shevga Handi Full", card: 500, veg: V },
  { cat: "Handi Special", mr: "पनीर हंडी हाफ", en: "Paneer Handi Half", card: 350, veg: V },
  { cat: "Handi Special", mr: "पनीर हंडी फुल", en: "Paneer Handi Full", card: 550, veg: V },
  { cat: "Handi Special", mr: "काजू हंडी हाफ", en: "Kaju Handi Half", card: 350, veg: V },
  { cat: "Handi Special", mr: "काजू हंडी फुल", en: "Kaju Handi Full", card: 500, veg: V },
  { cat: "Handi Special", mr: "काजू पनीर हंडी हाफ", en: "Kaju Paneer Handi Half", card: 400, veg: V },
  { cat: "Handi Special", mr: "काजू पनीर हंडी फुल", en: "Kaju Paneer Handi Full", card: 600, veg: V },
  { cat: "Handi Special", mr: "मशरूम हंडी हाफ", en: "Mushroom Handi Half", card: 350, veg: V },
  { cat: "Handi Special", mr: "मशरूम हंडी फुल", en: "Mushroom Handi Full", card: 550, veg: V },
  { cat: "Handi Special", mr: "शेवभाजी हंडी हाफ", en: "Shevbhaji Handi Half", card: 250, veg: V },
  { cat: "Handi Special", mr: "शेवभाजी हंडी फुल", en: "Shevbhaji Handi Full", card: 400, veg: V },
  { cat: "Handi Special", mr: "व्हेज मालवणी हंडी हाफ", en: "Veg Malvani Handi Half", card: 350, veg: V },
  { cat: "Handi Special", mr: "व्हेज मालवणी हंडी फुल", en: "Veg Malvani Handi Full", card: 550, veg: V },
  { cat: "Handi Special", mr: "पनीर मालवणी हंडी हाफ", en: "Paneer Malvani Handi Half", card: 450, veg: V },
  { cat: "Handi Special", mr: "पनीर मालवणी हंडी फुल", en: "Paneer Malvani Handi Full", card: 600, veg: V },
  // ---- Special Veg
  { cat: "Special Veg", mr: "व्हेज तिरंगा", en: "Veg Tiranga", card: 300, veg: V },
  { cat: "Special Veg", mr: "व्हेज कुरकुरे", en: "Veg Kurkure", card: 260, veg: V },
  { cat: "Special Veg", mr: "व्हेज पटीयाला", en: "Veg Patiala", card: 220, veg: V },
  { cat: "Special Veg", mr: "व्हेज अंगारा", en: "Veg Angara", card: 220, veg: V },
  { cat: "Special Veg", mr: "व्हेज जयपुरी", en: "Veg Jaipuri", card: 240, veg: V },
  { cat: "Special Veg", mr: "व्हेज भुना", en: "Veg Bhuna", card: 220, veg: V },
  { cat: "Special Veg", mr: "व्हेज कस्तुरी", en: "Veg Kasturi", card: 220, veg: V },
  { cat: "Special Veg", mr: "व्हेज कढाई", en: "Veg Kadhai", card: 220, veg: V },
  { cat: "Special Veg", mr: "शाही पनीर (स्वीट)", en: "Shahi Paneer - Sweet", card: 250, veg: V },
  { cat: "Special Veg", mr: "मलाई कोफ्ता (स्वीट)", en: "Malai Kofta - Sweet", card: 250, veg: V },
  // ---- Dal Special
  { cat: "Dal Special", mr: "दाल तडका", en: "Dal Tadka", card: 130, veg: V },
  { cat: "Dal Special", mr: "दाल फ्राय", en: "Dal Fry", card: 110, veg: V },
  { cat: "Dal Special", mr: "कोल्हापुरी दाल तडका", en: "Kolhapuri Dal Tadka", card: 140, veg: V },
  { cat: "Dal Special", mr: "बटर दाल फ्राय", en: "Butter Dal Fry", card: 120, veg: V },
  { cat: "Dal Special", mr: "लसूणी दाल", en: "Lasooni Dal", card: 130, veg: V, alias: ["Lasooni Dal Tadka"] },
  // ---- Thali (veg)
  { cat: "Thali", mr: "महाराष्ट्रीयन स्पे. व्हेज थाळी", en: "Maharashtrian Sp. Veg Thali", card: 210, veg: V, alias: ["Sp. Maharashtriyan Veg. Thali", "Maharashtriyan Sp. Veg Thali"] },
  { cat: "Thali", mr: "स्पे. पिठलं भाकरी थाळी", en: "Sp. Pithal Bhakari", card: 180, veg: V },
  { cat: "Thali", mr: "व्हेज थाळी", en: "Veg Thali", card: 150, veg: V },
  // ---- Rice
  { cat: "Rice", mr: "साधा राईस हाफ", en: "Sadha Rice Half", card: 50, veg: V },
  { cat: "Rice", mr: "साधा राईस फुल", en: "Sadha Rice Full", card: 80, veg: V },
  { cat: "Rice", mr: "जिरा राईस हाफ", en: "Jeera Rice Half", card: 50, veg: V },
  { cat: "Rice", mr: "जिरा राईस फुल", en: "Jeera Rice Full", card: 90, veg: V },
  { cat: "Rice", mr: "स्टीम राईस हाफ", en: "Steam Rice Half", card: 50, veg: V },
  { cat: "Rice", mr: "स्टीम राईस फुल", en: "Steam Rice Full", card: 80, veg: V },
  { cat: "Rice", mr: "व्हेज पुलाव", en: "Veg Pulao", card: 160, veg: V },
  { cat: "Rice", mr: "व्हेज बिर्याणी", en: "Veg Biryani", card: 180, veg: V },
  { cat: "Rice", mr: "इंद्रायणी राईस हाफ", en: "Indrayani Rice Half", card: 60, veg: V },
  { cat: "Rice", mr: "इंद्रायणी राईस फुल", en: "Indrayani Rice Full", card: 100, veg: V },
  { cat: "Rice", mr: "मसाला राईस", en: "Masala Rice", card: 160, veg: V },
  { cat: "Rice", mr: "कर्ड राईस", en: "Curd Rice", card: 150, veg: V },
  { cat: "Rice", mr: "दाल खिचडी", en: "Dal Khichdi", card: 150, veg: V },
  { cat: "Rice", mr: "बटर दाल खिचडी", en: "Butter Dal Khichdi", card: 160, veg: V },
  // ---- Breads
  { cat: "Breads", mr: "रोटी", en: "Roti", card: 15, veg: V },
  { cat: "Breads", mr: "बटर रोटी", en: "Butter Roti", card: 20, veg: V },
  { cat: "Breads", mr: "नान", en: "Naan", card: 30, veg: V },
  { cat: "Breads", mr: "बटर नान", en: "Butter Naan", card: 35, veg: V },
  { cat: "Breads", mr: "गार्लिक नान", en: "Garlic Naan", card: 50, veg: V },
  { cat: "Breads", mr: "चीज नान", en: "Cheese Naan", card: 60, veg: V },
  { cat: "Breads", mr: "बटर चीज गार्लिक नान", en: "Butter Cheese Garlic Naan", card: 80, veg: V },
  { cat: "Breads", mr: "साधा परोठा", en: "Sadha Paratha", card: 30, veg: V },
  { cat: "Breads", mr: "बटर परोठा", en: "Butter Paratha", card: 35, veg: V },
  { cat: "Breads", mr: "लच्छा साधा परोठा", en: "Lachha Sadha Paratha", card: 40, veg: V },
  { cat: "Breads", mr: "लच्छा बटर परोठा", en: "Lachha Butter Paratha", card: 45, veg: V },
  { cat: "Breads", mr: "आलू परोठा", en: "Aloo Paratha", card: 60, veg: V },
  { cat: "Breads", mr: "पनीर परोठा", en: "Paneer Paratha", card: 80, veg: V },
  { cat: "Breads", mr: "बटर कुलचा", en: "Butter Kulcha", card: 40, veg: V },
  { cat: "Breads", mr: "बाजरीची भाकरी", en: "Bajari Bhakari", card: 25, veg: V },
  { cat: "Breads", mr: "चपाती", en: "Chapati", card: 15, veg: V, alias: ["Sadhi Chapati"] },
  { cat: "Breads", mr: "बटर चपाती", en: "Butter Chapati", card: 20, veg: V },

  // =================== NON-VEG ===================
  // ---- Nonveg Soup
  { cat: "Nonveg Soup", mr: "चिकन सूप", en: "Chicken Soup", card: 90, veg: N },
  { cat: "Nonveg Soup", mr: "मटन सूप", en: "Mutton Soup", card: 110, veg: N },
  { cat: "Nonveg Soup", mr: "चिकन मंच्युरियन सूप", en: "Chicken Manchurian Soup", card: 115, veg: N },
  { cat: "Nonveg Soup", mr: "चिकन मंचाव सूप", en: "Chicken Manchow Soup", card: 105, veg: N },
  // ---- Nonveg Starter
  { cat: "Nonveg Starter", mr: "चिकन रोस्ट", en: "Chicken Roast", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन खर्डा", en: "Chicken Kharda", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन चिल्ली", en: "Chicken Chilli", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन क्रिस्पी", en: "Chicken Crispy", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन ६५", en: "Chicken 65", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन टिक्का", en: "Chicken Tikka", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन तंदुरी हाफ", en: "Chicken Tandoori (Half)", card: 200, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन तंदुरी फुल", en: "Chicken Tandoori (Full)", card: 400, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन तंगडी कबाब", en: "Chicken Tangdi Kabab", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन अफगाणी कबाब", en: "Chicken Afghani Kabab", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन अंगारा कबाब", en: "Chicken Angara Kabab", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन बंजारा कबाब", en: "Chicken Banjara Kabab", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन हरियाली कबाब", en: "Chicken Hariyali Kabab", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन शोले कबाब", en: "Chicken Sholay Kabab", card: 240, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन लॉलीपॉप हाफ", en: "Chicken Lollipop (Half)", card: 120, veg: N },
  { cat: "Nonveg Starter", mr: "चिकन लॉलीपॉप फुल", en: "Chicken Lollipop (Full)", card: 210, veg: N },
  { cat: "Nonveg Starter", mr: "मटन बोटी कबाब", en: "Mutton Boti Kabab", card: 450, veg: N },
  { cat: "Nonveg Starter", mr: "मटन कोळीवाडा", en: "Mutton Koliwada", card: 450, veg: N },
  // ---- Chicken broiler main course
  { cat: "Nonveg Main Course", mr: "चिकन मसाला", en: "Chicken Masala", card: 190, veg: N },
  { cat: "Nonveg Main Course", mr: "बटर चिकन मसाला", en: "Butter Chicken Masala", card: 210, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन करी", en: "Chicken Curry", card: 180, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन लपेटा", en: "Chicken Lapeta", card: 295, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन पटियाला", en: "Chicken Patiala", card: 300, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन अंगारा मसाला", en: "Chicken Angara Masala", card: 270, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन टिक्का मसाला", en: "Chicken Tikka Masala", card: 260, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन फ्राय", en: "Chicken Fry", card: 160, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन उखखर", en: "Chicken Ukhar", card: 160, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन बंजारा मसाला", en: "Chicken Banjara Masala", card: 260, veg: N, alias: ["Chicken Banjaram Masala"] },
  { cat: "Nonveg Main Course", mr: "चिकन कस्तुरी", en: "Chicken Kasturi", card: 260, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन हरा धनिया", en: "Chicken Hara Dhaniya", card: 260, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन लबाबदार", en: "Chicken Lababdar", card: 290, veg: N },
  { cat: "Nonveg Main Course", mr: "चिकन कढाई", en: "Chicken Kadhai", card: 260, veg: N },
  // ---- Chicken Gavran
  { cat: "Nonveg Main Course", mr: "गावराण चिकन मसाला", en: "Gavran Chicken Masala", card: 210, veg: N },
  { cat: "Nonveg Main Course", mr: "गावराण चिकन करी", en: "Gavran Chicken Curry", card: 190, veg: N },
  { cat: "Nonveg Main Course", mr: "गावराण चिकन कस्तुरी", en: "Gavran Chicken Kasturi", card: 290, veg: N },
  { cat: "Nonveg Main Course", mr: "गावराण चिकन फ्राय", en: "Gavran Chicken Fry", card: 180, veg: N },
  { cat: "Nonveg Main Course", mr: "गावराण चिकन उखखर", en: "Gavran Chicken Ukhar", card: 170, veg: N },
  // ---- Handi (non-veg)  H / F
  { cat: "Handi Special", mr: "चिकन हंडी हाफ", en: "Chicken Handi (Half)", card: 400, veg: N },
  { cat: "Handi Special", mr: "चिकन हंडी फुल", en: "Chicken Handi (Full)", card: 600, veg: N },
  { cat: "Handi Special", mr: "बटर चिकन हंडी हाफ", en: "Butter Chicken Handi (Half)", card: 450, veg: N },
  { cat: "Handi Special", mr: "बटर चिकन हंडी फुल", en: "Butter Chicken Handi (Full)", card: 650, veg: N },
  { cat: "Handi Special", mr: "चिकन मराठा हंडी हाफ", en: "Chicken Maratha Handi (Half)", card: 400, veg: N },
  { cat: "Handi Special", mr: "चिकन मराठा हंडी फुल", en: "Chicken Maratha Handi (Full)", card: 600, veg: N },
  { cat: "Handi Special", mr: "चिकन मालवणी हंडी हाफ", en: "Chicken Malvani Handi (Half)", card: 450, veg: N },
  { cat: "Handi Special", mr: "चिकन मालवणी हंडी फुल", en: "Chicken Malvani Handi (Full)", card: 650, veg: N },
  { cat: "Handi Special", mr: "गावराण चिकन हंडी हाफ", en: "Gavran Chicken Handi (Half)", card: 450, veg: N },
  { cat: "Handi Special", mr: "गावराण चिकन हंडी फुल", en: "Gavran Chicken Handi (Full)", card: 650, veg: N },
  { cat: "Handi Special", mr: "गावराण मालवणी हंडी हाफ", en: "Gavran Malvani Handi (Half)", card: 500, veg: N },
  { cat: "Handi Special", mr: "गावराण मालवणी हंडी फुल", en: "Gavran Malvani Handi (Full)", card: 750, veg: N },
  { cat: "Handi Special", mr: "मटन हंडी हाफ", en: "Mutton Handi (Half)", card: 450, veg: N },
  { cat: "Handi Special", mr: "मटन हंडी फुल", en: "Mutton Handi (Full)", card: 750, veg: N },
  { cat: "Handi Special", mr: "मटन मालवणी हंडी हाफ", en: "Mutton Malvani Handi (Half)", card: 500, veg: N },
  { cat: "Handi Special", mr: "मटन मालवणी हंडी फुल", en: "Mutton Malvani Handi (Full)", card: 850, veg: N },
  { cat: "Handi Special", mr: "फिश हंडी हाफ", en: "Fish Handi (Half)", card: 350, veg: N },
  { cat: "Handi Special", mr: "फिश हंडी फुल", en: "Fish Handi (Full)", card: 550, veg: N },
  { cat: "Handi Special", mr: "फिश मालवणी हंडी हाफ", en: "Fish Malvani Handi (Half)", card: 400, veg: N },
  { cat: "Handi Special", mr: "फिश मालवणी हंडी फुल", en: "Fish Malvani Handi (Full)", card: 600, veg: N },
  { cat: "Handi Special", mr: "मुर्ग मुसल्लम हाफ", en: "Murg Mussallam (Half)", card: 500, veg: N },
  { cat: "Handi Special", mr: "मुर्ग मुसल्लम फुल", en: "Murg Mussallam (Full)", card: 800, veg: N },
  // ---- Mutton special
  { cat: "Nonveg Main Course", mr: "मटन फ्राय", en: "Mutton Fry", card: 250, veg: N },
  { cat: "Nonveg Main Course", mr: "मटन मसाला", en: "Mutton Masala", card: 250, veg: N },
  { cat: "Nonveg Main Course", mr: "मटन करी", en: "Mutton Curry", card: 240, veg: N },
  { cat: "Nonveg Main Course", mr: "मटन रोगन जोश", en: "Mutton Rogan Josh", card: 270, veg: N },
  { cat: "Nonveg Main Course", mr: "मटन उखखर", en: "Mutton Ukhar", card: 240, veg: N },
  { cat: "Nonveg Main Course", mr: "मटन कढाई / कस्तुरी", en: "Mutton Kadhai / Kasturi", card: 360, veg: N },
  // ---- Fish (Special Machhi)
  { cat: "Nonveg Main Course", mr: "मच्छी मसाला", en: "Fish Masala", card: 180, veg: N },
  { cat: "Nonveg Main Course", mr: "मच्छी करी", en: "Fish Curry", card: 180, veg: N },
  { cat: "Nonveg Starter", mr: "मच्छी फ्राय", en: "Fish Fry", card: 150, veg: N },
  { cat: "Nonveg Starter", mr: "पिवळे मच्छी फ्राय", en: "Yellow Fish Fry", card: 150, veg: N },
  { cat: "Nonveg Starter", mr: "मच्छी तवा फ्राय", en: "Fish Tawa Fry", card: 150, veg: N },
  { cat: "Nonveg Starter", mr: "मच्छी रवा फ्राय", en: "Fish Rava Fry", card: 150, veg: N },
  // ---- Egg
  { cat: "Egg Special", mr: "अंडा मसाला", en: "Egg Masala", card: 120, veg: N },
  { cat: "Egg Special", mr: "अंडा करी", en: "Egg Curry", card: 110, veg: N },
  { cat: "Egg Special", mr: "अंडा भुर्जी", en: "Egg Bhurji", card: 90, veg: N },
  { cat: "Egg Special", mr: "अंडा ऑम्लेट", en: "Egg Omelette", card: 80, veg: N },
  { cat: "Egg Special", mr: "अंडा बॉईल्ड", en: "Egg Boiled", card: 30, veg: N },
  { cat: "Egg Special", mr: "अंडा फ्राय", en: "Egg Fry", card: 50, veg: N },
  { cat: "Egg Special", mr: "अंडा खिमा", en: "Egg Khima", card: 110, veg: N },
  { cat: "Egg Special", mr: "अंडा हाफ फ्राय", en: "Egg Half Fry", card: 50, veg: N },
  // ---- Nonveg rice / biryani
  { cat: "Sp. Biryani", mr: "मटन बिर्याणी", en: "Mutton Biryani", card: 300, veg: N, alias: ["Mutton Dum Biryani"] },
  { cat: "Sp. Biryani", mr: "चिकन दम बिर्याणी फुल", en: "Chicken Dum Biryani Full", card: 220, veg: N, alias: ["Chicken Dum Biryani"] },
  { cat: "Sp. Biryani", mr: "चिकन दम बिर्याणी हाफ", en: "Chicken Dum Biryani Half", card: 150, veg: N },
  { cat: "Sp. Biryani", mr: "चिकन पुलाव", en: "Chicken Pulao", card: 170, veg: N },
  { cat: "Sp. Biryani", mr: "मटन पुलाव", en: "Mutton Pulao", card: 250, veg: N },
  { cat: "Sp. Biryani", mr: "अंडा बिर्याणी", en: "Egg Biryani", card: 170, veg: N },
  { cat: "Sp. Biryani", mr: "अंडा फ्राईड राईस", en: "Egg Fried Rice", card: 160, veg: N },
  { cat: "Sp. Biryani", mr: "चिकन फ्राईड राईस", en: "Chicken Fried Rice", card: 190, veg: N },
  { cat: "Sp. Biryani", mr: "चिकन ६५ राईस", en: "Chicken 65 Rice", card: 190, veg: N },
  { cat: "Sp. Biryani", mr: "चिकन सिंगापुरी राईस", en: "Chicken Singapuri Rice", card: 200, veg: N },
  // ---- Ganga Today's Special (non-veg, red / green)
  { cat: "Nonveg Main Course", mr: "गंगा टुडेज् स्पे. गावरान चिकन", en: "Ganga Todays Sp. Gavran Chicken", card: 350, veg: N },
  { cat: "Nonveg Main Course", mr: "गंगा टुडेज् स्पे. बॉयलर चिकन", en: "Ganga Todays Sp. Broiler Chicken", card: 300, veg: N },
  { cat: "Nonveg Main Course", mr: "गंगा टुडेज स्पे. मटन", en: "Ganga Todays Sp. Mutton", card: 450, veg: N },
  // ---- Thali (non-veg)
  { cat: "Thali Special", mr: "मटन थाळी", en: "Mutton Thali", card: 350, veg: N },
  { cat: "Thali Special", mr: "स्पे. मटन थाळी", en: "Special Mutton Thali", card: 450, veg: N },
  { cat: "Thali Special", mr: "चिकन थाळी", en: "Chicken Thali", card: 250, veg: N },
  { cat: "Thali Special", mr: "स्पे. चिकन थाळी", en: "Special Chicken Thali", card: 300, veg: N },
  { cat: "Thali Special", mr: "गावराण चिकन थाळी", en: "Gavran Chicken Thali", card: 350, veg: N },
  { cat: "Thali Special", mr: "स्पे. गावराण चिकन थाळी", en: "Special Gavran Chicken Thali", card: 400, veg: N },
  { cat: "Thali Special", mr: "फिश थाळी", en: "Fish Thali", card: 250, veg: N },
  { cat: "Thali Special", mr: "स्पे. फिश थाळी", en: "Special Fish Thali", card: 300, veg: N, alias: ["Special Rohu Fish Thali"] },
  { cat: "Thali Special", mr: "स्पे. अंडा थाळी", en: "Special Egg Thali", card: 200, veg: N },
];

// Same key for the English name stored in the app and the one above:
// drop every non-ASCII character (the Marathi part), then keep letters and digits only.
function key(name: string): string {
  return name.replace(/[^\x00-\x7F]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function gangaCustomerPrice(card: number): number {
  // card x 1.15 in whole paise first, so a price ending in .5 rounds up (same as the database).
  return Math.round((card * 115) / 100);
}

export async function updateGangaGrandMenuCard() {
  await db.transaction(async (tx) => {
    const existing = await tx.select().from(restaurantMenuItems).where(eq(restaurantMenuItems.providerId, GANGA_ID));
    const byKey = new Map<string, typeof existing>();
    for (const row of existing) {
      const k = key(row.name);
      if (!k) continue;
      byKey.set(k, [...(byKey.get(k) || []), row]);
    }

    let updated = 0;
    let added = 0;
    for (const dish of GANGA_CARD) {
      const price = gangaCustomerPrice(dish.card);
      const keys = [dish.en, ...(dish.alias || [])].map(key);
      let matches = keys.flatMap((k) => byKey.get(k) || []);
      // A dish can be reached through its name and an alias: update each row once.
      matches = Array.from(new Map(matches.map((m) => [m.id, m])).values());

      let ids: string[] = [];
      if (matches.length) {
        for (const m of matches) {
          await tx
            .update(restaurantMenuItems)
            .set({ price: String(price), isAvailable: true })
            .where(eq(restaurantMenuItems.id, m.id));
          ids.push(m.id);
        }
        updated++;
      } else {
        const [created] = await tx
          .insert(restaurantMenuItems)
          .values({
            providerId: GANGA_ID,
            name: `${dish.mr} (${dish.en})`,
            category: dish.cat,
            cuisine: "Indian",
            price: String(price),
            isVeg: dish.veg,
            isAvailable: true,
          })
          .returning();
        ids.push(created.id);
        added++;
      }

      // What Shirur Express pays the hotel = card price. Only add a row if it differs.
      for (const id of ids) {
        const [latest] = await tx
          .select()
          .from(menuItemRestaurantPrices)
          .where(eq(menuItemRestaurantPrices.itemId, id))
          .orderBy(desc(menuItemRestaurantPrices.effectiveFrom))
          .limit(1);
        if (!latest || Number(latest.restaurantPrice) !== dish.card) {
          await tx.insert(menuItemRestaurantPrices).values({ itemId: id, restaurantPrice: String(dish.card) });
        }
      }
    }
    console.log(`[data-migration] Ganga Grand menu card: ${updated} dishes repriced, ${added} dishes added`);
  });
}
