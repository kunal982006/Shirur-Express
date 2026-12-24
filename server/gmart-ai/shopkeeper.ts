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
import { clampQuantity } from "./limits";
import {
  allowlistCustomerWords, renderReply,
  type Outcome, type OutcomeItem, type OutcomeKind, type ReplyLanguage,
} from "./templates";

export type Part = Record<string, any>;
export type Content = { role: "user" | "model"; parts: Part[] };

export type ShopkeeperItem = { product: GroceryProduct; quantity: number; alternativeFor: string | null };
export type ShopkeeperResult = {
  /** Display text, from templates and final records only. */
  reply: string;
  /** The same reply for text-to-speech (prices and quantities written out). */
  speech: string;
  language: ReplyLanguage;
  kind: OutcomeKind;
  items: ShopkeeperItem[];
  notFound: string[];
};

export const MAX_ROUNDS = 6;
const SEARCH_RESULTS = 6;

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
      "Returns up to 6 products with id, name, brand, weight and price in rupees.",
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
              alternative_for: {
                type: "STRING",
                description: "Only if this product replaces something the customer asked for that is not available: the customer's own words for it. Otherwise leave empty.",
              },
            },
            required: ["product_id", "quantity"],
          },
        },
        not_found: {
          type: "ARRAY", items: { type: "STRING" },
          description: "Items not available, in the customer's own words",
        },
        clarify_item: { type: "STRING", description: "For kind clarify: the item, in the customer's own words" },
        language: { type: "STRING", format: "enum", enum: ["mr", "hi", "en"] },
      },
      required: ["kind", "items", "not_found", "language"],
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
  return { reply: renderReply(o, "text"), speech: renderReply(o, "speech"), language, kind, items: [], notFound: [] };
}

export async function runShopkeeper(providerId: string, history: Content[], deps: ShopkeeperDeps): Promise<ShopkeeperResult> {
  const contents = [...history];
  const words = customerTexts(history);
  const seen = new Map<string, GroceryProduct>(); // products our search returned in this request
  let promptTokens = 0;
  let outputTokens = 0;
  const logUsage = (rounds: number) =>
    console.log(`[gmart-ai] chat rounds=${rounds} promptTokens=${promptTokens} outputTokens=${outputTokens}`);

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
    if (final) {
      logUsage(round + 1);
      return buildResult(final.args || {}, seen, words, (ids) => deps.loadProducts(providerId, ids));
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
      if (c.name !== "search_products") {
        responses.push({ functionResponse: { ...id, name: c.name, response: { error: "Unknown function" } } });
        continue;
      }
      const query = String(c.args?.query || "").slice(0, 200);
      const found = query
        ? (await deps.search(providerId, query)).filter((p) => p.inStock === true && p.providerId === providerId).slice(0, SEARCH_RESULTS)
        : [];
      found.forEach((p) => seen.set(p.id, p));
      responses.push({
        functionResponse: {
          ...id,
          name: c.name,
          response: {
            // Prices help the model choose (e.g. "the cheaper one"); its words are never shown.
            products: found.map((p) => ({ id: p.id, name: p.name, brand: p.brand, weight: p.weight, price_rs: Number(p.price) })),
          },
        },
      });
    }
    contents.push({ role: "user", parts: responses });
  }
  logUsage(MAX_ROUNDS);
  return fixedReply("retry", "mr");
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
): Promise<ShopkeeperResult> {
  const language = asLanguage(args.language);
  const kind = asKind(args.kind);

  const wanted = new Map<string, { quantity: number; alternativeFor: string | null }>();
  for (const i of Array.isArray(args.items) ? args.items : []) {
    const id = String(i?.product_id ?? "");
    if (!seen.has(id)) continue; // invented id
    const prev = wanted.get(id);
    const rawAlt = typeof i.alternative_for === "string" ? i.alternative_for.trim() : "";
    const alternativeFor = rawAlt ? allowlistCustomerWords(rawAlt, words) ?? "" : prev?.alternativeFor ?? null;
    wanted.set(id, { quantity: clampQuantity((prev?.quantity || 0) + clampQuantity(i.quantity)), alternativeFor });
  }

  const fresh = wanted.size ? await loadProducts(Array.from(wanted.keys())) : new Map<string, GroceryProduct>();
  const items: ShopkeeperItem[] = [];
  let gone = 0;
  wanted.forEach((w, id) => {
    const product = fresh.get(id);
    if (product) items.push({ product, quantity: w.quantity, alternativeFor: w.alternativeFor });
    else gone += 1; // sold out or moved since the search
  });

  const notFoundNames: string[] = [];
  let notFoundOther = gone;
  for (const n of Array.isArray(args.not_found) ? args.not_found.slice(0, 20) : []) {
    const ok = allowlistCustomerWords(n, words);
    if (ok && !notFoundNames.includes(ok)) notFoundNames.push(ok);
    else if (!ok && typeof n === "string" && n.trim()) notFoundOther += 1;
  }
  const clarifyItem = kind === "clarify" ? allowlistCustomerWords(args.clarify_item, words) ?? "" : "";

  const outcomeItems: OutcomeItem[] = items.map((i) => ({
    name: i.product.name,
    price: Number(i.product.price),
    quantity: i.quantity,
    alternativeFor: i.alternativeFor,
  }));
  const outcome: Outcome = { kind, language, items: outcomeItems, notFoundNames, notFoundOther, clarifyItem };
  return {
    reply: renderReply(outcome, "text"),
    speech: renderReply(outcome, "speech"),
    language,
    kind,
    items,
    notFound: notFoundNames,
  };
}
