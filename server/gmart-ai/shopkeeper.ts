// The G-Mart AI shopkeeper: a Gemini function-calling loop over our own grocery search.
//
// Trust boundary: the model only chooses. It returns a structured outcome through
// propose_cart (kind, product ids, quantities, which product is an alternative for which asked
// item, not-found names, language). The server then:
//   - keeps only ids that our search returned in this request (invented ids are dropped),
//   - re-reads those ids from the database at the end of the request and keeps only products
//     that are still G-Mart's and in stock, at customer price (withCustomerPrice),
//   - keeps item names only if the customer typed those words (allowlistCustomerWords),
//   - writes the reply itself from fixed templates (templates.ts) using those final records.
// No model prose is ever shown or spoken, so no model-made price can reach the customer.
//
// This module has no database or network imports; routes.ts passes them in (ShopkeeperDeps),
// which keeps it testable.
import type { GroceryProduct } from "@shared/schema";
import { SYSTEM_PROMPT } from "./prompt";
import { upstreamCode } from "./google-speech";
import { matchOils } from "./cooking-oil";
import { clampQuantity } from "./limits";
import { costlyGuess, productSize, sizeUnclear } from "./size";
import {
  allowlistCustomerWords, renderReply,
  namesProduct, sameWords,
  type Outcome, type OutcomeItem, type OutcomeKind, type ReplyLanguage,
} from "./templates";

export type Part = Record<string, any>;
export type Content = { role: "user" | "model"; parts: Part[] };

export type ShopkeeperItem = { product: GroceryProduct; quantity: number; alternativeFor: string | null; sizeCheck: boolean };
/** Options for one requested item; title is the customer's own word for it, when known. */
export type OptionGroup = { title: string | null; products: GroceryProduct[] };
export type ShopkeeperResult = {
  /** Display text, from templates and final records only. */
  reply: string;
  /** The same reply for text-to-speech (prices and quantities written out). */
  speech: string;
  language: ReplyLanguage;
  kind: OutcomeKind;
  items: ShopkeeperItem[];
  /** Everything to choose from, one group per requested item, best match first. */
  groups: OptionGroup[];
  notFound: string[];
};

export const MAX_ROUNDS = 6;
const SEARCH_RESULTS = 12;
const MAX_GROUP = 30; // options shown for one item
const MAX_OPTIONS = 150; // options shown in one reply

export const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_CLOUD_API_KEY || "";
export const geminiModel = () => process.env.GMART_AI_MODEL || "gemini-3.5-flash-lite";

/**
 * Which Google service answers. Default: Agent Platform (formerly Vertex AI), billed to the
 * Cloud Billing account, with an API key restricted to the Agent Platform API.
 * GMART_AI_BACKEND=gemini-api uses the AI Studio Gemini API instead, which needs its own
 * prepaid balance (it answers 402 when that is empty). The two need different keys.
 */
export function geminiUrl(): string {
  const model = encodeURIComponent(geminiModel());
  return process.env.GMART_AI_BACKEND === "gemini-api"
    ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
    : `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent`;
}

export const functionDeclarations = [
  {
    name: "search_products",
    description:
      "Search the G-Mart in-stock catalog. Call once per item the customer wants. " +
      "Query may be English, Marathi, Hindi or Hinglish (e.g. 'sakhar 1kg', 'Maggi', 'tel'). " +
      "Returns up to 12 products with id, name, brand, size (null if not known) and price in rupees.",
    parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] },
  },
  {
    name: "propose_cart",
    description:
      "Final step. Report the outcome. The app writes the reply to the customer from this, " +
      "with names and prices taken from our records.",
    parameters: {
      type: "OBJECT",
      properties: {
        kind: {
          type: "STRING", format: "enum", enum: ["items", "clarify", "off_topic"],
          description: "items: products found; clarify: ask which type; off_topic: not a grocery request",
        },
        items: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              product_id: { type: "STRING" },
              quantity: { type: "INTEGER" },
              asked_for: { type: "STRING", description: "The customer's own words for this item, without the amount" },
              requested_size: {
                type: "STRING",
                description: "Size of one pack the customer asked for, like '1 kg', '500 g' or '1 litre'. Empty if they gave no size.",
              },
              alternative_for: {
                type: "STRING",
                description: "Only if this product replaces something the customer asked for that is not available: the customer's own words for it. Otherwise leave empty.",
              },
            },
            required: ["product_id", "quantity", "asked_for", "requested_size"],
          },
        },
        requested: {
          type: "ARRAY", items: { type: "STRING" },
          description: "Every item the customer asked for in this message, in their own words, without amounts",
        },
        not_found: {
          type: "ARRAY", items: { type: "STRING" },
          description: "Items not available, in the customer's own words",
        },
        clarify_item: { type: "STRING", description: "For kind clarify: the item, in the customer's own words" },
        language: { type: "STRING", format: "enum", enum: ["mr", "hi", "en"] },
      },
      required: ["kind", "requested", "items", "not_found", "language"],
    },
  },
];

/** An upstream failure: HTTP status and Google's error code word only, never the body. */
export class GeminiError extends Error {
  constructor(public status: number, public code = "") {
    super(`Gemini ${status}${code ? " " + code : ""}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One generateContent call. Retries once after 2 seconds on HTTP 429. */
export async function callGemini(contents: Content[]): Promise<any> {
  const url = geminiUrl();
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents,
    tools: [{ functionDeclarations }],
    toolConfig: { functionCallingConfig: { mode: "AUTO" } },
    generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
  });
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
      body,
    });
    if (r.status === 429 && attempt === 0) {
      await sleep(2000);
      continue;
    }
    if (!r.ok) throw new GeminiError(r.status, await upstreamCode(r));
    return r.json();
  }
}

export type ShopkeeperDeps = {
  callModel: (contents: Content[]) => Promise<any>;
  /** Catalog search (in-stock products of the provider), e.g. searchGroceryProducts. */
  search: (providerId: string, query: string) => Promise<GroceryProduct[]>;
  /** Fresh in-stock rows of this provider for these ids, at customer price. */
  loadProducts: (providerId: string, ids: string[]) => Promise<Map<string, GroceryProduct>>;
};

const asLanguage = (v: unknown): ReplyLanguage => (v === "hi" || v === "en" ? v : "mr");
const asKind = (v: unknown): OutcomeKind => (v === "clarify" || v === "off_topic" ? v : "items");

/** The customer's own words in this conversation, for allowlisting item names. */
export function customerTexts(history: Content[]): string[] {
  return history
    .filter((c) => c.role === "user")
    .flatMap((c) => c.parts.filter((p) => typeof p.text === "string").map((p) => p.text as string));
}

function fixedReply(kind: "blocked" | "retry", language: ReplyLanguage): ShopkeeperResult {
  const o: Outcome = { kind, language, items: [], notFoundNames: [], notFoundOther: 0, clarifyItem: "" };
  return { reply: renderReply(o, "text"), speech: renderReply(o, "speech"), language, kind, items: [], groups: [], notFound: [] };
}

export async function runShopkeeper(providerId: string, history: Content[], deps: ShopkeeperDeps): Promise<ShopkeeperResult> {
  const contents = [...history];
  const words = customerTexts(history);
  const seen = new Map<string, GroceryProduct>(); // products our search returned in this request
  let proposal: any = null; // the last outcome the model proposed
  let reviewed = false; // each proposal may be sent back for corrections once
  let promptTokens = 0;
  let outputTokens = 0;
  const logUsage = (rounds: number) =>
    console.log(`[gmart-ai] chat rounds=${rounds} promptTokens=${promptTokens} outputTokens=${outputTokens}`);

  const searches: GroceryProduct[][] = []; // full result lists, for the options
  const find = async (q: string) => {
    const query = q.trim().slice(0, 200);
    if (!query) return [];
    const all = (await deps.search(providerId, query)).filter((p) => p.inStock === true && p.providerId === providerId);
    if (all.length) searches.push(all.slice(0, MAX_GROUP));
    return all.slice(0, SEARCH_RESULTS);
  };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const j: any = await deps.callModel(contents);
    promptTokens += j?.usageMetadata?.promptTokenCount || 0;
    outputTokens += j?.usageMetadata?.candidatesTokenCount || 0;

    const cand = j?.candidates?.[0];
    if (!cand?.content?.parts?.length || cand.finishReason === "SAFETY" || j.promptFeedback?.blockReason) {
      logUsage(round + 1);
      return fixedReply("blocked", "mr");
    }
    // The model turn goes back unchanged: newer models need their thought signatures.
    contents.push(cand.content);

    const calls: any[] = cand.content.parts.filter((p: Part) => p.functionCall).map((p: Part) => p.functionCall);
    const final = calls.find((c) => c.name === "propose_cart");
    const early = Boolean(final) && calls.some((c) => c.name === "search_products");
    let corrections: Part | null = null;
    if (final) {
      proposal = final.args || {};
      if (!reviewed && round < MAX_ROUNDS - 1) {
        reviewed = true;
        corrections = early
          ? { error: "Read the search results first, then call propose_cart again." }
          : await reviewProposal(proposal, seen, (q) => find(q));
      }
    }
    if (final && !corrections) {
      logUsage(round + 1);
      return buildResult(proposal, seen, words, (ids) => deps.loadProducts(providerId, ids), searches);
    }
    if (!calls.length) {
      // Plain prose instead of a function call: never shown. Ask the customer to say more.
      logUsage(round + 1);
      return buildResult({ kind: "clarify", items: [], not_found: [] }, seen, words, async () => new Map());
    }

    // Answer every function call of this turn, in order, in one user turn.
    const responses: Part[] = [];
    for (const c of calls) {
      const id = c.id ? { id: c.id } : {}; // newer models match answers to calls by id
      if (c.name === "propose_cart") {
        responses.push({ functionResponse: { ...id, name: c.name, response: corrections || { error: "Call propose_cart once." } } });
        continue;
      }
      if (c.name !== "search_products") {
        responses.push({ functionResponse: { ...id, name: c.name, response: { error: "Unknown function" } } });
        continue;
      }
      const found = await find(String(c.args?.query || ""));
      found.forEach((p) => seen.set(p.id, p));
      responses.push({
        functionResponse: {
          ...id,
          name: c.name,
          response: {
            // Prices help the model choose (e.g. "the cheaper one"); its words are never shown.
            products: found.map(forModel),
          },
        },
      });
    }
    contents.push({ role: "user", parts: responses });
  }
  logUsage(MAX_ROUNDS);
  if (proposal) return buildResult(proposal, seen, words, (ids) => deps.loadProducts(providerId, ids), searches);
  return fixedReply("retry", "mr");
}

/** What the model sees of a product. "Piece" and the like are not sizes, so they become null. */
const forModel = (p: GroceryProduct) => ({
  id: p.id, name: p.name, brand: p.brand, price_rs: Number(p.price),
  size: productSize(p) === null ? null : `${productSize(p)} g or ml`,
});

const strings = (v: unknown): string[] =>
  (Array.isArray(v) ? v.slice(0, 40) : []).filter((x): x is string => typeof x === "string" && x.trim() !== "");

/**
 * Checks a proposal for slips that can be put right with one more round: an item left out, an
 * invented id, something "not found" that our search does find, or a size that does not match.
 * Returns the corrections for the model, or null when there is nothing to fix.
 */
async function reviewProposal(
  args: any,
  seen: Map<string, GroceryProduct>,
  find: (query: string) => Promise<GroceryProduct[]>,
): Promise<Part | null> {
  if (args.kind === "off_topic") return null;
  const problems: string[] = [];
  const more: GroceryProduct[] = [];
  const items: any[] = Array.isArray(args.items) ? args.items.slice(0, 40) : [];
  const missing = strings(args.not_found);

  const covered = [...missing, ...strings(items.map((i) => i?.asked_for)), ...strings(items.map((i) => i?.alternative_for)), ...strings([args.clarify_item])];
  for (const r of strings(args.requested)) {
    if (!covered.some((c) => sameWords(c, r) || namesProduct(r, c) || namesProduct(c, r))) problems.push(`"${r}" was requested but is not in items or not_found.`);
  }
  for (const i of items) {
    const p = seen.get(String(i?.product_id ?? ""));
    if (!p) problems.push(`product_id "${String(i?.product_id ?? "").slice(0, 60)}" did not come from search_products.`);
    else if (sizeUnclear(i.requested_size, p, clampQuantity(i.quantity))) {
      problems.push(`"${p.name}" is not known to be ${String(i.requested_size).slice(0, 30)}. Search again with that size and choose a matching pack if there is one; otherwise keep this product.`);
    } else if (costlyGuess(i.requested_size, p)) {
      problems.push(`"${p.name}" costs ${p.price} rupees and the customer gave no size. Choose a common household pack (about 1 litre or 1 kg) if there is one, unless they named this product; otherwise keep it.`);
    }
  }
  const hits = await Promise.all(missing.slice(0, 5).map((n) => find(n)));
  missing.slice(0, 5).forEach((n, k) => {
    if (/[\u0900-\u097f]/.test(n) && !hits[k].length) problems.push(`"${n}": search again in English or romanized letters.`);
    const unseen = hits[k].filter((p) => !seen.has(p.id));
    if (unseen.length) {
      problems.push(`"${n}" is in not_found, but these search results may fit it.`);
      more.push(...unseen);
    }
  });
  if (!problems.length) return null;
  more.forEach((p) => seen.set(p.id, p));
  return { error: "Check these points, then call propose_cart again with the full list.", problems, products: more.map(forModel) };
}

type IdGroup = { title: string | null; ids: string[] };

/**
 * What to show for each requested item: the chosen product, then the rest of the searches that
 * found it. Products chosen for the same words share a group. When the reply asks which type
 * the customer wants, the searches no chosen product came from are shown too.
 */
export function optionGroups(
  chosen: { id: string; askedFor: string; title: string | null }[],
  searches: GroceryProduct[][],
  kind: OutcomeKind,
  clarifyTitle: string | null,
): IdGroup[] {
  if (kind === "off_topic") return [];
  const groups: (IdGroup & { key: string; own: string[] })[] = [];
  for (const c of chosen) {
    const key = c.askedFor.trim().toLowerCase() || c.id;
    const same = groups.find((g) => g.key === key);
    if (same) same.own.push(c.id);
    else groups.push({ key, title: c.title, own: [c.id], ids: [] });
  }
  const used = new Set(chosen.map((c) => c.id));
  let room = Math.max(0, MAX_OPTIONS - used.size);
  const fill = (ids: string[], lists: GroceryProduct[][]) => {
    for (const p of lists.flat()) {
      if (ids.length >= MAX_GROUP || room <= 0) break;
      if (used.has(p.id)) continue;
      used.add(p.id);
      ids.push(p.id);
      room -= 1;
    }
    return ids;
  };
  // A search belongs to the item whose chosen product ranks highest in it.
  const ownerOf = (list: GroceryProduct[]) => {
    const top = list.find((p) => chosen.some((c) => c.id === p.id));
    return top && groups.find((g) => g.own.includes(top.id));
  };
  const out: IdGroup[] = groups.map((g) => ({
    title: g.title,
    ids: fill([...g.own], searches.filter((list) => ownerOf(list) === g)),
  }));
  if (kind === "clarify") {
    const rest = searches.filter((list) => !list.some((p) => chosen.some((c) => c.id === p.id)));
    const ids = fill([], rest);
    if (ids.length) out.push({ title: clarifyTitle, ids });
  }
  return out;
}

/**
 * Turns the model's structured outcome into the answer, using fresh database rows only.
 * Invented ids are dropped. Searched products that are no longer G-Mart's or in stock are
 * dropped and counted as not found. Names are allowlisted. The reply is a template.
 */
export async function buildResult(
  args: any,
  seen: Map<string, GroceryProduct>,
  words: string[],
  loadProducts: (ids: string[]) => Promise<Map<string, GroceryProduct>>,
  searches: GroceryProduct[][] = [],
): Promise<ShopkeeperResult> {
  const language = asLanguage(args.language);
  const kind = asKind(args.kind);

  const wanted = new Map<string, { quantity: number; alternativeFor: string | null; size: unknown; askedFor: string }>();
  for (const i of Array.isArray(args.items) ? args.items : []) {
    const id = String(i?.product_id ?? "");
    if (!seen.has(id)) continue; // invented id
    const prev = wanted.get(id);
    let rawAlt = typeof i.alternative_for === "string" ? i.alternative_for.trim() : "";
    // Sunflower oil is not an "alternative" for "tel": it is what they asked for.
    const found = seen.get(id)!;
    if (rawAlt && (namesProduct(rawAlt, found.name) || matchOils([found], rawAlt).length)) rawAlt = "";
    const alternativeFor = rawAlt ? allowlistCustomerWords(rawAlt, words) ?? "" : prev?.alternativeFor ?? null;
    wanted.set(id, { quantity: clampQuantity((prev?.quantity || 0) + clampQuantity(i.quantity)), alternativeFor, size: i.requested_size || prev?.size, askedFor: String(i.asked_for ?? "") });
  }

  const clarifyWords = kind === "clarify" ? allowlistCustomerWords(args.clarify_item, words) : null;
  const chosen = Array.from(wanted.entries()).map(([id, w]) => ({ id, askedFor: w.askedFor, title: allowlistCustomerWords(w.askedFor, words) }));
  const idGroups = optionGroups(chosen, searches, kind, clarifyWords);
  // Every option gets the same fresh stock and price check.
  const ids = Array.from(new Set([...chosen.map((c) => c.id), ...idGroups.flatMap((g) => g.ids)]));
  const fresh = ids.length ? await loadProducts(ids) : new Map<string, GroceryProduct>();
  const groups: OptionGroup[] = idGroups
    .map((g) => ({ title: g.title, products: g.ids.map((id) => fresh.get(id)).filter((p): p is GroceryProduct => Boolean(p)) }))
    .filter((g) => g.products.length > 0);
  const optionCount = groups.reduce((n, g) => n + g.products.length, 0);
  const items: ShopkeeperItem[] = [];
  let gone = 0;
  wanted.forEach((w, id) => {
    const product = fresh.get(id);
    if (product) items.push({ product, quantity: w.quantity, alternativeFor: w.alternativeFor, sizeCheck: sizeUnclear(w.size, product, w.quantity) });
    else gone += 1; // sold out or moved since the search
  });

  // An item we are offering is not "not found" as well.
  const offered = (name: string) =>
    items.some((i) => {
      const w = wanted.get(i.product.id)!;
      if (w.alternativeFor !== null) return sameWords(w.alternativeFor, name);
      return sameWords(w.askedFor, name) || namesProduct(name, i.product.name);
    });

  const notFoundNames: string[] = [];
  let notFoundOther = gone;
  for (const n of Array.isArray(args.not_found) ? args.not_found.slice(0, 20) : []) {
    if (typeof n === "string" && offered(n)) continue;
    const ok = allowlistCustomerWords(n, words);
    if (ok && !notFoundNames.includes(ok)) notFoundNames.push(ok);
    else if (!ok && typeof n === "string" && n.trim()) notFoundOther += 1;
  }
  let clarifyItem = clarifyWords ?? "";
  // Already offered, with other types to pick from below: no need to ask which type.
  if (clarifyItem && optionCount > items.length && offered(clarifyItem)) clarifyItem = "";

  const outcomeItems: OutcomeItem[] = items.map((i) => ({
    name: i.product.name,
    price: Number(i.product.price),
    alternativeFor: i.alternativeFor,
    sizeCheck: i.sizeCheck,
  }));
  const outcome: Outcome = { kind, language, items: outcomeItems, notFoundNames, notFoundOther, clarifyItem, moreOptions: optionCount > items.length };
  return {
    reply: renderReply(outcome, "text"),
    speech: renderReply(outcome, "speech"),
    language,
    kind,
    items,
    groups,
    notFound: notFoundNames,
  };
}
