// Every sentence the AI shopkeeper shows or speaks comes from these fixed templates.
//
// The model returns only a structured outcome (kind, product ids, quantities, which item is an
// alternative for what, language). It never writes the reply, so model prose, and any price it
// might invent in any wording, can never reach the screen or the speaker. Values placed into a
// template come only from:
//   - the final products, re-read from our database (name, customer price, quantity), and
//   - item names the customer typed themselves (allowlistCustomerWords), with no digits.
// Display text and speech are rendered from the same structure, so they always agree.

import { SHOPKEEPER_GREETING, type ShopkeeperLanguage } from "@shared/gmart-ai";

export type ReplyLanguage = ShopkeeperLanguage;
export type OutcomeKind = "items" | "clarify" | "off_topic" | "blocked" | "retry";

export type OutcomeItem = {
  /** Product name from our database. */
  name: string;
  /** Customer price in rupees, from our database (withCustomerPrice). */
  price: number;
  quantity: number;
  /** When this product replaces something the customer asked for: their words, else "". */
  alternativeFor: string | null;
  /** The size is not confirmed, or it is a costly guess: ask, do not count it as ready. */
  sizeCheck?: boolean;
};

export type Outcome = {
  kind: OutcomeKind;
  language: ReplyLanguage;
  items: OutcomeItem[];
  /** Not-found item names, already checked against the customer's own words. */
  notFoundNames: string[];
  /** Not-found items that could not be named (e.g. read from a photo). */
  notFoundOther: number;
  /** For "clarify": the item to ask about, already checked; empty to ask in general. */
  clarifyItem: string;
  /** More products are shown under the reply, so the customer can pick another type there. */
  moreOptions?: boolean;
};

const MAX_NAME_WORDS = 4;
const MAX_NAME_CHARS = 40;

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFC")
    // ASCII punctuation and the Devanagari danda become spaces; letters (any script) stay.
    .replace(/[!-\/:-@\[-`{-~\u0964\u0965\u2018-\u201f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Keeps a model-given item name only if the customer typed exactly those words, it has no
 * digits (so no amounts are echoed) and it is short. Returns the customer's own wording.
 */
export function allowlistCustomerWords(name: unknown, customerTexts: string[]): string | null {
  if (typeof name !== "string") return null;
  const n = normalize(name);
  if (!n || n.length > MAX_NAME_CHARS || n.split(" ").length > MAX_NAME_WORDS) return null;
  if (/[0-9\u0966-\u096f]/.test(n)) return null; // ASCII or Devanagari digits
  const padded = ` ${n} `;
  return customerTexts.some((t) => ` ${normalize(t)} `.includes(padded)) ? n : null;
}

const words = (s: string) => normalize(s).split(" ").filter(Boolean).map((w) => w.replace(/(?<=[a-z]{3})s$/, ""));

/** True when every word of the asked item is in the product's name ("biscuits", "Jimjam Biscuits 57 gm"). */
export function namesProduct(asked: string, productName: string): boolean {
  const have = words(productName);
  const want = words(asked);
  return want.length > 0 && want.every((w) => have.includes(w));
}

/** Same words, ignoring case, punctuation and plural s. */
export const sameWords = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");

export type RenderMode = "text" | "speech";

/** Rupees as shown and as spoken. Prices are numbers from our database only. */
export function formatPrice(price: number): string {
  return Number.isInteger(price) ? String(price) : price.toFixed(2);
}

type Strings = {
  money: (p: string, mode: RenderMode) => string;
  qty: (q: number, mode: RenderMode) => string;
  ready: (list: string) => string;
  alternative: (asked: string, item: string) => string;
  alternativeNoName: (item: string) => string;
  okQuestion: string;
  sizeCheck: (item: string) => string;
  more: (n: number) => string;
  total: (t: string) => string;
  notFoundList: (list: string) => string;
  notFoundCount: (k: number) => string;
  moreOptions: string;
  checkAndAdd: string;
  noneFound: string;
  clarifyItem: (x: string) => string;
  clarify: string;
  offTopic: string;
  blocked: string;
  retry: string;
};

const STRINGS: Record<ReplyLanguage, Strings> = {
  mr: {
    money: (p, m) => (m === "text" ? `₹${p}` : `${p} रुपये`),
    qty: (q, m) => (m === "text" ? `× ${q}` : `${q} नग`),
    ready: (l) => `हे सामान तयार आहे: ${l}.`,
    alternative: (a, i) => `${a} नाही, पण पर्याय आहे: ${i}.`,
    alternativeNoName: (i) => `जवळचा पर्याय: ${i}.`,
    okQuestion: "चालेल का?",
    sizeCheck: (i) => `${i}: साइज आणि किंमत तपासा. चालेल तर ती वस्तू निवडा.`,
    more: (n) => `आणि आणखी ${n} वस्तू`,
    total: (t) => `एकूण ${t}.`,
    notFoundList: (l) => `या वस्तू मिळाल्या नाहीत: ${l}.`,
    notFoundCount: (k) => `${k} वस्तू मिळाल्या नाहीत.`,
    moreOptions: "खाली आणखी पर्याय आहेत.",
    checkAndAdd: "यादी तपासा आणि 'Add all to cart' दाबा.",
    noneFound: "माफ करा, या वस्तू आत्ता G-Mart मध्ये मिळाल्या नाहीत.",
    clarifyItem: (x) => `तुम्हाला कोणत्या प्रकारचं ${x} हवं? थोडं स्पष्ट सांगा.`,
    clarify: "तुम्हाला नेमकं काय हवं ते थोडं स्पष्ट सांगा.",
    offTopic: "मी फक्त G-Mart किराणा सामानासाठी मदत करू शकतो.",
    blocked: "माफ करा, हे मी करू शकत नाही. कृपया वस्तूचं नाव सांगा.",
    retry: "थोडा वेळ लागला. कृपया पुन्हा सांगा.",
  },
  hi: {
    money: (p, m) => (m === "text" ? `₹${p}` : `${p} रुपये`),
    qty: (q, m) => (m === "text" ? `× ${q}` : `${q} पीस`),
    ready: (l) => `ये सामान तैयार है: ${l}।`,
    alternative: (a, i) => `${a} नहीं है, पर विकल्प है: ${i}।`,
    alternativeNoName: (i) => `मिलता-जुलता विकल्प: ${i}।`,
    okQuestion: "चलेगा?",
    sizeCheck: (i) => `${i}: साइज़ और कीमत देख लें। चलेगा तो इसे चुनें।`,
    more: (n) => `और ${n} सामान`,
    total: (t) => `कुल ${t}।`,
    notFoundList: (l) => `ये नहीं मिले: ${l}।`,
    notFoundCount: (k) => `${k} सामान नहीं मिले।`,
    moreOptions: "नीचे और विकल्प हैं।",
    checkAndAdd: "लिस्ट देखें और 'Add all to cart' दबाएं।",
    noneFound: "माफ कीजिए, ये सामान अभी G-Mart में नहीं मिले।",
    clarifyItem: (x) => `आपको कौन सा ${x} चाहिए? थोड़ा और बताइए।`,
    clarify: "आपको क्या चाहिए, थोड़ा और बताइए।",
    offTopic: "मैं सिर्फ G-Mart किराना सामान में मदद कर सकता हूँ।",
    blocked: "माफ कीजिए, यह मैं नहीं कर सकता। कृपया सामान का नाम बताइए।",
    retry: "थोड़ा समय लगा। कृपया फिर से बताइए।",
  },
  en: {
    money: (p, m) => (m === "text" ? `₹${p}` : `${p} rupees`),
    qty: (q, m) => (m === "text" ? `× ${q}` : `quantity ${q}`),
    ready: (l) => `Ready for you: ${l}.`,
    alternative: (a, i) => `No ${a}, but here is an alternative: ${i}.`,
    alternativeNoName: (i) => `Close alternative: ${i}.`,
    okQuestion: "Is that okay?",
    sizeCheck: (i) => `${i}: please check the size and price. Select it if it is okay.`,
    more: (n) => `and ${n} more ${n === 1 ? "item" : "items"}`,
    total: (t) => `Total ${t}.`,
    notFoundList: (l) => `Not available: ${l}.`,
    notFoundCount: (k) => `${k} ${k === 1 ? "item" : "items"} could not be found.`,
    moreOptions: "More options are below.",
    checkAndAdd: "Please check the list and tap 'Add all to cart'.",
    noneFound: "Sorry, these items are not available at G-Mart right now.",
    clarifyItem: (x) => `Which type of ${x} would you like? Please tell me a little more.`,
    clarify: "Please tell me a little more about what you need.",
    offTopic: "I can help only with G-Mart groceries.",
    blocked: "Sorry, I can't help with that. Please tell me the item name.",
    retry: "That took too long. Please say it again.",
  },
};

/** The greeting shown (and spoken) when the shopkeeper opens (shared with the client). */
export const GREETING = SHOPKEEPER_GREETING;

/** Products named in a reply; the rest are counted ("and 3 more"). Cards show every item. */
export const MAX_NAMED_ITEMS = 6;

/** Rupees for all items (price × quantity), from the final product records. */
export function outcomeTotal(items: OutcomeItem[]): number {
  return Math.round(items.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100;
}

export function renderReply(o: Outcome, mode: RenderMode = "text"): string {
  const s = STRINGS[o.language] || STRINGS.mr;
  if (o.kind === "blocked") return s.blocked;
  if (o.kind === "retry") return s.retry;

  const line = (i: OutcomeItem) => `${i.name} (${s.money(formatPrice(i.price), mode)} ${s.qty(i.quantity, mode)})`;
  const parts: string[] = [];
  const ready = o.items.filter((i) => !i.sizeCheck);
  const unsure = o.items.filter((i) => i.sizeCheck);
  const direct = ready.filter((i) => i.alternativeFor === null);
  const alts = ready.filter((i) => i.alternativeFor !== null);
  let named = 0;

  if (direct.length) {
    const shown = direct.slice(0, MAX_NAMED_ITEMS);
    named += shown.length;
    const list = shown.map(line);
    if (direct.length > shown.length) list.push(s.more(direct.length - shown.length));
    parts.push(s.ready(list.join(", ")));
  }
  const shownAlts = alts.slice(0, Math.max(0, MAX_NAMED_ITEMS - named));
  for (const a of shownAlts) parts.push(a.alternativeFor ? s.alternative(a.alternativeFor, line(a)) : s.alternativeNoName(line(a)));
  if (alts.length > shownAlts.length) parts.push(s.more(alts.length - shownAlts.length) + ".");
  if (alts.length) parts.push(s.okQuestion);
  if (ready.length > 1) parts.push(s.total(s.money(formatPrice(outcomeTotal(ready)), mode)));
  for (const u of unsure.slice(0, MAX_NAMED_ITEMS)) parts.push(s.sizeCheck(line(u)));

  const anyMissing = o.notFoundNames.length > 0 || o.notFoundOther > 0;
  if (!o.items.length && anyMissing && o.kind !== "off_topic") parts.push(s.noneFound);
  if (o.notFoundNames.length) parts.push(s.notFoundList(o.notFoundNames.join(", ")));
  if (o.notFoundOther > 0) parts.push(s.notFoundCount(o.notFoundOther));
  if (o.moreOptions) parts.push(s.moreOptions);
  // With other types on show below, a general "tell me more" question adds nothing.
  if (o.kind === "clarify" && !(o.moreOptions && !o.clarifyItem)) parts.push(o.clarifyItem ? s.clarifyItem(o.clarifyItem) : s.clarify);
  if (o.kind === "off_topic" && !o.items.length) parts.push(s.offTopic);
  if (ready.length) parts.push(s.checkAndAdd);
  if (!parts.length) parts.push(s.clarify);
  return parts.join(" ");
}
