// Pure checks that decide which products and which provider the AI shopkeeper may use.
// The database reads live in data.ts; these functions only judge rows, so they can be tested
// without a database.
import type { GroceryProduct } from "@shared/schema";
import { withCustomerPrice } from "@shared/grocery-pricing";

import { SHOPKEEPER_LIMITS } from "@shared/gmart-ai";

export const MAX_VALIDATE_IDS = SHOPKEEPER_LIMITS.maxCartItems;

/** Keeps in-stock products of this provider, at customer price (withCustomerPrice). */
export function filterValidProducts(providerId: string, rows: GroceryProduct[]): Map<string, GroceryProduct> {
  const out = new Map<string, GroceryProduct>();
  for (const p of rows) {
    if (p.providerId !== providerId || p.inStock !== true) continue;
    out.set(p.id, withCustomerPrice(p));
  }
  return out;
}

export type ProviderRow = { id: string; businessName: string; isAvailable: boolean | null };

export type GmartPick =
  | { ok: true; provider: ProviderRow }
  | { ok: false; reason: "pinned_missing" | "none" | "ambiguous" };

const GMART_NAME = /\bg\s*[-.]?\s*mart\b/i;

/**
 * Decides which grocery-category provider is G-Mart, failing closed when unsure:
 * 1. GMART_PROVIDER_ID, when set, must be one of the grocery providers.
 * 2. Otherwise the only grocery provider is G-Mart (how the rest of the app finds it).
 * 3. With several grocery providers, exactly one must be named G-Mart.
 */
export function pickGmartProvider(groceryProviders: ProviderRow[], pinnedId?: string): GmartPick {
  if (pinnedId) {
    const p = groceryProviders.find((r) => r.id === pinnedId);
    return p ? { ok: true, provider: p } : { ok: false, reason: "pinned_missing" };
  }
  if (groceryProviders.length === 0) return { ok: false, reason: "none" };
  if (groceryProviders.length === 1) return { ok: true, provider: groceryProviders[0] };
  const named = groceryProviders.filter((r) => GMART_NAME.test(r.businessName || ""));
  return named.length === 1 ? { ok: true, provider: named[0] } : { ok: false, reason: "ambiguous" };
}

/** G-Mart may take AI requests only when grocery is on and the store is marked available now. */
export function gmartOpen(pick: GmartPick, groceryEnabled: boolean): pick is { ok: true; provider: ProviderRow } {
  return pick.ok && groceryEnabled && pick.provider.isAvailable === true;
}
