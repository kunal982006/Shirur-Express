// G-Mart shop layout: four sections of picture tiles (Blinkit/Zepto style), each tile
// with a few sub-categories shown in a side rail. Every product is placed in a tile
// and sub-category from its name by the rules below (first matching rule wins), so
// new stock from the store's sheet lands in the right place without manual work.
//
// Labels are English first (main text) with Marathi underneath (helper text).

export type GrocerySub = { slug: string; en: string; mr: string };
export type GroceryTile = {
  slug: string;
  en: string;
  mr: string;
  section: string;
  /** Product photos (files in /grocery/) shown on the tile. */
  images: string[];
  subs: GrocerySub[];
};
export type GrocerySection = { slug: string; en: string; mr: string; tint: string };

export const GROCERY_SECTIONS: GrocerySection[] = [
  { slug: "kitchen", en: "Grocery & Kitchen", mr: "किराणा आणि स्वयंपाकघर", tint: "#FFF4E0" },
  { slug: "snacks", en: "Snacks & Drinks", mr: "स्नॅक्स आणि पेये", tint: "#FDECEC" },
  { slug: "beauty", en: "Beauty & Personal Care", mr: "सौंदर्य आणि काळजी", tint: "#F1ECFB" },
  { slug: "home", en: "Household", mr: "घरगुती वस्तू", tint: "#E8F5EE" },
];

const s = (slug: string, en: string, mr: string): GrocerySub => ({ slug, en, mr });

export const GROCERY_TILES: GroceryTile[] = [
  // ── Grocery & Kitchen ──
  { slug: "atta-rice-dal", en: "Atta, Rice & Dal", mr: "आटा, तांदूळ, डाळ", section: "kitchen",
    images: ["aashirvaad-atta-f35222.webp", "fortune-super-basmati-rice-1kg-00bb65.webp", "toor-bulk-1kg-9a9df5.webp"],
    subs: [s("atta", "Atta & Flours", "पीठ"), s("rice", "Rice", "तांदूळ"), s("dal", "Dals & Pulses", "डाळी, कडधान्ये"),
      s("poha-rawa", "Poha, Rawa & Sabudana", "पोहे, रवा, साबुदाणा"), s("sugar-salt", "Sugar, Salt & Jaggery", "साखर, मीठ, गूळ"),
      s("grains", "Grains & Millets", "धान्य")] },
  { slug: "oil-masala", en: "Oil & Masala", mr: "तेल, तूप, मसाले", section: "kitchen",
    images: ["fortune-soyabean-oil-a66947.webp", "everest-garam-masala-rs10-0aacaa.webp", "aashirvaad-svasti-cow-ghee-1-l-097a56.webp"],
    subs: [s("oil", "Cooking Oil", "खाद्यतेल"), s("ghee", "Ghee", "तूप"), s("powders", "Chilli, Haldi & Powders", "तिखट, हळद, पावडर"),
      s("masala", "Ready Masalas", "तयार मसाले"), s("whole", "Whole Spices", "खडे मसाले")] },
  { slug: "dairy-bread", en: "Dairy & Paneer", mr: "दूध, दही, पनीर", section: "kitchen",
    images: ["amul-butter-200gm-c17245.webp", "chitale-dahi-200gm-b22567.webp", "amul-malai-paneer-200-g-pouch-ad992c.webp"],
    subs: [s("milk", "Milk", "दूध"), s("curd-paneer", "Curd, Paneer & Shrikhand", "दही, पनीर, श्रीखंड"),
      s("butter-cheese", "Butter & Cheese", "बटर, चीज")] },
  { slug: "dry-fruits", en: "Dry Fruits", mr: "ड्राय फ्रूट्स", section: "kitchen",
    images: ["kaju-180-grade-1-a1dd88.webp", "badam-014134.webp", "kon-anjeer-250gm-ba9ee8.webp"],
    subs: [s("nuts", "Kaju, Badam & Nuts", "काजू, बदाम"), s("dates-raisins", "Dates, Raisins & Anjeer", "खजूर, मनुका, अंजीर"),
      s("seeds", "Seeds", "बिया")] },
  { slug: "sauces-pickles", en: "Sauces & Pickles", mr: "सॉस आणि लोणची", section: "kitchen",
    images: ["kissan-sweet-spicy-9f7b88.webp", "pravin-lime-pickle-200g-ed135d.webp", "chings-red-chilli-sauce-200g-f20955.webp"],
    subs: [s("sauces", "Sauces & Ketchup", "सॉस"), s("pickles", "Pickles & Chutney", "लोणची, चटणी"),
      s("spreads", "Jam, Honey & Spreads", "जॅम, मध"), s("baking", "Baking & Cooking Aids", "बेकिंग साहित्य")] },
  { slug: "instant-food", en: "Instant Food", mr: "झटपट पदार्थ", section: "kitchen",
    images: ["maggi-560gm-31e6c5.webp", "yippee-pasta-treat-0e4d24.webp", "mtr-poha-880676.webp"],
    subs: [s("noodles", "Noodles & Pasta", "नूडल्स, पास्ता"), s("mixes", "Ready Mixes", "रेडी मिक्स"),
      s("breakfast", "Oats, Muesli & Cereals", "ओट्स, सिरियल"), s("soups", "Soups", "सूप")] },
  { slug: "papad", en: "Papad & Fryums", mr: "पापड, कुरडई", section: "kitchen",
    images: ["nachani-papad-big-200gm-028b08.webp", "rice-papad-bulk-36ff6d.webp"],
    subs: [s("papad", "Papad", "पापड"), s("fryums", "Kurdai & Fryums", "कुरडई, सांडगे")] },

  // ── Snacks & Drinks ──
  { slug: "biscuits", en: "Biscuits", mr: "बिस्किटे", section: "snacks",
    images: ["parle-g-gold-68-75-gm-a4ef29.webp", "good-day-butter-rs10-1366cf.webp", "britannia-bourbon-chocolate-cream-biscuits-150-g-35cd5e.webp"],
    subs: [s("biscuits", "Biscuits", "बिस्किटे"), s("cookies", "Cookies & Cream Biscuits", "कुकीज"),
      s("cakes", "Cakes & Rusk", "केक, टोस्ट")] },
  { slug: "chips-namkeen", en: "Chips & Namkeen", mr: "चिप्स, फरसाण", section: "snacks",
    images: ["lays-spanish-tomato-tango-potato-chips-78g-62303e.webp", "kurkure-chilli-chatkara-7ed912.webp", "haldirams-namkeen-c468d7.webp"],
    subs: [s("chips", "Chips & Wafers", "चिप्स, वेफर्स"), s("namkeen", "Namkeen & Farsan", "फरसाण, चिवडा"),
      s("khakhra", "Khakhra & Healthy Snacks", "खाकरा, मखाना")] },
  { slug: "chocolates", en: "Chocolates & Sweets", mr: "चॉकलेट, गोळ्या", section: "snacks",
    images: ["dairy-milk-silk-fruit-nut-129gm-b80f9e.webp", "cadbury-perk-10-3g-cc57aa.webp", "parle-melody-391gm-7a4683.webp"],
    subs: [s("chocolates", "Chocolates", "चॉकलेट"), s("candies", "Toffees & Candies", "गोळ्या"),
      s("sweets", "Sweets & Chikki", "मिठाई, चिक्की")] },
  { slug: "tea-coffee", en: "Tea & Coffee", mr: "चहा, कॉफी", section: "snacks",
    images: ["society-tea-250gm-a6193c.webp", "nescafe-classic-coffe-small-sachet-721fff.webp", "bournvita-500gm-jar-449044.webp"],
    subs: [s("tea", "Tea", "चहा"), s("coffee", "Coffee", "कॉफी"), s("health-drinks", "Health Drinks", "हेल्थ ड्रिंक्स")] },
  { slug: "cold-drinks", en: "Cold Drinks & Juices", mr: "कोल्ड ड्रिंक्स", section: "snacks",
    images: ["sprite-740ml-6fb416.webp", "thums-up-can-300ml-fd0740.webp", "frooti-150ml-7d8365.webp"],
    subs: [s("soft-drinks", "Soft Drinks", "कोल्ड ड्रिंक्स"), s("juices", "Juices & Squash", "ज्यूस, सरबत"),
      s("milk-drinks", "Milk Drinks", "मिल्क ड्रिंक्स"), s("water-energy", "Water, Soda & Energy", "पाणी, सोडा")] },

  // ── Beauty & Personal Care ──
  { slug: "bath-body", en: "Bath & Body", mr: "साबण, अंघोळ", section: "beauty",
    images: ["santoor-sandal-turmeric-soap-418494.webp", "lifebuoy-handwash-675-ml-8fccf3.webp", "dettol-original-180gm-f3d3cc.webp"],
    subs: [s("soaps", "Soaps", "साबण"), s("handwash", "Handwash & Body Wash", "हँडवॉश"),
      s("lotion", "Body Lotion & Creams", "लोशन, क्रीम"), s("talc", "Talc & Powder", "पावडर")] },
  { slug: "hair-care", en: "Hair Care", mr: "केसांची काळजी", section: "beauty",
    images: ["head-shoulders-180ml-b3d375.webp", "parachute-300ml-4dff3e.webp", "pantene-pro-v-vit-b-conditioner-200ml-9c57b4.webp"],
    subs: [s("shampoo", "Shampoo", "शाम्पू"), s("conditioner", "Conditioner", "कंडिशनर"), s("hair-oil", "Hair Oil", "केसांचे तेल"),
      s("hair-colour", "Hair Colour & Mehendi", "हेअर कलर, मेहंदी"), s("hair-acc", "Combs & Accessories", "कंगवे")] },
  { slug: "oral-care", en: "Oral Care", mr: "दात", section: "beauty",
    images: ["colgate-max-fresh-red-spicy-70g-79ef27.webp", "oral-b-crisscross-antiplaq-b2g2-dc38ab.webp", "pepsodent-80gm-0bd6c4.webp"],
    subs: [s("toothpaste", "Toothpaste & Powder", "टूथपेस्ट"), s("toothbrush", "Toothbrush", "टूथब्रश"), s("mouthwash", "Mouthwash", "माउथवॉश")] },
  { slug: "face-skin", en: "Face & Skin", mr: "चेहरा, त्वचा", section: "beauty",
    images: ["himalaya-rose-facewash-50ml-f1d505.webp", "ponds-dreamflower-100gm-ae0896.webp", "nivea-creme-skin-cream-25-ml-28931d.webp"],
    subs: [s("face-wash", "Face Wash", "फेसवॉश"), s("creams", "Creams & Moisturisers", "क्रीम"),
      s("sunscreen-serum", "Sunscreen & Serum", "सनस्क्रीन, सीरम"), s("makeup", "Makeup & Kajal", "मेकअप, काजळ")] },
  { slug: "mens-grooming", en: "Men's Grooming", mr: "पुरुषांसाठी", section: "beauty",
    images: ["gillette-fusion-5-d47f53.webp", "old-spice-original-23b9e3.webp", "wild-stone-chief-100ml-532d0f.webp"],
    subs: [s("shaving", "Shaving", "शेव्हिंग"), s("deo", "Deos & Perfumes", "डिओ, परफ्यूम")] },
  { slug: "feminine-care", en: "Feminine Care", mr: "महिला स्वच्छता", section: "beauty",
    images: ["whisper-xl-6s-ec3b47.webp", "stayfree-secure-xl-18-d9699a.webp"],
    subs: [s("pads", "Sanitary Pads", "सॅनिटरी पॅड")] },
  { slug: "baby-care", en: "Baby Care", mr: "बाळाची काळजी", section: "beauty",
    images: ["pampers-happy-skin-pants-anti-rash-lotion-new-baby-5e938a.webp", "johnson-s-baby-hair-oil-200ml-64bf3e.webp", "himalaya-gentle-baby-shampoo-100ml-2b6aa5.webp"],
    subs: [s("diapers", "Diapers", "डायपर"), s("baby-bath", "Baby Bath & Skin", "बाळाचे साबण, तेल")] },
  { slug: "health", en: "Health & Wellness", mr: "औषधे, आरोग्य", section: "beauty",
    images: ["vicks-vaporub-10gm-rtm-637a5c.webp", "iodex-8g-346c96.webp", "dabur-sat-isabgol-120gm-b44342.webp"],
    subs: [s("pain-relief", "Pain Relief & Cold", "बाम, सर्दी"), s("digestive", "Digestive & Ayurveda", "पचन, आयुर्वेद"),
      s("first-aid", "First Aid & Hygiene", "प्रथमोपचार"), s("cotton", "Cotton & Buds", "कापूस, बड्स")] },

  // ── Household ──
  { slug: "detergents", en: "Detergent & Dishwash", mr: "डिटर्जंट, भांडी", section: "home",
    images: ["surf-excel-easy-wash-1-5kg-4b2b5d.webp", "tide-fresh-and-clean-1kg-3116d9.webp", "vim-dishwash-gel-lemon-900ml-8c88b5.webp"],
    subs: [s("detergent", "Detergent", "डिटर्जंट"), s("fabric", "Fabric Care", "कपड्यांची काळजी"), s("dishwash", "Dishwash", "भांडी धुणे")] },
  { slug: "cleaners", en: "Cleaners & Fresheners", mr: "साफसफाई", section: "home",
    images: ["harpic-bathroom-cleaner-250ml-db5bca.webp", "lizol-disinfectant-surface-cleaner-200ml-afd845.webp", "odonil-neem-air-freshener-192gm-16ffb7.webp"],
    subs: [s("toilet", "Toilet & Bathroom", "टॉयलेट, बाथरूम"), s("floor", "Floor & Surface", "फरशी"),
      s("fresheners", "Air Fresheners", "फ्रेशनर")] },
  { slug: "mops-brushes", en: "Mops & Brushes", mr: "मॉप, ब्रश, झाडू", section: "home",
    images: ["gala-smarty-spin-mop-14d78b.webp", "milton-t-mop-608faa.webp", "gala-handel-floor-scrubber-330a11.webp"],
    subs: [s("mops", "Mops & Wipers", "मॉप, वायपर"), s("brushes", "Brushes & Scrubbers", "ब्रश, घासणी"),
      s("brooms", "Brooms & Dusters", "झाडू")] },
  { slug: "kitchen-home", en: "Kitchen & Home Needs", mr: "गृहोपयोगी वस्तू", section: "home",
    images: ["ajanta-foil-paper-18m-90ebb6.webp", "pearlpet-6pcs-bottle-0d5ac2.webp", "spoon-eb395a.webp"],
    subs: [s("disposables", "Plates, Bowls & Foil", "पत्रावळी, फॉइल"), s("kitchenware", "Kitchenware", "भांडी, बाटल्या"),
      s("home-needs", "Home Needs", "इतर वस्तू")] },
  { slug: "pooja", en: "Pooja Needs", mr: "पूजा साहित्य", section: "home",
    images: ["hem-chandan-agarbatti-100gm-245834.webp", "mangaldeep-flora-6e7337.webp", "brass-diya-72ee99.webp"],
    subs: [s("agarbatti", "Agarbatti", "अगरबत्ती"), s("dhoop", "Dhoop & Sambrani", "धूप"),
      s("camphor-diya", "Camphor, Diya & Wicks", "कापूर, दिवा, वाती"), s("pooja-items", "Kumkum & Pooja Items", "कुंकू, पूजा वस्तू")] },
  { slug: "stationery", en: "Stationery", mr: "स्टेशनरी", section: "home",
    images: ["camlin-glue-stick-8gm-78a111.webp", "apsara-colour-pencil-24shades-a25f7f.webp", "natraj-gel-pen-1e52e5.webp"],
    subs: [s("pens", "Pens & Pencils", "पेन, पेन्सिल"), s("colours", "Colours & Art", "रंग"), s("books", "Notebooks & More", "वह्या, इतर")] },
  { slug: "repellents", en: "Mosquito & Insect", mr: "डास, कीटक", section: "home",
    images: ["good-knight-fabric-roll-on-c6c9b7.webp", "odomos-combi-pack-45ml-783041.webp", "mortein-2-in-1-insect-killer-spray-4bd795.webp"],
    subs: [s("mosquito", "Mosquito Repellents", "डास"), s("insect", "Insect Killers", "कीटकनाशक")] },
];

/** Quick shortcuts above the sections (student-friendly). */
export const GROCERY_QUICK: { label: string; emoji: string; tile: string; sub?: string }[] = [
  { label: "Munchies", emoji: "🍿", tile: "chips-namkeen" },
  { label: "Cold Drinks", emoji: "🥤", tile: "cold-drinks" },
  { label: "Instant", emoji: "🍜", tile: "instant-food" },
  { label: "Sweet Tooth", emoji: "🍫", tile: "chocolates" },
  { label: "Self Care", emoji: "🧴", tile: "face-skin" },
];

type Rule = [tile: string, sub: string, re: RegExp];

// Order matters: specific rules first (e.g. "chilli sauce" before "chilli",
// "baby shampoo" before "shampoo", "kaju katli" before "kaju").
const RULES: Rule[] = [
  // Corrections found by reviewing every product's placement.
  ["sauces-pickles", "spreads", /\b(peanut butter|pea butter(?! chi))/],
  ["biscuits", "cookies", /\b(good day butter)/],
  ["chocolates", "sweets", /\b(chilki|butter chikki)/],
  ["chips-namkeen", "chips", /\b(totus chips)/],
  ["sauces-pickles", "pickles", /\b(tech?ha)\b/],
  ["chips-namkeen", "khakhra", /\b(lotus (mini )?khakh?a?ra|navratna khakhra|tong garden)/],
  ["cold-drinks", "soft-drinks", /\b(diet coke|nimbooz)\b/],
  ["cold-drinks", "water-energy", /\b(kadak soda)\b/],
  ["cold-drinks", "milk-drinks", /\b(winkin cow|flavou?r milk)/],
  ["cold-drinks", "juices", /\b(no\.? ?1 juice|india.?s no)/],
  ["instant-food", "soups", /\b(ching.*soup|shevga soup)/],
  ["sauces-pickles", "pickles", /\b(ching.*chutney|bj .*(chutney|thecha)|chatni|chatney|mango pickle)/],
  ["sauces-pickles", "sauces", /\b(ching.*(sauce|vinegar|soy)|cider vinegar|mayonnaise|mayo\b|maggi pichkoo)/],
  ["oil-masala", "masala", /\b(ching.*masala|nilons manchurian|maggi (magic|masala a|special masala)|saffola classic masala)/],
  ["instant-food", "noodles", /\b(ching.*noodle|nilons roasted shewai|yippee pasta)/],
  ["instant-food", "breakfast", /\b(yoga bar|daliya|museli)/],
  ["instant-food", "mixes", /\b(gulab ?jamun mix|gits rabdi|itc pav bhaji)/],
  ["atta-rice-dal", "dal", /\b(nilons soya|soya badi)/],
  ["atta-rice-dal", "sugar-salt", /\b(madhur sugar|sahyadri gul|elaichi cube|sugar free 60)/],
  ["atta-rice-dal", "poha-rawa", /\b(recipia idli rawa|camel bharda)/],
  ["atta-rice-dal", "atta", /\b(recipia .*(flour|atta|sattu|bhajni)|recipia raghi)/],
  ["atta-rice-dal", "rice", /\b(mini gold rice|jeera rice|kesar rice|kolam jeera)/],
  ["sauces-pickles", "spreads", /\b(mix fruit jam|chocolate flavou?r syrup)/],
  ["sauces-pickles", "baking", /\b(mithai mate|falooda)/],
  ["chocolates", "sweets", /\b(chikki|kaju katali|kaju pista roll|gulkand roll|magix mix)/],
  ["chocolates", "candies", /\b(magic elaichi|fab jam)/],
  ["chocolates", "chocolates", /\b(5 ?star|galaxy|celebrations?|kitkat|kit kat)/],
  ["biscuits", "cakes", /\b(gobbles|choco ?pie|cadbury cake|milk rusk)/],
  ["biscuits", "cookies", /\b(oreo|chocobakes|dark fantasy|bounce|choco kiss|treat|parle h ?& ?s|bourbon|malkist)/],
  ["chips-namkeen", "khakhra", /\b(protein wafer|protin wafer|wafer bar)/],
  ["chips-namkeen", "namkeen", /\b(potato chiwda|jobsons combo|vithoba bhaji shev)/],
  ["oil-masala", "oil", /\b(shengdane oil|kardai oil)/],
  ["oil-masala", "masala", /\b(chakali masala|shev bhaji masala|butter chicken|paneer (masala|mix|tikka|butter)|(mutter|palak|shahi) paneer|kanda lasun)/],
  ["oil-masala", "whole", /\b(masala elaichi|khada masala)/],
  ["dry-fruits", "nuts", /\b(cashew badam .*combo|kaju flavoured)/],
  ["pooja", "camphor-diya", /\b(lamp oil|til prakash|deep oil|diya oil|ghee batti)/],
  ["pooja", "pooja-items", /\b(om shanti (kumkum|pure turmeric))/],
  ["detergents", "detergent", /\b(sargam)\b/],
  ["detergents", "fabric", /\b(fabric conditioner|softouch)/],
  ["detergents", "dishwash", /\b(trishul dishwash)/],
  ["cleaners", "toilet", /\b(trushine (bathroom|toilet|drainon)|dr squrely combo|spotzero by milton toilet)/],
  ["cleaners", "floor", /\b(essence of phneyle|spotzero by milton)/],
  ["repellents", "insect", /\b(rat gule|trishul naphthalene)/],
  ["bath-body", "handwash", /\b(handwash combo|hand wash combo|pears pure|body cleanser)/],
  ["bath-body", "lotion", /\b(nivea cocoa|secret body lotion|vaseline .*lotion|odeon (scrub|turmeric|turmaric))/],
  ["bath-body", "soaps", /\b(serum bar|vicco turmeric soap|almond drops soap|wild stone soap|park avenue (125|500)|cinthol .*deo|get real|cool blue 500)/],
  ["hair-care", "shampoo", /\b(dove (anti dandruff|haifall|hairfall) rs)/],
  ["hair-care", "conditioner", /\b(vit e conditioner|vit b conditioner|cond\b|(?<!fabric )conditioner)/],
  ["hair-care", "hair-acc", /\b(hair gel|styling)/],
  ["hair-care", "hair-oil", /\b(shikakai|badam oil)/],
  ["face-skin", "creams", /\b(hi ?fi|ho ?fi|everyuth .*(mask|tan|scrub)|sandalwood oil)/],
  ["face-skin", "makeup", /\b(lip balm|strawberry vitc)/],
  ["oral-care", "toothpaste", /\b(free tb|charcoal clean gel|dant manjan|dant kanti)/],
  ["mops-brushes", "brooms", /\b(zig zag kharata)/],
  ["mops-brushes", "brushes", /\b(bottel brush|bottle brush|bottel sponge|work top)/],
  ["mops-brushes", "mops", /\b(clip n fit)/],
  ["mens-grooming", "shaving", /\b(shave brush)/],
  ["stationery", "colours", /\b(brush pen)/],
  ["stationery", "pens", /\b(spin eraser|bold e mark)/],
  ["kitchen-home", "disposables", /\b(paper water glass|soup bowl|silk (plate|soup))/],
  ["kitchen-home", "kitchenware", /\b(seacor|chai spot)/],
  ["atta-rice-dal", "sugar-salt", /\b(top cook salt)/],
  ["oil-masala", "oil", /\b(tiger soya|tiger soyabin)/],
  ["oil-masala", "masala", /\b(tiger brand)/],
  ["papad", "papad", /\b(jelly papad)/],
  ["dry-fruits", "dates-raisins", /\b(kharik)\b/],
  ["tea-coffee", "health-drinks", /\b(bournvita chocolate|complan)/],
  // Local brands and store spellings that the general rules below would miss or misplace.
  ["pooja", "agarbatti", /\b(vakratund|alaukik|jb (bloom|envoy|delecate|delicate|fabulous|roji|musafir|indian kasturi|rang rasiya|aggarbatti)|lohana (?!.*(spray|dhoop|dhup|sambran|loban|gugal|cup))|laxmi okay lohana|black musk|touch ?wood|gold sandal|sandal 90|awesome 90|double diamond|blue star 100|sachha moti|kasturi|jordic|managaldeep|wipro garnet|aapki amanat|mini gold|patel (24|555|neck|nesty|nafiza)|apex uttar|premier stick|sone ka mandir|dhanlaxmi gold|guddani|bobby 100|om ?90|laximi atlanta|lalful|signature yolo)/],
  ["pooja", "camphor-diya", /\b(kapoor|bhimseni)/],
  ["pooja", "dhoop", /\b(samrani|lohana (spray|dhoop|cup))/],
  ["pooja", "pooja-items", /\b(gangajal|ghanti|halkund|vanesa)/],
  ["tea-coffee", "tea", /\b(vikram (gold|dust|masala|kadak)|new vikram|arambh|parivar|vidya insta|red lebel|lose tea|careganic)/],
  ["dry-fruits", "dates-raisins", /\b(kimia|aseel|happilo blue ?berry)/],
  ["dry-fruits", "seeds", /\b(karal|till? black|till\b)/],
  ["dry-fruits", "nuts", /\b(khobra|shengdane|mix dru ?fruits|coconut powder|makana|rajbhog)/],
  ["atta-rice-dal", "dal", /\b(mataki|matki)\b/],
  ["atta-rice-dal", "poha-rawa", /\b(sago)\b/],
  ["atta-rice-dal", "grains", /\b(bajari)\b/],
  ["atta-rice-dal", "atta", /\b(beson)\b/],
  ["atta-rice-dal", "sugar-salt", /\b(tata solt|sundaram cube|feelgud)/],
  ["atta-rice-dal", "rice", /\b(india gate|daawat|vintage gold|vg tini|tini ?mini|mini gold)/],
  ["oil-masala", "oil", /\b(khushbu soya|independence soya|sunny soya|riddam soya)/],
  ["oil-masala", "whole", /\b(khaskhas|khas khas|mahari|jagdalu)/],
  ["oil-masala", "powders", /\b(byadagi|turmaric)/],
  ["oil-masala", "masala", /\b(bj\b(?!.*(chutney|thecha|soup))|kacchi dabeli|gajgauri|solkadhi|vatan)/],
  ["sauces-pickles", "baking", /\b(999 |pushpak|recipia (herb|mixed|pizza|card|oregano|chilli|baking|cocoa|white choc|dry mango)|racipia|coockwell|tooti ?fruti|tutti ?frutti|custod)/],
  ["sauces-pickles", "sauces", /\b(ginger garlic paste|pizza topping|nilons)/],
  ["sauces-pickles", "pickles", /\b(chatney|techa)/],
  ["instant-food", "soups", /\b(knorr)\b/],
  ["instant-food", "noodles", /\b(nissin)\b/],
  ["instant-food", "mixes", /\b(chitale (inst|ist)|basundi mix|khaman mix|medu wada)/],
  ["chocolates", "sweets", /\b(sonpapdi|sonpapadi|modak|dhanasoun|dhana saunf)/],
  ["chocolates", "candies", /\b(tic tac|happy ?dent|falaro|falero|mazelo|milky plus)/],
  ["chocolates", "chocolates", /\b(kinder|snikers|crispello)/],
  ["biscuits", "cookies", /\b(bisscoff|biscoff|little hearts?|pure magic|milano|fabio|royale|magix|parle ?\.?coconut|nutri\.? ?crunch)/],
  ["biscuits", "cakes", /\b(elite (veg|milky))/],
  ["dairy-bread", "butter-cheese", /\b(laughing cow)/],
  ["dairy-bread", "milk", /\b(nestle every ?day|nestle everday|milk powder|dairy whitener)/],
  ["chips-namkeen", "namkeen", /\b(bhakarwadi|bakarwadi|bhadang|ribbon pakoda|mast mattar|jabsons|panipuri bulk|shahi lachha|snac tac|navrtan|kartik)/],
  ["chips-namkeen", "chips", /\b(french fries|fries)\b/],
  ["chips-namkeen", "khakhra", /\b(popcorn|protin bar|protein bar|peanut bar|nutri protin)/],
  ["cold-drinks", "soft-drinks", /\b(mounten dew|mountain dew)/],
  ["cold-drinks", "juices", /\b(peper boot|paper boat|viyu)/],
  ["baby-care", "diapers", /\b(babyhug)\b/],
  ["baby-care", "baby-bath", /\b(lal tail|dabur lal)\b/],
  ["feminine-care", "pads", /\b(whsper|nine (dc|naturally))/],
  ["bath-body", "soaps", /\b(glimmer|dettol (lime|lemen|lemon|lcy|icy|ice))/],
  ["bath-body", "lotion", /\b(nivea (nat|aloe|shea|express)|hair removal|veet)/],
  ["bath-body", "talc", /\b(yardley.*\d+ ?gm|imperial jasmine)/],
  ["mens-grooming", "deo", /\b(yardley london|(?<!ching.s )secret(?! body)|cupid angel|ramsons|ks sprak|ks spark|atom ?150|nivea fresh natural roll)/],
  ["hair-care", "shampoo", /\b(himalaya (ads|anti hair ?fall)|loreal (fall|dream|tr5|colou?r protect|hyaluron|glycolic)|h ?& ?c ac|clenic)/],
  ["hair-care", "hair-oil", /\b(almonds? drops|anmol|vasmol|vithoba)/],
  ["hair-care", "hair-colour", /\b(gar\.? ?nat|rich creme)/],
  ["face-skin", "creams", /\b(fair and handsome|ponds (hydra|bright)|odean face pack|odn gel|vicco coconut|white tone|bb cream|gulabari|organic harvest|botanical|patanjali beauty)/],
  ["face-skin", "face-wash", /\b(wipes)\b/],
  ["face-skin", "makeup", /\b(nail cutter|mhncone|mehndi cone)/],
  ["oral-care", "toothpaste", /\b(colagate|meawak)/],
  ["detergents", "fabric", /\b(softouch|softtouch|whitener|bleach)/],
  ["detergents", "detergent", /\b(fenna|more like|arial|machine liquid)/],
  ["detergents", "dishwash", /\b(cleaning powder|gala .*scrub|scrourer|utensil scrub)/],
  ["cleaners", "floor", /\b(trishul (phneyle|significant|sparkle|floor)|white cat|concentrated cle|multipurpose cleaner|all in 1|pitambari)/],
  ["cleaners", "fresheners", /\b(air pocket|air o car|godrej spic|wonder fresh|green pic)/],
  ["repellents", "mosquito", /\b(moitein|mortin|riffle)/],
  ["mops-brushes", "brooms", /\b(gajraj|dustpan)/],
  ["mops-brushes", "brushes", /\b(microfibre|microfiber|plunger|bath sponge|spotzero by milton)/],
  ["kitchen-home", "kitchenware", /\b(seasor|seaser|scissors?|hot pot|cup set|bottel)/],
  ["kitchen-home", "home-needs", /\b(gift set|essentials \d|daily essentials|starter)/],
  ["stationery", "pens", /\b(pentel|highlighter|q ?erase)/],
  ["chips-namkeen", "khakhra", /\b(too ?ya?u?mm?)\b/],
  ["sauces-pickles", "baking", /\b(cornflower)\b/],
  ["bath-body", "soaps", /\b(neem kanti)\b/],
  ["face-skin", "makeup", /\b(dulhan kon|mehendi kon)/],
  ["mops-brushes", "mops", /\b(clean up)\b/],
  ["biscuits", "biscuits", /\b(maska chaska)\b/],
  ["tea-coffee", "health-drinks", /\b(bour vita)\b/],
  ["face-skin", "creams", /\b(vit e|beetroot powder)\b/],
  ["face-skin", "face-wash", /\b(himalaya vitamin c)\b/],
  ["hair-care", "hair-oil", /\b(amonds drops)\b/],
  ["dairy-bread", "curd-paneer", /\b(chitale butterscotch)\b/],
  ["chocolates", "candies", /\b(jamin|jam-in)\b/],
  ["mens-grooming", "shaving", /\b(saloon)\b/],
  ["mens-grooming", "deo", /\b(yardley b1g1)\b/],
  ["chips-namkeen", "chips", /\b(american snacks)\b/],
  // Baby first, so baby soap/oil/shampoo don't land in adult care.
  ["baby-care", "diapers", /\b(pampers|mamy ?poko|huggies|diaper|diper|baby pants|nine (diaper|pants|ns|small|medium|large|xl|m|l|s)\b|snuggy|bambino)/],
  ["baby-care", "baby-bath", /\b(baby|johnson|sebamed baby|cerelac|lactogen|nan pro)\b/],

  // Feminine care
  ["feminine-care", "pads", /\b(whisper|wisper|stayfree|sofy|comfy|carefree|sanitary|nine (ultra|xl|xxl|thin|pads|dry)|nine\b.*pads?|(?<!cotton )pads?\b)/],

  // Oral care
  ["oral-care", "toothbrush", /\b(tooth ?brush|(?<!free )tb\b|criss ?cross|colgate zig ?zag|zig ?zag (charcoal|medium)|oral ?b|oral-b|super flexi|cibaca toothbrush|colgate (slim|super|zig|charcoal|charcole|toothbrush)|kids electric brush)/],
  ["oral-care", "mouthwash", /\b(mouth ?wash|listerine)\b/],
  ["oral-care", "toothpaste", /\b(tooth ?paste|colgate|pepsodent|close ?up|sensodyne|dabur red|meswak|babool|vicco vajradanti|tooth powder|dant manjan|lal dant|patanjali dant)/],

  // Repellents / insect
  ["repellents", "mosquito", /\b(good ?knight|goodknight|all ?out|odomos|mosquito|maxo|tortoise|coil|liquid ?vapou?ri[sz]er|machhar)\b/],
  ["repellents", "insect", /\b(mortein|hit\b|baygon|cockroach|insect|laxman rekha|naphthalene|naphthalin|moth ?ball|rat )/],

  // Fresheners & cleaners
  ["cleaners", "fresheners", /\b(odonil|air ?freshener|room ?freshener|ambi ?pur|oura|aer\b|car perfum|godrej aer)/],
  ["cleaners", "toilet", /\b(harpic|toilet ?cleaner|bathroom ?cleaner|sani ?fresh|domex|bloo\b|rim block|urinal)/],
  ["cleaners", "floor", /\b(lizol|phenyl|phynyl|floor ?cleaner|surface ?cleaner|colin\b|glass ?cleaner|disinfectant (floor|surface)|max ?kleen|kitchen ?cleaner|white ?phenyl|acid\b)/],

  // Detergents / dishwash / fabric
  ["detergents", "dishwash", /\b(vim\b|exo\b|pril\b|dish ?wash|dishwash|bartan|scrub ?pad|steel ?wool|scotch ?brite|tru ?shine dish|trushine 3in|tru shine kitchen|joy dishwash)/],
  ["detergents", "fabric", /\b(comfort\b|revive|ujala|robin ?blue|starch|fabric ?(softener|conditioner)|stiffener|vanish|tinopal|ezee)/],
  ["detergents", "detergent", /\b(surf\b|surf excel|tide\b|ariel|rin\b|wheel\b|nirma|ghadi|fena|henko|active wheel|detergent|washing ?powder|matic|sasa\b|mr white|power 1)/],

  // Mops, brushes, brooms
  ["mops-brushes", "brooms", /\b(broom|jhadu|jhadoo|kharata|duster|roof duster|cobweb)/],
  ["mops-brushes", "mops", /\b(mop|moppy|wiper|pocha|spin\b|bucket)/],
  ["mops-brushes", "brushes", /\b(brush|scrubber|scrubbe|loofah|juna|sponge wipe|cleaning cloth)/],

  // Pooja
  ["pooja", "dhoop", /\b(dhoop|dhup|sambrani|sambran|loban|gugal|guggul)\b/],
  ["pooja", "camphor-diya", /\b(kapur|camphor|diya|diye|vati\b|wicks?\b|batti\b|cotton wick|pooja oil)/],
  ["pooja", "agarbatti", /\b(agarbatti|aggarbatti|incense|zed black|hem\b|mangaldeep|cycle\b|moksh|bansuri|om shanti)/],
  ["pooja", "pooja-items", /\b(kunku|kumkum|kunkum|haldi kunku|gulal|ashtagandh|bukka|rangoli|janve|janeu|attar|chandan powder|pooja|puja|kalash|tulsi mala)/],

  // Stationery
  ["stationery", "colours", /\b(colou?r pencils?|crayons?|wax|water ?colou?r|oil pastels?|sketch pens?|camel\b|fevicryl|drawing|paint|poster colou?r)/],
  ["stationery", "pens", /\b(pen\b|pens\b|pencil|gel pen|ball pen|marker|natraj|apsara|cello|reynolds|lead\b|eraser|sharpener|tidy up|compass|scale\b|geometry|cam grip|grip pro)/],
  ["stationery", "books", /\b(notebook|note book|register|drawing book|glue|fevi ?stick|fevicol|tape\b|cellotape|stapler|camlin|classmate|writing kit|exam pad|envelope)/],

  // Men's grooming
  ["mens-grooming", "shaving", /\b(gillette|gillate|shav(e|ing)|razor|blade|cartridge|mach ?3|fusion|vector|guard\b|after ?shave|wilkinson|super max|7 o.?clock|laser\b)/],
  ["mens-grooming", "deo", /\b(deo|deodorant|perfume|wild ?stone|fogg|axe\b|denver|set ?wet|park ?avenue|engage|nivea men|old ?spice|body spray|kamasutra|ks spark|yardley.*(roll|gentleman|pocket)|roll ?on|attar spray|secret passion|eau de|clensta)/],

  // Hair care
  ["hair-care", "hair-colour", /\b(hair ?colou?r|garnier (nat|black|colou?r|\d)|casting|godrej (expert|black|rich)|indica|streax|bigen|henna|mehandi|mehendi|heena|black cream|kesh kala|nat\.?black)/],
  ["hair-care", "conditioner", /\b(conditioner|cond\b|condt)/],
  ["hair-care", "shampoo", /\b(shampoo|shampo|sampoo|shamp\b|(?<!parle )h ?& ?s|head ?(and|&)? ?shoulders?|clinic ?plus|sunsilk|suunsilk|pantene|pantine|dove (shampoo|intense|hair)|tresemme|nisha shampoo|meera shampoo|chik\b|kesh ?king shampoo|plix anti hair fall shampoo)/],
  ["hair-care", "hair-oil", /\b(hair ?oil|parachute|navratna|dabur amla|amla (hair )?oil|bajaj (almond|amla)|keo karpin|kesh ?king|nihar|almond drops|jasmine oil|coconut (hair )?oil|indulekha|anmol coconut|hair tonic|sesa)/],
  ["hair-care", "hair-acc", /\b(comb\b|hair ?band|hair clip|rubber band|hair ?pin)/],

  // Face & skin
  ["face-skin", "face-wash", /\b(face ?wash|facewash|fw\b|face ?scrub|cleanser|clean ?(&|and) ?clear)/],
  ["face-skin", "sunscreen-serum", /\b(sunscreen|sunscreem|sun ?screen|spf|serum|uv\b)/],
  ["face-skin", "makeup", /\b(kajal|eyeliner|lipstick|lip ?balm|nail ?polish|bindi|sindoor|compact|foundation|lakme|mascara|nail ?paint|mehandi cone|mehendi cone)/],
  ["face-skin", "creams", /\b(fair ?(&|and) ?lovely|glow ?(&|and) ?lovely|ponds? (cream|cold|light|white|age|bb)|nivea (creme|soft|cream)|boroplus|boro ?plus|vaseline|cold cream|face cream|moisturi[sz]er|vicco turmeric|himalaya (cream|nourishing)|rose water|aloe ?vera gel|charmis|olay|garnier (vit|light|bright|men)|lotus herbals|dot (and|&) key|plix|mamaearth|vlcc|joy\b)/],

  // Bath & body
  ["bath-body", "talc", /\b(talc|powder\b.*(ponds|cinthol|nycil|shower|santoor|navratna|dermi)|ponds? (dream|sandal|powder)|nycil|dermi ?cool|prickly heat)/],
  ["bath-body", "handwash", /\b(hand ?wash|handwash|hw\b|body ?wash|shower ?gel|bathing gel|santoor handwash|lifebuoy handwash)/],
  ["bath-body", "lotion", /\b(lotion|body ?milk|moisturi[sz]ing cream|petroleum jelly|cocoa butter)/],
  ["bath-body", "soaps", /\b(soap|sabun|lux\b|lifebuoy|santoor|dettol (original|cool|skincare|soap|\d)|cinthol|hamam|pears|dove\b|fiama|godrej no|no\.? ?1|medimix|margo|mysore sandal|rexona|liril|vivel|nirma bath|camay|multani|jo\b|patanjali (aloe|kanti)|chandrika|savlon soap|bathing bar|glycerine)/],

  // Health
  ["health", "cotton", /\b(cotton|ear ?buds|buds\b|tulips)/],
  ["health", "pain-relief", /\b(vicks|vaporub|babyrub|iodex|zandu|amrutanjan|moov|volini|relispray|balm|tiger balm|strepsils|halls|cough|crocin|disprin|saridon|vaporub|ointment)/],
  ["health", "digestive", /\b(isabgol|hajmola|eno\b|pudin hara|chyawanprash|chyavanprash|triphala|gas\b|digene|churna|ajwain ark|honitus|ashwagandha|giloy|kadha|dabur (chyawan|honitus|pudin))/],
  ["health", "first-aid", /\b(dettol (antiseptic|liquid|effective)|savlon|band ?aid|bandage|antiseptic|sanitizer|sanitiser|condom|thermometer|crepe|burnol|boroline|soframycin|betadine|mask\b|gloves)/],

  // Dairy & bread
  ["dairy-bread", "milk", /\b(toned milk|milk (pouch|packet)|amul taaza|gokul milk|chitale milk|katraj milk|britannia milk rs)/],
  ["dairy-bread", "curd-paneer", /\b(dahi\b(?!.*masala)|curd|paneer(?!.*(masala|mix|rtc|tikka))|shrikhand|amrakhand|buttermilk|chaas|taak\b|\btak\b)/],
  ["dairy-bread", "butter-cheese", /\b(butter\b(?!.*(cookies|biscuit|good day|chakli|cracker|bite|chikki|chicken|peanut))|cheese(?!.*(balls|puff|fryums|kurkure|lays|khakra|kaju|cheeslings))|cheese (cube|slice|spread)|go cheese|amul cheese|cheese cube)/],
  
  // Sweets before chocolates/nuts
  ["chocolates", "sweets", /\b(kaju katli|gulab ?jamun|gulabjam|soan ?papdi|soanpapadi|rasgulla|peda|barfi|ladoo|laddu|chikki|rajgira (roll|wadi|ladoo)|khadke|mithai|sheer khurma|rabdi|petha|aawla candy|aamla candy|amla candy)/],
  ["chocolates", "candies", /\b(toffee|toffees|melody|eclairs|kopiko|pulse\b|candy|lollipop|alpenliebe|mentos|center fresh|centre fresh|chupa|polo\b|pan pasand|kismi|mango bite|orange goli|goli\b|jelly\b.*(sweet|candy)|happydent|coffee bite|chocolairs|imli)/],
  ["chocolates", "chocolates", /\b(chocolate|choco\b|dairy ?milk|cadbury|kitkat|kit kat|perk|munch|5 ?star|five star|silk\b|bournville|celebrations?|gems\b|fuse|snickers|ferrero|nutties|temptations|dozo|amul dark|galaxy|bar one|milky ?bar|choclairs)/],

  // Biscuits
  ["biscuits", "cakes", /\b(cake|rusk|toast|swiss roll|muffin|brownie|choco ?pie|gobbles|ziggy)/],
  ["biscuits", "cookies", /\b(cookies?|good ?day|bourbon|dark fantasy|hide ?(&|and)? ?seek|jim ?jam|oreo|bounce|moms magic|mom.?s magic|nice ?time|unibic|20-20|20 20|cream biscuit|treat\b|happy happy|choco ?chip|chocobakes|nutri ?choice|marie gold)/],
  ["biscuits", "biscuits", /\b(biscuits?|biskit|parle ?g|parle-g|monaco|krackjack|krack jack|marie|milk bikis|crackers?|parle top|50-50|50 50|glucose biscuit|nutricrunch|nuticrunch|malkist|bakery|khari\b|nankhatai|milk shakti|maska chaska)/],

  // Chips & namkeen
  ["chips-namkeen", "khakhra", /\b(khakhra|khakra|khakara|makhana|roasted|puffs?\b|diet|millet (chips|puff)|too ?yumm?|jowar puff)/],
  ["chips-namkeen", "chips", /\b(chips?|wafers?|lays|lay.?s|pringles|bingo|kurkure|uncle ?chips|potato|banana wafer|tedhe medhe|cheetos|doritos|nachos|batata)/],
  ["chips-namkeen", "namkeen", /\b(namkeen|farsan|chiwda|chivda|bhujia|bhujiya|sev\b|shev\b|mixture|chakli|chakali|shankarpali|haldiram|bikaji|balaji|laxmi ?narayan|laxminarayan|ln\b|peanuts?\b.*(masala|salted|coated)|masala peanut|boondi|moong dal (namkeen|rs)|bhel|matar\b|chana jor|dal moth|kachori|samosa|mathri|gathiya|papdi|farali)/],

  // Tea/coffee/health drinks
  ["tea-coffee", "health-drinks", /\b(bournvita|bourn vita|horlicks|boost|complan|protinex|pediasure|milo|glucon|glucose-d|glucon-d|ensure|maltova|viva)\b/],
  ["tea-coffee", "coffee", /\b(coffee|coffe|nescafe|bru\b|sunrise|davidoff|continental coffee)/],
  ["tea-coffee", "tea", /\b(tea\b|chai\b|chaha|red label|tata (tea|agni|gold|premium)|wagh bakri|brooke bond|taj ?mahal|society|lipton|green tea|tetley|sahyadri|aarambh|girnar|sunehri|kadak|tea masala)/],

  // Cold drinks
  ["cold-drinks", "milk-drinks", /\b(amul kool|kool\b|smoodh|milk ?shake|flavou?red milk|lassi|cold coffee|hershey|badam drink)/],
  ["cold-drinks", "water-energy", /\b(water\b|bisleri|kinley|aquafina|soda\b|red bull|monster|sting|energy drink|gatorade|glucose drink|jeera soda|club soda)/],
  ["cold-drinks", "juices", /\b(juice|frooti|maaza|slice\b|real\b|tropicana|paper ?boat|squash|crush|sharbat|syrup|rasna|tang\b|appy|raw pressery|nimbu pani|nimbooz|rooh ?afza|kokum sarbat|mala.?s|mapro|b natural|kissan juice)/],
  ["cold-drinks", "soft-drinks", /\b(pepsi|coca ?cola|coke|sprite|fanta|thums ?up|7 ?up|mirinda|limca|mountain dew|campa|soft drink|cold drink|bovonto)/],

  // Instant food
  ["instant-food", "soups", /\b(soup)\b/],
  ["instant-food", "breakfast", /\b(oats|muesli|cornflakes|corn flakes|chocos|kelloggs?|kelloggis|froot loops|cereal|wheat flakes|daliya|dalia)\b/],
  ["instant-food", "noodles", /\b(noodles?|maggi|yippee|top ramen|ching.?s|wai ?wai|pasta|penne|macaroni|vermicelli|sevai|shevai|spaghetti|wicked gud|cup noodle|cuppa|disano|borges)/],
  ["instant-food", "mixes", /\b(mtr|gits|instant|ready to eat|ready mix|idli mix|dosa mix|upma|kheer mix|dhokla|rava idli|jalebi mix|gulab jamun mix|ready meal|haldiram.*(ready|minute)|kitchens of india|rtc|rte)/],

  // Sauces & pickles
  ["sauces-pickles", "pickles", /\b(pickle|achar|aachar|loncha|lonche|chutney|chatani|chatni|thecha|murabba)/],
  ["sauces-pickles", "spreads", /\b(jam\b|honey|peanut butter|nutella|spread|marmalade|gulkand|dates syrup)/],
  ["sauces-pickles", "sauces", /\b(sauce|ketchup|kissan|maggi (hot|rich|masala sauce)|soya sauce|schezwan|vinegar|mayonnaise|dip\b|tomato puree|ching.?s .*sauce)/],
  ["sauces-pickles", "baking", /\b(custard|baking|essence|food colou?r|corn ?flour|cornflour|jelly|cocoa|icing|yeast|agar|gelatin|cake mix|vanilla|cookwell|weikfield|oregano|chilli flakes|tasteeto|seasoning)/],

  // Papad
  ["papad", "fryums", /\b(kurdai|fryums|sandge|sandgi|papdi\b|sabudana papad|potato papad|chakri|nylon|samosa papad)/],
  ["papad", "papad", /\b(papad|papadum|lijjat|lizat|appalam)/],

  // Dry fruits
  ["dry-fruits", "seeds", /\b(seeds?|sabja|chia|flax|alshi|javas|til\b|sesame|pumpkin|sunflower seeds|melon seeds|charoli|chironji)/],
  ["dry-fruits", "dates-raisins", /\b(khajur|dates?\b|kharik|raisins?|manuka|kismis|kishmish|anjeer|anjir|apricot|jardalu|prunes|cranberr|berries|munakka)/],
  ["dry-fruits", "nuts", /\b(kaju|cashew|badam|almonds?|pista|pistachio|akrod|walnut|wal nut|dry ?fruit|mix nuts|nuts?\b|makhana)/],

  // Oil & masala
  ["oil-masala", "ghee", /\b(ghee|tup|vanaspati|dalda|banaspati)\b/],
  ["oil-masala", "oil", /\b(oil|tel\b|sunflower|soyabean|soya ?bean|groundnut oil|mustard oil|rice bran|kachi ghani|olive|palm oil|gemini|fortune (soya|sun|rice|kachi|mustard|groundnut)|saffola (active|gold|total|tasty)|sundrop|dhara|freedom|vilina|samrat sun|independence sun|sunny sun|tiger soya|cooking oil)/],
  ["oil-masala", "powders", /\b(chilli|chili|mirchi|tikhat|lal mirch|kashmiri|haldi|halad|turmeric|dhania powder|dhana powder|coriander powder|jeera powder|hing|asafoetida|amchur|dry mango|black salt|kala namak|ginger powder|sunth|mangalmirti|garlic powder)/],
  ["oil-masala", "masala", /\b(masala|garam|biryani|briyani|chicken|mutton|pav ?bhaji|sambar|rasam|chole|kitchen king|meat|fish|egg curry|paneer (tikka|butter)|goda|kanda lasun|misal|chaat|chat masala|everest|mdh|suhana|catch\b|badshah|ravi ?magic|ravimagic|ambari|chhole|dal makhani|kasuri methi|kasoori)/],
  ["oil-masala", "whole", /\b(jeera|jire|cumin|mohari|mustard|rai\b|dhana\b|dhane|coriander|lavang|clove|dalchini|cinnamon|miri|kalimiri|kali miri|pepper|elaichi|velchi|cardamom|badishep|badi shep|saunf|fennel|ova\b|ajwain|methi|fenugreek|tej ?patta|bay leaf|jaiphal|nutmeg|javitri|star anise|chakri phool|dagadful|dagad ?phool|khada masala|kesar|saffron|marathi moggu|kokum|kokam|chinch|tamarind|imli|shahjeera|khus ?khus|poppy|nagkeshar|triphala)/],

  // Atta / rice / dal / poha / sugar
  ["atta-rice-dal", "sugar-salt", /\b(sugar|sakhar|salt\b|namak|jaggery|gul\b|gud\b|gul patti|khadi sakhar|mishri|tata salt|saindhav|sendha|crystal salt|jaggery powder|icing sugar)/],
  ["atta-rice-dal", "poha-rawa", /\b(poha|pohe|rawa|rava|sooji|suji|semolina|sabudana|shabudana|murmura|kurmura|chirmure|vermicelli|daliya|dalia|lapshi|upwas|upvas|bhagar|varai|rajgira\b(?!.*(roll|wadi|ladoo|chikki)))/],
  ["atta-rice-dal", "atta", /\b(atta|aata|flour|pith|peeth|besan|basan|maida|bajri pith|jwari pith|nachani pith|thalipeeth|bhajani|anarse|chakli bhajani|corn flour|makka|shingada|rice flour)/],
  ["atta-rice-dal", "rice", /\b(rice|tandul|basmati|kolam|indrayani|ambemohar|ambe mohar|sona masoori|hmt|jeera rice|kali ?mooch|kalimuch|chinnor|biryani rice|steam rice|tukda|dubar|mogra|bullet|sortex|exotica|royal taste|ganpati|govind|kota|sonpari|rathbhog|udan pari|namo namo|bundi basmati|dheeya|swan rice|deer special|rcb|liberty|mother india|devdatta|bundi|kesar rice|kolam rice|abba hujur|urvee|mulshi|yog|chotu|dirhaim|bharda)/],
  ["atta-rice-dal", "dal", /\b(dal|daal|toor|tur\b|tuvar|moong|mung|masur|masoor|urad|udid|chana|harbhara|kabuli|rajma|matki|chavali|chawli|watana|vatana|peas|kulith|kulthi|hulga|wal\b|val\b|kale wal|futana|soya ?(wadi|chunks|badi)|soyawadi|lobia|green gram)/],
  ["atta-rice-dal", "grains", /\b(gahu|gehu|wheat|jwari|jowar|jwar|bajri|bajra|nachani|ragi|makka|maize|millet|barley|oats grain|corn\b|sorghum|kodo|varai|rajgira|quinoa|khapli)/],

  // Kitchen & home
  ["kitchen-home", "disposables", /\b(plate|bowl|dona|patravali|pattal|foil|cling|wrap|paper ?cup|glass(es)? (paper|plastic)|disposable|tissue|napkin|garbage ?bag|dustbin ?bag|zip ?lock|straw|butter paper|silk plate)/],
  ["kitchen-home", "kitchenware", /\b(bottle|tiffin|lunch ?box|container|spoon|mug|glass\b|jug|knife|peeler|grater|tray|tumbler|kadai|tawa|cooker|flask|casserole|strainer|chopping|ladle|tong|whisk|milton\b(?!.*(mop|wiper|brush|broom|kharata|duster|doormat)))/],
  ["kitchen-home", "home-needs", /\b(matchbox|match ?box|candle|battery|cell\b|bulb|torch|hanger|clip\b|rope|lock|doormat|mat\b|umbrella|bag\b|carry bag|fevikwik|thread|needle|naphthal|shoe polish|cherry blossom|kiwi\b|mug\b|bucket|tub\b|basin|stool|chair)/],
];

// Old store categories → where a product goes when no rule matches.
const FALLBACK: Record<string, [string, string]> = {
  "Personal Care & Health": ["health", "first-aid"],
  "Snacks & Packaged Foods": ["chips-namkeen", "namkeen"],
  "Staples & Cooking Essentials": ["atta-rice-dal", "grains"],
  "Household & Cleaning": ["kitchen-home", "home-needs"],
  "Spices & Masalas": ["oil-masala", "masala"],
  "Beverages": ["cold-drinks", "juices"],
  "Puja Needs & General": ["pooja", "agarbatti"],
  "Dairy & Fresh": ["dairy-bread", "curd-paneer"],
};

// Store names from the stock sheet sometimes carry broken characters
// ("medimix 75Ã_x0097_6 gm", "ODEAN perfumeâ_x0080_¦"). Shows them cleanly.
export function cleanProductName(name: string): string {
  return name
    .replace(/[Ãã]_x0097_\s*/g, "×")
    .replace(/[Ââ]_x0080_¦/g, "")
    .replace(/[Ãã]¨/g, "è")
    .replace(/_x00[0-9a-f]{2}_/gi, "")
    .replace(/\s*\.{2,}\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function normalizeProductName(name: string): string {
  return name
    .toLowerCase()
    .replace(/â_x0080_¦|ã_x0097_|ã¨|à¥§/g, " ")
    .replace(/[_.,()/+*-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tile and sub-category for a product, from its name (and the old category as a last resort). */
export function classifyGroceryProduct(name: string, oldCategory?: string | null): { tile: string; sub: string; matched: boolean } {
  const n = ` ${normalizeProductName(name)} `;
  for (const [tile, sub, re] of RULES) if (re.test(n)) return { tile, sub, matched: true };
  const fb = (oldCategory && FALLBACK[oldCategory]) || ["kitchen-home", "home-needs"];
  return { tile: fb[0], sub: fb[1], matched: false };
}

export function findGroceryTile(slug: string): GroceryTile | undefined {
  return GROCERY_TILES.find((t) => t.slug === slug);
}

// Product rows on the G-Mart home screen. Kitchen Needs and Snack Time always show;
// Nashta shows in the morning, Instant Food in the morning and 4–9 PM (store time, IST).
// Products are picked by their exact store name (missing ones are skipped).
export const GMART_OPEN_HOUR = 10;
export const GMART_CLOSE_HOUR = 22;

export type GroceryRow = {
  key: string;
  en: string;
  mr: string;
  emoji: string;
  /** Hours [from, to) in IST when the row shows; empty = always. */
  hours: [number, number][];
  /** Tile to open for "See all". */
  tile: string;
  names: string[];
};

export const GROCERY_ROWS: GroceryRow[] = [
  { key: "nashta", en: "Chaha & Nashta", mr: "सकाळचा चहा-नाश्ता", emoji: "☀️", hours: [[6, 12]], tile: "tea-coffee",
    names: ["Red Label 100gm", "Society Tea 250gm", "Nescafe Classic", "Parle G 250 gm", "Good Day 150gm", "Parle Marie Rs40",
      "Elite Rusk 200gm", "Mtr Poha", "Mtr Upma", "Bournvita 500gm Jar", "Kelloggs Chocos", "Saffola Masala Oats",
      "Amul Butter 200gm", "Amul Taaza Fresh Toned Milk 200 ml"] },
  { key: "instant", en: "Maggi & Instant Food", mr: "झटपट खाणं", emoji: "🍜", hours: [[6, 12], [16, 21]], tile: "instant-food",
    names: ["Maggi 2minute Noodles 150gm", "Maggi 560gm", "Maggi Masala Cuppa", "Yippee Noodles 145.2gm",
      "Chings Manchurian Instant Noodles", "Sunfeast Yippee Quik Mealz", "Yippee Pasta Treat", "Maggi 300gm",
      "Knorr Thick Tomato Soup 51gm", "Knorr Hot & Sour Veg 11 G", "Mtr Poha", "Mtr Upma"] },
  { key: "kitchen", en: "Kitchen Needs", mr: "रोजचा किराणा", emoji: "🍳", hours: [], tile: "atta-rice-dal",
    names: ["Aashirvaad Atta", "Fortune Soya Pp 840gm", "Toor 1kg", "Sugar 1kg", "Tata Salt Lite 1 kg Pouch",
      "Fortune Rozana Super Basmati 1kg", "Halad 25gm", "Ambari Mirchi Powder 100gm", "Aashirvaad Svasti Cow Ghee 1 L",
      "Fortune Besan 500gm", "Moong Dal.", "Suhana Supar Garam Masala", "Jeera Powder 50gm."] },
  { key: "snacks", en: "Snack Time", mr: "चटपटीत खाऊ", emoji: "🍿", hours: [], tile: "chips-namkeen",
    names: ["Lays Wafer Classic Salted 28 G", "Kurkure Solid Masti Masala", "Haldirams Moong Dal Namkeen 35 G", "Bingo Mad Angels",
      "Dairy Milk 105gm", "5star 10rs", "Thums Up 250ml", "Coca Cola 20rs", "Frooti 150ml", "Hide&seek Milano 20gm",
      "Dark Fantasy Bourbon 63gm", "Too Yumm! Veggie Stix", "Sprite 250ml"] },
];

/** Current hour (0–23) in Shirur (IST), whatever the phone's time zone. */
export function istHour(now: Date = new Date()): number {
  return Math.floor(((now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440) / 60);
}

export function rowShowsAt(row: GroceryRow, hour: number): boolean {
  return !row.hours.length || row.hours.some(([from, to]) => hour >= from && hour < to);
}
