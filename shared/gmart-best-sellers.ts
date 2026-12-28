// The "G-Mart Best Sellers" row on the home page: hand-picked everyday food and drinks
// (no soaps or cosmetics), in the order they show under "All". Name and size here are only
// how the card reads; price, photo and stock always come from the G-Mart product itself.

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
}

const b = (id: string, name: string, size: string, group: BestSellerGroup): BestSeller => ({ id, name, size, group });

export const GMART_BEST_SELLERS: BestSeller[] = [
  b("tl6nfcpq4rt2p8viex82vrin", "Kurkure Masala Munch", "₹20 pack", "snacks"),
  b("r817h6fkiqfjthp639jz7iyh", "Sprite", "250 ml", "drinks"),
  b("lw5uzlk41y0atuva47flo1ze", "Maggi Noodles", "150 g", "snacks"),
  b("nc03tsu8xb74rlainxj2qcw4", "KitKat", "₹20 pack", "sweet"),
  b("jkv8h0m4mp8xaqotqvwk5b0f", "Sugar", "1 kg", "grocery"),
  b("jxogez8gf46aqffe8g04kume", "Lay's Magic Masala", "₹20 pack", "snacks"),
  b("dvg02xyqizevmiyxk7n4j249", "Coca-Cola", "₹20 bottle", "drinks"),
  b("ekyhylmzgjavo2g6lv6u48bh", "Parle-G", "90 g", "sweet"),
  b("nbn5ezk2v5oc0siedpqrbdfs", "Gemini Sunflower Oil", "1 L", "grocery"),
  b("a9tiducbhom2jh3rmdz4hmbf", "Thums Up Can", "300 ml", "drinks"),
  b("lxbxh0sy19nstx0fwmwp2cnp", "Chitale Mini Bhakarwadi", "₹20 pack", "snacks"),
  b("fvucxc0u2v1n1vq1dund7pzg", "Oreo Vanilla", "₹20 pack", "sweet"),
  b("zfa6or8a98oregswzsgfblip", "Aashirvaad Select Atta", "5 kg", "grocery"),
  b("kfn1hlskvcbca88ef78a9r7a", "Sting Energy Drink", "₹20 bottle", "drinks"),
  b("eek9l34pnwsp5yucyiuld06t", "Yippee Noodles", "145 g", "snacks"),
  b("l9isjvdjjq0628g5rilc50a8", "Good Day Cashew", "90 g", "sweet"),
  b("n85bsqh123qz77hlonchqjn3", "India Gate Super Basmati Rice", "1 kg", "grocery"),
  b("xkeb338vkbbmjonwmmvtsyq9", "Maaza", "₹10 pack", "drinks"),
  b("s3xuravz3pmef2pdqqtq8ij9", "Dairy Milk Shots", "₹10 pack", "sweet"),
  b("zj5o62h1h83nult088qd05s2", "Society Tea", "250 g", "grocery"),
  b("hqrwmenin6h8x1zsugwi6kou", "Appy Fizz", "250 ml", "drinks"),
  b("yhzuasfu4zo7yziscpq0i1mf", "Fortune Poha", "500 g", "grocery"),
  b("i6uqcep3hbo0s79ta0tffnt3", "Toor", "1 kg", "grocery"),
  b("ckwabfrc44b4n9378guj8kh4", "Amul Butter", "200 g", "grocery"),
];
