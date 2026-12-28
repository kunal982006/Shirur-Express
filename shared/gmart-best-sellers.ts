// The "G-Mart Best Sellers" row on the home page: hand-picked everyday food and drinks
// (no soaps or cosmetics). Name and size here are only how the card reads; price, photo and
// stock come from the G-Mart product itself (a card can bring its own better photo).
//
// The mix follows the town: about 70% everyday low-price packs, 25% mid-range, 5% premium.
// The order matters: well-known brands with clean photos come first, and a mid-range or
// premium item sits after every two or three low-price ones so the row never looks cheap.

export type BestSellerGroup = "snacks" | "drinks" | "sweet" | "grocery";

export const BEST_SELLER_GROUPS: { id: BestSellerGroup; label: string }[] = [
  { id: "snacks", label: "Snacks" },
  { id: "drinks", label: "Cold Drinks" },
  { id: "sweet", label: "Biscuits & Chocolates" },
  { id: "grocery", label: "Groceries" },
];

export interface BestSeller {
  id: string;
  name: string;
  size: string;
  group: BestSellerGroup;
  /** A better photo than the G-Mart one, when we have it. */
  imageUrl?: string;
}

const b = (id: string, name: string, size: string, group: BestSellerGroup, imageUrl?: string): BestSeller => ({ id, name, size, group, imageUrl });

export const GMART_BEST_SELLERS: BestSeller[] = [
  b("zdyiadtc8hthmp3zt41lwrpm", "Lay's Classic Salted", "28 g", "snacks"),
  b("dvg02xyqizevmiyxk7n4j249", "Coca-Cola", "Small bottle", "drinks"),
  b("iu27qoluh9o3gajnrgwqjjz0", "Dairy Milk Silk Mousse", "1 bar", "sweet"), // mid-range
  b("lw5uzlk41y0atuva47flo1ze", "Maggi Noodles", "Pack of 2", "snacks", "https://shirur-express.onrender.com/grocery/maggi-2-minute-noodles-pack-of-2.webp"),
  b("f39cq6l5gyrozlpxx14hzogp", "Oreo Chocolate", "Small pack", "sweet"),
  b("qp9nhvi7uscyng8ly6vu3att", "Kurkure Jowar Puffs", "Small pack", "snacks"),
  b("i63qk8hzxdcxm8ho8zsf2asf", "Mixed Dry Fruits", "250 g", "grocery"), // premium
  b("xkeb338vkbbmjonwmmvtsyq9", "Maaza", "150 ml", "drinks"),
  b("xallitipz3th01e7modl745k", "Fortune Atta", "1 kg", "grocery"),
  b("bktmbzb7jpeswzssg8gs1b8h", "Pringles Sour Cream & Onion", "40 g", "snacks"), // mid-range
  b("ekyhylmzgjavo2g6lv6u48bh", "Parle-G", "90 g", "sweet"),
  b("r817h6fkiqfjthp639jz7iyh", "Sprite", "250 ml", "drinks"),
  b("pf4v8jsns2qptecfgjwr850o", "India Gate Pulav Basmati Rice", "1 kg", "grocery"), // mid-range
  b("jkv8h0m4mp8xaqotqvwk5b0f", "Sugar", "1 kg", "grocery"),
  b("nt2yr70co3nm28gzzznytvw2", "Cadbury Dairy Milk", "Small bar", "sweet"),
  b("d7u4ih4j7ffwz9512r1oarnw", "Haldiram's Namkeen", "Small pack", "snacks"),
  b("cp0g98x11fb95uitx9pdnyt2", "Winkin' Cow Chocolate Shake", "180 ml", "drinks"), // mid-range
  b("skci2zpo87npx4c3icac7265", "Swastik Lite Bite Poha", "500 g", "grocery"),
  b("djwuxdxvpsaj4gnycatnfmuw", "Good Day Cashew", "Small pack", "sweet"),
  b("ckwabfrc44b4n9378guj8kh4", "Amul Butter", "200 g", "grocery"), // mid-range
  b("hg4lg7099oi9w82xz65c2prf", "Fortune Soya Oil", "840 g", "grocery"),
  b("gepyz643mae7voy7plaoq2ag", "Appy Fizz", "Small bottle", "drinks"),
  b("zj5o62h1h83nult088qd05s2", "Society Tea", "250 g", "grocery"), // mid-range
  b("kq0tvay2bzjn8dztdkth1ptp", "Sahyadri Kadak Tea", "100 g", "grocery"),
];
