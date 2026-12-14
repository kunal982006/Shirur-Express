// Which menu dishes make sense to suggest on their own at checkout ("Add ₹42 more to save ₹7").
// Extras, add-ons, dips, ice cream scoops, breads and other sides are left out: nobody adds
// "Extra Cheese" to a milkshake or a lone chapati to a pizza.

const SIDE_NAME = new RegExp([
  "extra", "add[- ]?ons?", "toppings?", "dips?\\b", "sauce\\s*$", "^mayo(nnaise)?$", "chutney\\s*$",
  "cheese slice", "scoops?", "water bottle", "mineral water",
  "single pav", "सिंगल पाव", "\\b1\\s*pc", "\\(1\\)", "\\(१\\)", "१\\s*नग",
  "papad", "raita", "curd", "dahi wati", "salad", "steam(ed)? rice", "plain rice",
  "roti", "chapati", "chapatti", "phulka", "naan", "kulcha", "bhakri", "bhakari", "laccha", "lachha",
  "sadha paratha", "sadhi chapati", "plain paratha", "bread slice", "pav\\s*\\(", "extra pav",
  "एक्स्ट्रा", "पापड", "चपाती", "रोटी", "भाकरी", "नान\\b",
].join("|"), "i");

const SIDE_CATEGORY = /\b(extras?|add[- ]?ons?|dips?|toppings?|sauces?|roti|rotis|breads?|naan|bhakri|papad|salad|raita|scoop)\b/i;

// Stuffed parathas are a meal on their own, even when listed under breads.
const STUFFED_PARATHA = /\b(aloo|alu|paneer|gobi|gobhi|methi|mix veg|cheese)\s+parat?ha|(आलू|पनीर)\s*परोठा/i;

export function isSuggestibleDish(dish: { name: string; category?: string | null }): boolean {
  if (STUFFED_PARATHA.test(dish.name)) return true;
  return !SIDE_NAME.test(dish.name) && !SIDE_CATEGORY.test(dish.category ?? "");
}
