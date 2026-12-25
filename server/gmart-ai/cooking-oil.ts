// "tel" or "oil" on its own means cooking oil. Plain search ranks crayons (oil pastels), hair
// oil and 15 litre tins first, so oil requests are answered from the shop's Cooking Oil shelf.
import { parseSize, productSize } from "./size";

const OIL_WORDS = ["oil", "oils", "tel", "tail", "तेल"];
const EXTRA_WORDS = [
  "cooking", "edible", "khane", "khanyache", "khanyacha", "khadya", "jevnache", "ka", "cha", "che", "chi", "for", "food",
  "खाद्य", "खाद्यतेल", "खाने", "का", "खाण्याचे", "packet", "pack", "pouch", "bottle", "refined",
];

// The shop shortens these in product names ("Gemini Soya 840gm", "Fortune Sun Lite 15l").
const TYPES: [RegExp, RegExp][] = [
  [/^(soya|soyabean|soybean|soyabin|soyabeen|soy|सोया|सोयाबीन)$/, /\bsoya/],
  [/^(sun|sunflower|suryaphul|suryaphool|surajmukhi|सूर्यफूल|सनफ्लॉवर)$/, /\bsun/],
  [/^(groundnuts?|peanut|shengdana|shengdane|शेंगदाणा|शेंगदाणे)$/, /\b(groundnut|shengdan)/],
  [/^(mustard|sarso|sarson|mohari|मोहरी|सरसों)$/, /\bmust[ao]rd/],
];

/**
 * The oils of the Cooking Oil shelf that fit a request: all of them for "tel" or "1 litre oil",
 * the named kind for "soyabean oil" or "gemini oil". Empty when it is not about cooking oil
 * ("hair oil", "oil pastels"), so the caller uses the plain search.
 */
export function matchOils<P extends { name: string }>(oils: P[], query: string): P[] {
  const words = query.toLowerCase().split(/[^a-z\u0900-\u0965\u0970-\u097f]+/).filter(Boolean);
  if (!words.some((w) => OIL_WORDS.includes(w) || w === "खाद्यतेल")) return [];
  const unit = (w: string) => parseSize(`1 ${w}`) !== null;
  const tests = words
    .filter((w) => !OIL_WORDS.includes(w) && !EXTRA_WORDS.includes(w) && !unit(w))
    .map((w) => TYPES.find(([asked]) => asked.test(w))?.[1] ?? w);
  return oils.filter((p) => {
    const name = p.name.toLowerCase();
    const tokens = name.split(/[^a-z\u0900-\u097f]+/);
    return tests.every((t) => (typeof t === "string" ? tokens.includes(t) : t.test(name)));
  });
}

/** Packs nearest the size asked for first (1 litre when none was given), unknown sizes last. */
export function sortOils<P extends { name: string; weight: string | null }>(oils: P[], query: string): P[] {
  const want = parseSize(query) ?? 1000;
  const distance = (p: P) => {
    const size = productSize(p);
    return size === null ? Infinity : Math.abs(Math.log(size / want));
  };
  return oils
    .map((p, i) => ({ p, i, d: distance(p) }))
    .sort((a, b) => (a.d === b.d ? a.i - b.i : a.d - b.d))
    .map((x) => x.p);
}
