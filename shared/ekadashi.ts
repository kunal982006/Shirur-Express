// Ekadashi (4 Dec 2026): fasting dishes and fasting-friendly drinks, shown until 9 pm IST as a
// home carousel slide, an "Upvas" page and the top of "What Shirur is Ordering".

export const EKADASHI_ENDS_AT = new Date("2026-12-04T21:00:00+05:30").getTime();

// Fasting days that show the same fasting list. Datta Jayanti (23 Dec 2026) has its own home
// banner with a close button; Ekadashi used the carousel slide.
export interface UpvasDay {
  key: "ekadashi" | "datta-jayanti";
  name: string;    // Marathi name
  label: string;   // badge, e.g. "Ekadashi Special"
  startsAt: number;
  endsAt: number;
  endsText: string; // "रात्री ९"
}

export const UPVAS_DAYS: UpvasDay[] = [
  { key: "ekadashi", name: "एकादशी", label: "Ekadashi Special", startsAt: new Date("2026-12-04T00:00:00+05:30").getTime(), endsAt: EKADASHI_ENDS_AT, endsText: "रात्री ९" },
  { key: "datta-jayanti", name: "दत्त जयंती", label: "Datta Jayanti Special", startsAt: new Date("2026-12-23T00:00:00+05:30").getTime(), endsAt: new Date("2026-12-23T22:00:00+05:30").getTime(), endsText: "रात्री १०" },
];

/** The fasting day going on now, if any. */
export const currentUpvasDay = (now = Date.now()) => UPVAS_DAYS.find((d) => now >= d.startsAt && now < d.endsAt) || null;
/** True on any fasting day (the Upvas page, tab and list are on). */
export const isEkadashiLive = (now = Date.now()) => !!currentUpvasDay(now);

export type EkadashiGroup = "food" | "lassi" | "juice" | "shake";

export const EKADASHI_GROUPS: { key: EkadashiGroup; title: string }[] = [
  { key: "food", title: "🍽️ उपवासाचे पदार्थ" },
  { key: "lassi", title: "🥛 लस्सी व ताक" },
  { key: "juice", title: "🍹 फळांचे ज्यूस" },
  { key: "shake", title: "🥤 मिल्क शेक व मस्तानी" },
];

// Menu item id, row, and today's "ordered" figure for What Shirur is Ordering.
export const EKADASHI_ITEMS: { id: string; group: EkadashiGroup; figure: number }[] = [
  { id: "z74u9opv6qfecvrmbycb0fwj", group: "food", figure: 46 },  // Sabudana Khichadi, Sadguru
  { id: "u21owku79lh7vn8pih3mmoqb", group: "food", figure: 39 },  // Sabudana Vada, Sadguru
  { id: "xdmlkhlme9ypd0qsixsv86bb", group: "food", figure: 9 },   // Fruit Salad, Nikhara
  { id: "t7lllatpi9hxhp1neio9it5r", group: "lassi", figure: 27 }, // Plain Taak, Sadguru
  { id: "spk3yydghfjgcvykwwqudeua", group: "lassi", figure: 21 }, // Plain Lassi Full, Sadguru
  { id: "cp6t2ssrfcha1tmiiuj78uk1", group: "lassi", figure: 14 }, // Lassi, Elite
  { id: "nsk70mn7u2nof8dbsxm4mt15", group: "lassi", figure: 12 }, // Plain Lassi, Suman
  { id: "gx567pgjjdi4w94g38gibcuy", group: "lassi", figure: 8 },  // Desi Lassi, Rana Sahab
  { id: "zslyyf47ytlhpxa7p5xfp6di", group: "juice", figure: 18 }, // Mosambi Juice, Sadguru
  { id: "yd6ag2jippngiixshes77sow", group: "juice", figure: 13 }, // Pomegranate Juice, Elite
  { id: "c7d0gqknye69uqcqedvpxzpf", group: "juice", figure: 11 }, // Mosambi Juice, Suman
  { id: "e9397e81-7ec6-4938-ad69-f2954c72972d", group: "juice", figure: 10 }, // Watermelon Juice, Sunshine
  { id: "c783c84c-98b5-46c1-a3b4-ae2c6506c4c4", group: "juice", figure: 7 },  // Orange Juice, Sunshine
  { id: "qxnexsstpec7upfe8gm3x260", group: "shake", figure: 15 }, // Banana Milk Shake, Sadguru
  { id: "i3nejj7rb5cys7lq35rpqizn", group: "shake", figure: 13 }, // Mango Mastani, Aroma
  { id: "tv51cpamg0fswuulrjsepxwg", group: "shake", figure: 11 }, // Mix Fruit Milk Shake, Elite
  { id: "mvbb0lbc6jjt0orohf1af2iz", group: "shake", figure: 9 },  // Chiku Milk Shake, Elite
  { id: "tvflxpwl7jthz68pfzmpmpdo", group: "shake", figure: 8 },  // Anjeer Milk Shake, Aroma
  { id: "kxhbo380sklxufrugln5k10h", group: "shake", figure: 6 },  // Spl Mango Mastani, Woodland
];
