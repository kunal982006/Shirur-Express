// Inside every G-Mart tile, products of India's best-selling brands come first
// (Maggi before other noodles, Lay's and Kurkure before other chips, ...).
// Each list is in order of how well the brand sells in India; earlier = shown higher.
// Products of brands not listed keep their place after these.

const P: Record<string, string[]> = {
  "instant-food": ["maggi", "yippee", "top ramen", "chings?", "knorr", "kel+og+i?s?|chocos|corn ?flakes", "mtr", "saffola", "quaker", "nissin|cup noodles", "gits"],
  "chips-namkeen": ["lays?|lay s", "kurkure", "haldiram", "bingo", "uncle chips", "pringles", "too yumm", "doritos", "balaji", "chitale", "laxminarayan|ln", "jabsons", "lotus"],
  "biscuits": ["parle ?g\\b", "good ?day", "oreo", "hide ?(&|and)? ?seek", "marie", "monaco", "krack ?jack", "bourbon", "dark fantasy", "jim ?jam", "50 ?50", "treat", "nice", "milk bikis", "britannia|brit", "sunfeast", "unibic", "elite", "parle"],
  "chocolates": ["dairy ?milk", "5 ?star", "kit ?kat", "perk", "munch", "melody", "eclairs?", "cadbury", "kinder", "galaxy", "milky ?bar", "bournville", "snickers", "alpenliebe", "pulse", "kopiko", "chitale"],
  "cold-drinks": ["thums ?up", "coca|coke", "sprite", "pepsi", "frooti", "maaza", "limca", "fanta", "mountain dew|mounten", "7 ?up", "real", "tropicana", "appy", "sting", "red ?bull", "monster", "kinley|bisleri", "amul", "campa", "paper ?boat"],
  "tea-coffee": ["tata tea", "red label", "taj", "society", "wagh bakri", "brooke bond", "nescafe", "bru", "bournvita|bourn", "horlicks", "complan", "glucon", "boost", "lipton", "sahyadri", "parivar", "vikram"],
  "atta-rice-dal": ["aashirvaad", "fortune", "tata", "daawat", "india gate", "pillsbury", "rajdhani", "toor|tur", "moong", "chana", "sugar", "salt", "poha", "rawa|sooji|suji", "recipia"],
  "oil-masala": ["fortune", "saffola", "gemini", "dhara", "sundrop", "svasti", "amul", "gowardhan", "everest", "mdh", "catch", "suhana", "badshah", "tata", "ambari", "bj"],
  "dairy-bread": ["amul", "gowardhan|gowardhn", "chitale", "britannia|brit", "nestle", "go"],
  "dry-fruits": ["kaju|cashew", "badam|almond", "anjeer", "akrod|walnut", "kismis|raisin|manuka", "pista", "khajur|dates", "happilo"],
  "sauces-pickles": ["kissan", "maggi", "chings?", "del monte", "hellmann", "veeba", "fun ?foods", "nutella", "pravin", "mothers?", "dabur", "everest", "weikfield", "cookwell"],
  "papad": ["lijjat|lizat", "saral", "nachani", "udid"],
  "bath-body": ["lux", "lifebuoy|lifeuoy|lifebyuoy", "dettol", "santoor", "dove", "pears", "cinthol", "medimix", "hamam", "liril", "fiama", "nivea", "ponds", "vaseline", "godrej", "margo", "mysore sandal", "park avenue", "himalaya"],
  "hair-care": ["clinic plus|clenic|clinic", "head|h ?& ?s|hs", "dove", "pantene|pantine", "sunsilk|suunsilk", "parachute", "bajaj", "navratna", "dabur", "loreal", "garnier", "tresemme", "himalaya", "godrej", "indica", "streax", "chik"],
  "oral-care": ["colgate|colagate", "close ?up", "pepsodent", "sensodyne", "dabur", "patanjali", "oral ?b|ob", "vicco", "listerine"],
  "face-skin": ["ponds", "himalaya", "nivea", "garnier", "lakme", "vaseline", "boroplus", "glow (&|and) lovely|fair (&|and) lovely", "mamaearth", "joy", "everyuth", "lotus", "olay", "vicco"],
  "mens-grooming": ["gillette|gillate", "park avenue|park", "wild ?stone|wild", "fogg", "denver", "nivea", "old spice|os", "axe", "set ?wet|set", "yardley"],
  "feminine-care": ["whisper|wisper|whsper", "stayfree", "sofy", "nine"],
  "baby-care": ["pampers", "mamy ?poko", "huggies", "johnson", "himalaya", "babyhug", "dabur"],
  "health": ["vicks", "iodex", "zandu", "eno", "dettol", "savlon", "moov", "volini", "hajmola", "dabur", "band ?aid", "tulips"],
  "detergents": ["surf", "tide", "ariel|arial", "rin", "wheel", "nirma", "ghadi", "vim", "pril", "exo", "comfort", "ezee", "henko"],
  "cleaners": ["harpic", "lizol", "domex", "colin", "odonil", "godrej", "ambi", "sani"],
  "mops-brushes": ["scotch ?brite", "gala", "spotzero", "milton"],
  "kitchen-home": ["milton", "cello", "ajanta", "pigeon", "prestige"],
  "pooja": ["cycle", "mangaldeep", "hem", "zed black", "moksh", "patanjali", "camphor|kapur", "ganga ?jal"],
  "stationery": ["classmate", "natraj", "apsara", "camlin|camline|cam", "cello", "reynolds", "doms", "fevicol", "camel"],
  "repellents": ["good ?knight", "all ?out", "mortein|moitein|mortin", "hit", "odomos"],
};

const RULES: Record<string, RegExp[]> = Object.fromEntries(
  Object.entries(P).map(([tile, brands]) => [tile, brands.map((b) => new RegExp(`(^| )(${b})( |$)`))]),
);

const plain = (name: string) => ` ${name.toLowerCase().replace(/[^a-z0-9&]+/g, " ").replace(/\s+/g, " ").trim()} `;

/** Higher for better-selling brands in this tile; 0 when the brand isn't listed. */
export function popularityScore(tile: string, name: string): number {
  const rules = RULES[tile];
  if (!rules) return 0;
  const n = plain(name);
  const i = rules.findIndex((re) => re.test(n));
  return i < 0 ? 0 : rules.length - i;
}

/**
 * Orders a tile's products like the big apps do: the best of each popular brand first,
 * taking turns between brands (the top three brands get two places in the first round),
 * so the first screen shows Maggi, Yippee, Ching's... rather than twenty Maggi packs.
 * Within a brand: products with a photo first, then the smaller (cheaper) packs.
 * Brands not listed follow, photos first.
 */
export function orderByPopularity<T>(
  tile: string,
  items: T[],
  get: (item: T) => { name: string; hasPhoto: boolean; price: number },
): T[] {
  const rules = RULES[tile] ?? [];
  const groups: T[][] = rules.map(() => []);
  const rest: T[] = [];
  for (const item of items) {
    const n = plain(get(item).name);
    const i = rules.findIndex((re) => re.test(n));
    (i < 0 ? rest : groups[i]).push(item);
  }
  const within = (a: T, b: T) => {
    const x = get(a), y = get(b);
    return Number(y.hasPhoto) - Number(x.hasPhoto) || x.price - y.price || x.name.localeCompare(y.name);
  };
  groups.forEach((g) => g.sort(within));
  rest.sort((a, b) => {
    const x = get(a), y = get(b);
    return Number(y.hasPhoto) - Number(x.hasPhoto) || x.name.localeCompare(y.name);
  });
  const out: T[] = [];
  const at = groups.map(() => 0);
  for (let round = 0; groups.some((g, i) => at[i] < g.length); round++) {
    groups.forEach((g, i) => {
      // Name cards (no photo) wait until every brand's photos have had their turn.
      let take = round === 0 && i < 3 ? 2 : 1;
      while (take-- > 0 && at[i] < g.length) {
        if (!get(g[at[i]]).hasPhoto && groups.some((h, j) => at[j] < h.length && get(h[at[j]]).hasPhoto)) break;
        out.push(g[at[i]++]);
      }
    });
  }
  return [...out, ...rest];
}
