// The "G-Mart Best Sellers" row on the home page: hand-picked everyday food and drinks
// (no soaps or cosmetics), the cheaper packs where G-Mart has them, in the order they show under "All". Name and size here are only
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
  b("qp9nhvi7uscyng8ly6vu3att", "Kurkure Jowar Puffs", "₹10 pack", "snacks"),
  b("r817h6fkiqfjthp639jz7iyh", "Sprite", "250 ml", "drinks"),
  b("lw5uzlk41y0atuva47flo1ze", "Maggi Noodles", "150 g", "snacks"),
  b("vuuw63oik8pnu12aue74hatf", "KitKat", "₹10 pack", "sweet"),
  b("jkv8h0m4mp8xaqotqvwk5b0f", "Sugar", "1 kg", "grocery"),
  b("zdyiadtc8hthmp3zt41lwrpm", "Lay's Classic Salted", "28 g", "snacks"),
  b("dvg02xyqizevmiyxk7n4j249", "Coca-Cola", "₹20 bottle", "drinks"),
  b("ekyhylmzgjavo2g6lv6u48bh", "Parle-G", "90 g", "sweet"),
  b("hg4lg7099oi9w82xz65c2prf", "Fortune Soya Oil", "840 g", "grocery"),
  b("wdokb8mj811ysyq57ug25wkp", "Real Mango Koolerz", "150 ml", "drinks"),
  b("d7u4ih4j7ffwz9512r1oarnw", "Haldiram's Namkeen", "₹10 pack", "snacks"),
  b("f39cq6l5gyrozlpxx14hzogp", "Oreo Chocolate", "₹10 pack", "sweet"),
  b("xallitipz3th01e7modl745k", "Fortune Atta", "1 kg", "grocery"),
  b("kfn1hlskvcbca88ef78a9r7a", "Sting Energy Drink", "₹20 bottle", "drinks"),
  b("pjtocqkv4cljvju228wqo5oq", "Ching's Schezwan Noodles", "₹15 pack", "snacks"),
  b("djwuxdxvpsaj4gnycatnfmuw", "Good Day Cashew", "₹5 pack", "sweet"),
  b("yqbwo8hx2cmhn65138jrbq3h", "Bhavani Gold Rice", "1 pack", "grocery"),
  b("xkeb338vkbbmjonwmmvtsyq9", "Maaza", "₹10 pack", "drinks"),
  b("nt2yr70co3nm28gzzznytvw2", "Cadbury Dairy Milk", "₹5 pack", "sweet"),
  b("kq0tvay2bzjn8dztdkth1ptp", "Sahyadri Kadak Tea", "100 g", "grocery"),
  b("gepyz643mae7voy7plaoq2ag", "Appy Fizz", "₹10 bottle", "drinks"),
  b("skci2zpo87npx4c3icac7265", "Swastik Lite Bite Poha", "500 g", "grocery"),
  b("i6uqcep3hbo0s79ta0tffnt3", "Toor", "1 kg", "grocery"),
  b("udxzto7sdu01yqdvzrdqp1ys", "Amul Butter", "₹10 pack", "grocery"),
];
