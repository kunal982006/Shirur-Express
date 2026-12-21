// Combo offers shown as a home banner, with a popup to order and share them.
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

export const COMBO_OFFERS = [JOY_MEAL];

/** Link that opens the app's home page with the offer popup. */
export const offerLink = (o: ComboOffer) => `https://shirur-express.onrender.com/?offer=${o.slug}`;
