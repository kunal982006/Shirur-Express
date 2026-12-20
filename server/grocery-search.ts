// Smart search for the G-Mart grocery catalog.
//
// Store product names are short and messy ("H&S S AND S 500ml", "Pantine HFC 650ML",
// "gillate foam regular"), and customers type in English, Marathi, Hindi or Hinglish,
// often with spelling mistakes ("shampo", "halad", "तेल"). Plain ILIKE finds almost
// nothing for them, so search runs here instead: names are expanded, query words are
// translated, and every word may match exactly, as a prefix, inside a joined word or
// with a small typo. Results are ranked best match first.
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { groceryProducts } from "@shared/schema";
import { classifyGroceryProduct, GROCERY_ROWS } from "@shared/grocery-taxonomy";
import { orderByPopularity } from "@shared/grocery-popularity";

type Product = typeof groceryProducts.$inferSelect;

// Short forms and misspellings that appear in store product names.
const NAME_EXPANSIONS: Record<string, string> = {
  hs: "head shoulders", os: "old spice", brit: "britannia", ln: "laxminarayan",
  hm: "himalaya", fw: "face wash", tb: "toothbrush", cond: "conditioner",
  shamp: "shampoo", shampo: "shampoo", sampoo: "shampoo", shampoos: "shampoo",
  pantine: "pantene", gillate: "gillette", wisper: "whisper", choise: "choice", chise: "choice",
  hfc: "hair fall control", ahf: "anti hair fall", liq: "liquid", tl: "top load",
  ss: "silky smooth", sns: "silky smooth", dr: "deep repair", lc: "lively clean",
  pre: "premium", spl: "special", sunscreem: "sunscreen", appel: "apple",
  bournvita: "bourn vita", gooday: "good day", ever: "everest", kolh: "kolhapuri",
  powdar: "powder", turmaric: "turmeric", levender: "lavender", gentelmen: "gentleman",
  lifebyuoy: "lifebuoy", kelloggis: "kelloggs", hw: "hand wash", handwash: "hand wash",
  facewash: "face wash", toothbrush: "tooth brush", bottel: "bottle", biscuit: "biscuits",
  cookies: "cookie", chips: "chip", noodles: "noodle", masale: "masala",
};

// Words customers type → words that appear in product names. Covers Marathi, Hindi,
// Hinglish spellings and Devanagari.
const QUERY_SYNONYMS: Record<string, string[]> = {
  tel: ["oil"], तेल: ["oil", "tel"], oil: ["tel"],
  tup: ["ghee"], tuup: ["ghee"], तूप: ["ghee"], घी: ["ghee"], ghee: ["tup"],
  sakhar: ["sugar"], साखर: ["sugar"], chini: ["sugar"], cheeni: ["sugar"], चीनी: ["sugar"],
  meeth: ["salt"], mith: ["salt"], मीठ: ["salt"], namak: ["salt"], नमक: ["salt"],
  halad: ["turmeric", "haldi"], हळद: ["halad", "turmeric", "haldi"], haldi: ["turmeric", "halad"], हल्दी: ["turmeric"],
  tikhat: ["chilli", "mirchi"], तिखट: ["chilli", "mirchi"], mirchi: ["chilli"], मिरची: ["chilli", "mirchi"], mirch: ["chilli"],
  jire: ["jeera", "cumin"], jira: ["jeera"], जिरे: ["jeera"], जीरा: ["jeera"],
  mohari: ["mustard", "mohari"], मोहरी: ["mustard", "mohari"], rai: ["mustard"],
  dhane: ["dhana", "coriander"], dhaniya: ["dhana", "coriander"], धणे: ["dhana"],
  ova: ["ajwain"], owa: ["ajwain", "ova"], ajwain: ["ova"],
  tandul: ["rice"], तांदूळ: ["rice"], chawal: ["rice"], चावल: ["rice"], bhat: ["rice"],
  gahu: ["wheat", "gahu"], गहू: ["wheat", "gahu"], gehu: ["wheat"], gehun: ["wheat"],
  pith: ["atta", "flour"], peeth: ["atta", "flour"], पीठ: ["atta", "flour"], aata: ["atta"], आटा: ["atta"],
  dal: ["daal"], toor: ["tur", "tuvar", "toor"], tur: ["toor", "tuvar"], tuvar: ["toor", "tur"], moong: ["mung", "moong"], mung: ["moong"], masoor: ["masur"], masur: ["masoor"], chana: ["chana", "harbhara"], harbhara: ["chana"], daal: ["dal"], डाळ: ["dal"], दाल: ["dal"],
  sabun: ["soap"], साबण: ["soap"], साबुन: ["soap"],
  chaha: ["tea"], chai: ["tea"], चहा: ["tea"], चाय: ["tea"], tea: ["chai"],
  coffee: ["coffee", "nescafe", "bru"], कॉफी: ["coffee"],
  kaju: ["cashew", "kaju"], काजू: ["cashew", "kaju"], cashew: ["kaju"],
  badam: ["almond", "badam"], बदाम: ["almond", "badam"], almond: ["badam"],
  manuka: ["raisins", "manuka"], kismis: ["raisins"], kishmish: ["raisins"], मनुका: ["raisins", "manuka"],
  khobra: ["coconut", "khobra"], खोबरे: ["coconut", "khobra"], nariyal: ["coconut"],
  gul: ["jaggery", "gul"], गूळ: ["jaggery", "gul"], gud: ["jaggery"], गुड़: ["jaggery"],
  pohe: ["poha"], पोहे: ["poha"], poha: ["pohe"],
  rava: ["rawa", "suji"], rawa: ["rava", "suji"], रवा: ["rawa"], suji: ["rawa", "sooji"], sooji: ["rawa", "suji"],
  besan: ["besan"], बेसन: ["besan"],
  maida: ["maida"], मैदा: ["maida"],
  papad: ["papad"], पापड: ["papad"],
  agarbatti: ["agarbatti", "incense"], udbatti: ["agarbatti"], अगरबत्ती: ["agarbatti"],
  kapur: ["camphor", "kapur"], कापूर: ["camphor"], camphor: ["kapur"],
  dhoop: ["dhoop", "dhup"], धूप: ["dhoop", "dhup"],
  masala: ["masala"], मसाला: ["masala"],
  biscuit: ["biscuits", "cookie"], biskit: ["biscuits"], बिस्किट: ["biscuits"],
  doodh: ["milk"], dudh: ["milk"], दूध: ["milk"], milk: ["milk"],
  shampoo: ["shampoo"], शाम्पू: ["shampoo"],
  toothpaste: ["toothpaste", "colgate", "pepsodent", "closeup"], manjan: ["toothpaste", "manjan"],
  brush: ["brush"], ब्रश: ["brush"],
  shengdane: ["groundnut", "peanut", "shengdane"], शेंगदाणे: ["groundnut", "peanut"], peanut: ["groundnut", "shengdane"],
  sabudana: ["sabudana", "sago"], साबुदाणा: ["sabudana"],
  diaper: ["diaper", "pampers", "pants"], diper: ["diaper", "pampers"],
  pad: ["pads", "whisper", "stayfree"], pads: ["pads", "whisper", "stayfree"], sanitary: ["pads", "whisper", "stayfree"],
  detergent: ["detergent", "surf", "tide", "ariel", "wheel", "nirma", "rin"], washing: ["detergent", "surf", "tide"],
  cold: ["drink", "cola", "sprite", "thums", "pepsi", "maaza", "frooti"], softdrink: ["sprite", "pepsi", "thums", "cola"],
  noodle: ["noodle", "maggi", "yippee"], maggi: ["maggi"], magi: ["maggi"], megi: ["maggi"],
  colget: ["colgate"], dettal: ["dettol"], detol: ["dettol"], vim: ["vim"], lux: ["lux"], rin: ["rin"], lays: ["lays"], lez: ["lays"], parleg: ["parle"],
  chips: ["chip", "lays", "wafers", "pringles"], wafers: ["wafers", "chip"],
  chocolate: ["chocolate", "cadbury", "kitkat", "perk", "munch"], choco: ["chocolate"],
  deo: ["deodorant", "deo"], perfume: ["perfume", "deo"],
  mop: ["mop", "wiper", "pocha"], pocha: ["mop", "pocha"], zadu: ["broom", "kharata"], jhadu: ["broom", "kharata"], kharata: ["broom", "kharata"],
  facewash: ["face wash"], "फेसवॉश": ["face wash"],
  cream: ["cream", "creme"], lotion: ["lotion"],
  khajur: ["dates", "khajur", "kharik"], dates: ["khajur", "dates"], kharik: ["kharik", "dates"],
  pista: ["pista", "pistachio"], akrod: ["walnut", "akrod"], walnut: ["akrod", "walnut"],
  elaichi: ["elaichi", "cardamom"], velchi: ["elaichi", "cardamom"], वेलची: ["elaichi"],
  lavang: ["lavang", "clove"], dalchini: ["dalchini", "cinnamon"], miri: ["miri", "pepper"],
  chinch: ["tamarind", "chinch", "imli"], imli: ["tamarind", "imli", "chinch"],
  kokam: ["kokum", "kokam"], kurdai: ["kurdai"], shev: ["sev", "shev"], sev: ["shev", "sev"],
  farsan: ["farsan", "namkeen", "chiwda"], chivda: ["chiwda"], chiwda: ["chiwda", "chivda"],
  nachani: ["nachani", "ragi"], ragi: ["nachani", "ragi"], bajri: ["bajra", "bajri"], jowar: ["jwari", "jowar"], jwari: ["jowar", "jwari"],
};

const UNIT_ALIASES: Record<string, string> = {
  gm: "g", gms: "g", gram: "g", grams: "g", gr: "g", kgs: "kg", ltr: "l", litre: "l", liter: "l",
  ltrs: "l", mls: "ml", pcs: "pc", piece: "pc", pieces: "pc",
};
const UNIT_TOKENS = new Set(["g", "kg", "l", "ml", "pc", "n", "s", "rs"]);
const FILLER_WORDS = new Set(["and", "of", "with", "the", "for", "ka", "ki", "ke", "aur", "ani", "chi", "cha", "che"]);

function baseTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/â_x0080_¦|Ã_x0097_|Ã¨/g, " ")
    .replace(/h\s*&\s*s/g, "hs")
    .replace(/&/g, " ")
    .replace(/(\d)([a-z\u0900-\u097f])/g, "$1 $2")
    .replace(/([a-z\u0900-\u097f])(\d)/g, "$1 $2")
    .split(/[^a-z0-9\u0900-\u097f]+/)
    .filter(Boolean)
    .map((t) => UNIT_ALIASES[t] ?? t);
}

function nameTokens(text: string): string[] {
  const out: string[] = [];
  for (const t of baseTokens(text)) {
    out.push(t);
    const exp = NAME_EXPANSIONS[t];
    if (exp) out.push(...exp.split(" "));
  }
  return out;
}

// Edit distance with adjacent swaps, stopping early once it exceeds `max`.
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev2[j] = prev[j];
    prev = cur;
  }
  return prev[b.length];
}

interface Indexed {
  product: Product;
  tokens: string[];
  joined: string;
  starts: number[]; // where each token begins inside `joined`
  brandTokens: string[];
  categoryTokens: string[];
  tile: string;
  sub: string;
}

// How well one query word matches a product (0 = not at all). Prefix matches are
// only allowed for what the customer typed, not for translated synonyms, so "halad"
// does not pull in "Haldirams" through "haldi".
function wordScore(word: string, item: Indexed, allowPrefix: boolean): number {
  let best = 0;
  const isNumber = /^\d+$/.test(word);
  const max = word.length >= 8 ? 2 : 1;
  for (const t of item.tokens) {
    if (t === word) return 3;
    if (isNumber) continue;
    if (allowPrefix && word.length >= 2 && t.startsWith(word)) { best = Math.max(best, 2.2); continue; }
    if (allowPrefix && word.length >= 4 && t.length > word.length && t.endsWith(word)) { best = Math.max(best, 1.8); continue; } // "hairfall" ⊃ "fall"
    if (word.length < 5 || t.length < word.length - max) continue; // short words: typos would match too much
    if (editDistance(word, t, max) <= max) { best = Math.max(best, 1.6); continue; }
    if (allowPrefix && t.length > word.length) {
      for (let len = word.length - max; len <= word.length + max; len++) {
        if (len < 5 || len > t.length) continue;
        if (editDistance(word, t.slice(0, len), max) <= max) { best = Math.max(best, 1.4); break; }
      }
    }
  }
  // Words written together ("dairymilk", "facewash") match across token borders.
  if (!best && !isNumber && word.length >= 4) {
    for (const pos of item.starts) if (item.joined.startsWith(word, pos)) { best = 2; break; }
  }
  if (!best && !isNumber && word.length >= 4) {
    for (const t of item.categoryTokens) if (t === word || t.startsWith(word)) { best = 1; break; }
  }
  return best;
}

type QueryWord = { raw: string; alts: string[]; optional: boolean };

// A query word together with the alternative spellings it stands for.
function queryWords(search: string): QueryWord[] {
  const words: QueryWord[] = [];
  const raws = baseTokens(search);
  raws.forEach((raw, n) => {
    const alts = new Set<string>();
    for (const s of QUERY_SYNONYMS[raw] ?? []) for (const w of baseTokens(s)) alts.add(w);
    const exp = NAME_EXPANSIONS[raw];
    if (exp) for (const w of exp.split(" ")) alts.add(w);
    alts.delete(raw);
    // "500 g": the unit only helps ranking. "Parle G": the letter is part of the name.
    const optional = FILLER_WORDS.has(raw) || (UNIT_TOKENS.has(raw) && n > 0 && /^\d+$/.test(raws[n - 1]));
    words.push({ raw, alts: Array.from(alts), optional });
  });
  return words;
}

function scoreItem(words: QueryWord[], item: Indexed, requireAll: boolean): number {
  let total = 0, matched = 0, required = 0;
  for (const w of words) {
    if (!w.optional) required++;
    let s = wordScore(w.raw, item, true);
    for (const a of w.alts) s = Math.max(s, wordScore(a, item, false) * 0.95);
    if (s > 0) { total += s; if (!w.optional) matched++; }
    else if (!w.optional && requireAll) return 0;
  }
  if (required && matched === 0) return 0;
  if (!requireAll && matched < Math.ceil(required / 2)) return 0;
  const first = words[0];
  const t0 = item.tokens[0] ?? "";
  if (first && (t0 === first.raw || first.alts.includes(t0))) total += 1.5;
  else if (first && first.raw.length >= 3 && t0.startsWith(first.raw)) total += 0.5;
  if (first && (item.brandTokens.includes(first.raw) || first.alts.some((a) => item.brandTokens.includes(a)))) total += 1;
  if (words.length > 1 && ` ${item.tokens.join(" ")} `.includes(` ${words.map((w) => w.raw).join(" ")} `)) total += 2;
  total -= item.tokens.length * 0.02; // shorter, closer names first
  return total;
}

function indexProduct(p: Product): Indexed {
  const tokens = nameTokens(`${p.name} ${p.brand ?? ""}`);
  const starts: number[] = [];
  let at = 0;
  for (const t of tokens) { starts.push(at); at += t.length; }
  return {
    product: p,
    tokens,
    joined: tokens.join(""),
    starts,
    brandTokens: nameTokens(p.brand ?? ""),
    categoryTokens: baseTokens(p.category ?? ""),
    ...classifyGroceryProduct(p.name, p.category),
  };
}

// Ranks products for a search, best match first (no database access; used by tests too).
export function rankProducts<P extends Product>(products: P[], search: string): P[] {
  return rank(products.map(indexProduct), search).map((p) => p as P);
}

function rank(items: Indexed[], search: string): Product[] {
  const words = queryWords(search);
  if (!words.length) return [];
  let ranked = items.map((i) => ({ i, s: scoreItem(words, i, true) })).filter((r) => r.s > 0);
  // Nothing has every word: show the products that match most of them.
  if (!ranked.length && words.length > 1) ranked = items.map((i) => ({ i, s: scoreItem(words, i, false) })).filter((r) => r.s > 0);
  ranked.sort((a, b) => b.s - a.s || a.i.product.name.localeCompare(b.i.product.name));
  return ranked.map((r) => r.i.product);
}

const cache = new Map<string, { at: number; items: Indexed[] }>();
const CACHE_MS = 60 * 1000;

async function indexFor(providerId: string): Promise<Indexed[]> {
  const hit = cache.get(providerId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.items;
  const rows = await db.select().from(groceryProducts)
    .where(and(eq(groceryProducts.providerId, providerId), eq(groceryProducts.inStock, true)));
  const items = rows.map(indexProduct);
  cache.set(providerId, { at: Date.now(), items });
  return items;
}

export function clearGrocerySearchCache() {
  cache.clear();
}

// In-stock products of the provider that match `search`, best match first.
export async function searchGroceryProducts(providerId: string, search: string, categories?: string[]): Promise<Product[]> {
  let items = await indexFor(providerId);
  if (categories?.length) items = items.filter((i) => categories.includes(i.product.category));
  return rank(items, search);
}

const STATIONERY_QUERY = /pastel|crayon|colou?r|pen|pencil|book|note|eraser|rubber|glue|sketch|stationery|scale|sharpener|marker|camel|apsara|natraj|camlin|doms|paint/;

// "oil", "tel" mean cooking oil, not oil pastels: school items go after other results
// unless the customer is clearly looking for stationery.
export function stationeryLast<P extends { tile: string }>(ranked: P[], search: string): P[] {
  if (STATIONERY_QUERY.test(search.toLowerCase())) return ranked;
  return [...ranked.filter((p) => p.tile !== "stationery"), ...ranked.filter((p) => p.tile === "stationery")];
}

export type ShelfProduct = Product & { tile: string; sub: string };

const withShelf = (i: Indexed): ShelfProduct => ({ ...i.product, tile: i.tile, sub: i.sub });
// Products with a real photo come before the ones that only have a name card.
const hasPhoto = (p: Product) => (p.imageUrl && !p.imageUrl.includes("/card-") ? 0 : 1);

// In-stock products of one shop tile (and optionally one sub-category), photos first.
export async function browseGroceryTile(providerId: string, tile: string, sub?: string): Promise<ShelfProduct[]> {
  const items = (await indexFor(providerId)).filter((i) => i.tile === tile && (!sub || i.sub === sub));
  // Best-selling brands first, taking turns between brands (see orderByPopularity).
  const ordered = orderByPopularity(tile, items, (i) => ({
    name: i.product.name,
    hasPhoto: !hasPhoto(i.product),
    price: Number(i.product.price) || 0,
  }));
  return ordered.map(withShelf);
}

// Search results, each tagged with its tile and sub-category.
export async function searchGroceryShelf(providerId: string, search: string, tile?: string): Promise<ShelfProduct[]> {
  let items = await indexFor(providerId);
  if (tile) items = items.filter((i) => i.tile === tile);
  const byId = new Map(items.map((i) => [i.product.id, i]));
  return stationeryLast(rank(items, search).map((p) => withShelf(byId.get(p.id)!)), search);
}

// How many in-stock products each tile and sub-category has ("tile" and "tile/sub" keys),
// so the app can hide empty ones, plus one product photo per sub-category for the side rail.
export async function groceryShelfCounts(providerId: string): Promise<{ counts: Record<string, number>; images: Record<string, string> }> {
  const counts: Record<string, number> = {};
  const images: Record<string, string> = {};
  const items = [...(await indexFor(providerId))].sort((a, b) => a.product.name.localeCompare(b.product.name));
  for (const i of items) {
    const k = `${i.tile}/${i.sub}`;
    counts[i.tile] = (counts[i.tile] ?? 0) + 1;
    counts[k] = (counts[k] ?? 0) + 1;
    if (!images[k] && !hasPhoto(i.product)) images[k] = i.product.imageUrl!;
  }
  return { counts, images };
}

// Products of the G-Mart home rows (Kitchen Needs, Snack Time, ...), by store name.
export async function groceryHomeRows(providerId: string): Promise<Record<string, Product[]>> {
  const key = (n: string) => n.trim().toLowerCase();
  const byName = new Map<string, Product>();
  for (const i of await indexFor(providerId)) if (!byName.has(key(i.product.name))) byName.set(key(i.product.name), i.product);
  const rows: Record<string, Product[]> = {};
  for (const row of GROCERY_ROWS) {
    rows[row.key] = row.names.map((n) => byName.get(key(n))).filter((p): p is Product => !!p);
  }
  return rows;
}
