// Which menu dishes make sense to suggest at checkout ("Add ₹42 more to save ₹7").
// Extras, add-ons, breads and other sides are only suggested next to a dish they go with:
// extra pav with pav bhaji or misal, extra cheese or dips with a pizza or burger, an ice
// cream scoop with a shake, roti or naan with a curry. Never on their own.

import { isAddOnCategory } from "./add-ons";

type Dish = { name: string; category?: string | null };
export type SideKind = "pav" | "cheese" | "scoop" | "bread";

// Stuffed parathas are a meal on their own, even when listed under breads.
const STUFFED_PARATHA = /\b(aloo|alu|paneer|gobi|gobhi|methi|mix veg|cheese)\s+parat?ha|(आलू|पनीर)\s*परोठा/i;

const SIDES: [SideKind, RegExp][] = [
  ["pav", /\bpav\b|पाव/i],
  ["scoop", /scoops?|ice[- ]?cream|crush/i],
  ["cheese", /cheese|dips?\b|mayo|mayonnaise|toppings?|sauce|cheese burst|extra masala|peri peri masala/i],
  ["bread", /roti|chapati|chapatti|phulka|naan|kulcha|bhakri|bhakari|laccha|lachha|parat?ha|papad|raita|curd|dahi|salad|steam(ed)? rice|plain rice|चपाती|रोटी|भाकरी|नान\b|परोठा|पापड/i],
];

/** Looks like an extra / add-on / side rather than a dish of its own. */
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

/** null = a dish of its own; otherwise the kind of side it is ("other" = never suggested). */
export function sideKindOf(dish: Dish): SideKind | "other" | null {
  if (STUFFED_PARATHA.test(dish.name)) return null;
  if (!SIDE_NAME.test(dish.name) && !SIDE_CATEGORY.test(dish.category ?? "") && !isAddOnCategory(dish.category)) return null;
  const text = `${dish.name} ${dish.category ?? ""}`;
  return SIDES.find(([, pattern]) => pattern.test(text))?.[0] ?? "other";
}

// What a dish already in the cart goes with.
const PAIRS: [SideKind, (dish: Dish) => boolean][] = [
  ["pav", (d) => /pav ?bhaji|bhaji ?pav|misal|missal|usal|keema|kheema|पावभाजी|पाव भाजी|मिसळ|उसळ/i.test(d.name)],
  ["cheese", (d) => /pizza|burger|sandwich|fries|nachos|momos|toast|garlic bread|wrap|frankie|pasta|पिझ्झा|बर्गर|सँडविच/i.test(d.name)],
  ["scoop", (d) => /shake|cold coffee|mastani|falooda|cold chocolate|juice|smoothie|शेक|मस्तानी|फालूदा/i.test(d.name)],
  ["bread", (d) =>
    /main course|gravy|curry|sabji|sabzi|bhaji|handi|kolhapuri|\bdal\b|paneer|chicken|mutton|रस्सा|भाजी/i.test(d.category ?? "")
    && !/starter|biryani|rice|soup|chinese|tandoor|kabab|kebab|snack|pav ?bhaji|breakfast/i.test(`${d.category ?? ""} ${d.name}`)],
];

/** Side kinds that go with what is already in the cart. */
export function sideKindsFor(cart: Dish[]): Set<SideKind> {
  const kinds = new Set<SideKind>();
  for (const dish of cart) {
    if (sideKindOf(dish) !== null) continue; // a side in the cart doesn't call for more sides
    for (const [kind, goesWith] of PAIRS) if (goesWith(dish)) kinds.add(kind);
  }
  return kinds;
}

/** A dish of its own: fine to suggest with any cart. */
export function isSuggestibleDish(dish: Dish): boolean {
  return sideKindOf(dish) === null;
}
