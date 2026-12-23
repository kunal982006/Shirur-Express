// Combo offers shown as home banners, with a popup to order and share them.
// The combo itself is an ordinary menu dish of the restaurant (added by a data migration),
// so the cart, checkout, coins and rider settlement treat it like any other dish.

export interface ComboOffer {
  slug: string;
  providerId: string;
  shopName: string;
  /** The dish name on the restaurant's menu. */
  dishName: string;
  title: string;
  price: number;
  items: Array<{ name: string; quantity: number; regularPrice?: number }>;
  /** 4:3 picture for the popup and the menu. */
  image: string;
  /** 9:16 picture for Instagram / WhatsApp stories. */
  storyImage: string;
  /** Combo dish description on the menu. */
  description?: string;
  /** First and last day the combo can be ordered (IST, "YYYY-MM-DD", both included). No dates = always. */
  validFrom?: string;
  validUntil?: string;
  /** Popup line before the regular price, e.g. "Veg Cheese Burger alone costs". */
  regularNote?: string;
  /** Emoji for share text. */
  emoji?: string;
}

export const JOY_MEAL: ComboOffer = {
  slug: "joy-meal",
  providerId: "w8kernbbl90x8syvht2z0rt7", // Cafe of Joy
  shopName: "Café of Joy",
  dishName: "Joy Meal (Veg Burger + Salted Fries + Thums Up)",
  title: "Joy Meal",
  price: 128,
  items: [
    { name: "Veg Burger", quantity: 1, regularPrice: 81 },
    { name: "Salted Fries", quantity: 1, regularPrice: 92 },
    { name: "Thums Up", quantity: 1 },
  ],
  image: "/images/offers/joy-meal.jpg",
  storyImage: "/images/offers/joy-meal-story.jpg",
};

const WOODLAND_CAFE_ID = "l1xx9ojonxk3ft1jgzier6dn";

export const WOODLAND_BURGER_COMBO: ComboOffer = {
  slug: "woodland-burger-combo",
  providerId: WOODLAND_CAFE_ID,
  shopName: "Woodland Cafe",
  dishName: "Christmas Burger Combo (Veg Cheese Burger + Thums Up 200 ml)",
  title: "Christmas Burger Combo",
  price: 79,
  items: [
    { name: "Veg Cheese Burger", quantity: 1, regularPrice: 95 },
    { name: "Thums Up 200 ml", quantity: 1 },
  ],
  image: "/images/offers/woodland-burger-combo.jpg",
  regularNote: "Veg Cheese Burger alone costs",
  storyImage: "/images/offers/woodland-burger-combo-story.jpg",
  description: "Christmas combo offer (24 & 25 Dec): 1 Veg Cheese Burger and 1 Thums Up 200 ml",
  validFrom: "2026-12-24",
  validUntil: "2026-12-25",
  emoji: "🍔",
};

export const WOODLAND_PIZZA_COMBO: ComboOffer = {
  slug: "woodland-pizza-combo",
  providerId: WOODLAND_CAFE_ID,
  shopName: "Woodland Cafe",
  dishName: "Christmas Pizza Combo (Mixed Veg Pizza + Thums Up 200 ml)",
  title: "Christmas Pizza Combo",
  price: 124,
  items: [
    { name: "Mixed Veg Pizza", quantity: 1 },
    { name: "Thums Up 200 ml", quantity: 1 },
  ],
  image: "/images/offers/woodland-pizza-combo.jpg",
  storyImage: "/images/offers/woodland-pizza-combo-story.jpg",
  description: "Christmas combo offer (24 & 25 Dec): 1 Mixed Veg Pizza and 1 Thums Up 200 ml",
  validFrom: "2026-12-24",
  validUntil: "2026-12-25",
  emoji: "🍕",
};

export const COMBO_OFFERS = [JOY_MEAL, WOODLAND_BURGER_COMBO, WOODLAND_PIZZA_COMBO];

/** Today's date in India, "YYYY-MM-DD". */
export const istDate = (now: Date = new Date()) =>
  new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

/** "upcoming" before validFrom, "live" while it can be ordered, "ended" after validUntil. */
export function offerPhase(o: ComboOffer, now: Date = new Date()): "upcoming" | "live" | "ended" {
  const today = istDate(now);
  if (o.validFrom && today < o.validFrom) return "upcoming";
  if (o.validUntil && today > o.validUntil) return "ended";
  return "live";
}

/** Offers whose banner shows now: live, or starting soon (so they can be shared ahead). */
export const bannerOffers = (now: Date = new Date()) => COMBO_OFFERS.filter((o) => offerPhase(o, now) !== "ended");

/** Combo dishes that can't be ordered right now (before or after their dates). */
export const isComboDishOffNow = (providerId: string, dishName: string, now: Date = new Date()) =>
  COMBO_OFFERS.some((o) => o.providerId === providerId && o.dishName.toLowerCase() === dishName.trim().toLowerCase() && offerPhase(o, now) !== "live");

/** "24 & 25 Dec" style label for the offer's dates. */
export function offerDatesLabel(o: ComboOffer): string | null {
  if (!o.validFrom || !o.validUntil) return null;
  const mon = (d: string) => ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(d.slice(5, 7)) - 1];
  const day = (d: string) => String(Number(d.slice(8, 10)));
  if (o.validFrom === o.validUntil) return `${day(o.validFrom)} ${mon(o.validFrom)}`;
  return `${day(o.validFrom)} & ${day(o.validUntil)} ${mon(o.validUntil)}`;
}

/** Link that opens the app's home page with the offer popup. */
export const offerLink = (o: ComboOffer) => `https://shirur-express.onrender.com/?offer=${o.slug}`;
