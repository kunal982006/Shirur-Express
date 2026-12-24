// Pure state helpers for the shopkeeper sheet (tested in server/gmart-ai/tests/client.test.ts).
import type { GroceryProduct } from "@shared/schema";
import { SHOPKEEPER_LIMITS } from "@shared/gmart-ai";
import type { ChatTurn, ShopkeeperItem, ValidatedCart } from "./api";

/** needsCheck: size not confirmed, left out of the cart until the customer selects it. */
export type Pick = { product: GroceryProduct; quantity: number; alternativeFor: string | null; needsCheck?: boolean };
export type Picks = Record<string, Pick>;

/** New proposals join the basket; a product proposed again takes the new quantity. */
export function mergePicks(picks: Picks, items: ShopkeeperItem[]): Picks {
  const next = { ...picks };
  for (const i of items) next[i.product.id] = { product: i.product, quantity: i.quantity, alternativeFor: i.alternativeFor, needsCheck: i.sizeCheck === true };
  return next;
}

export function changeQuantity(picks: Picks, id: string, delta: number): Picks {
  const p = picks[id];
  if (!p) return picks;
  const quantity = Math.min(SHOPKEEPER_LIMITS.maxQuantity, Math.max(1, p.quantity + delta));
  return { ...picks, [id]: { ...p, quantity } };
}

export function removePick(picks: Picks, id: string): Picks {
  const { [id]: _gone, ...rest } = picks;
  return rest;
}

/** The customer accepts a product whose size we were not sure of. */
export function confirmPick(picks: Picks, id: string): Picks {
  return picks[id] ? { ...picks, [id]: { ...picks[id], needsCheck: false } } : picks;
}

/** Picks that "Add all to cart" adds. */
export const readyPicks = (picks: Picks): Pick[] => Object.values(picks).filter((p) => !p.needsCheck);

/** Picks still waiting for the customer's size check. */
export const undecidedPicks = (picks: Picks): Picks =>
  Object.fromEntries(Object.entries(picks).filter(([, p]) => p.needsCheck));

/** Shown total of the basket. Server prices only; the cart re-checks them anyway. */
export function picksTotal(picks: Picks): number {
  return readyPicks(picks).reduce((sum, p) => sum + (Number(p.product.price) || 0) * p.quantity, 0);
}

/** The last 10 text turns, each cut to 1,000 characters (the server checks the same). */
export function historyForServer(turns: ChatTurn[]): ChatTurn[] {
  return turns
    .filter((t) => t.text.trim())
    .map((t) => ({ role: t.role, text: t.text.trim().slice(0, SHOPKEEPER_LIMITS.maxTextChars) }))
    .slice(-SHOPKEEPER_LIMITS.maxTurns);
}

export type CartLine = { id: string; name: string; price: number; imageUrl?: string; providerId: string; quantity: number };

/**
 * Cart lines from a server validation only: every product, price and provider comes from
 * /validate-cart (fresh database rows), never from earlier chat answers.
 */
export function cartLinesFrom(validated: ValidatedCart): CartLine[] {
  return validated.items
    .filter((i) => i.product.providerId === validated.providerId)
    .map((i) => ({
      id: i.product.id,
      name: i.product.name,
      price: Number(i.product.price),
      imageUrl: i.product.imageUrl || undefined,
      providerId: validated.providerId,
      quantity: Math.min(SHOPKEEPER_LIMITS.maxQuantity, Math.max(1, Math.floor(i.quantity))),
    }))
    .filter((l) => Number.isFinite(l.price) && l.price > 0);
}

/** True when the cart holds items of another shop (adding G-Mart items would clear them). */
export function cartHasOtherShop(cart: { providerId?: string }[], providerId: string): boolean {
  return cart.some((i) => i.providerId && i.providerId !== providerId);
}

/** Products whose price changed between the chat answer and the validation. */
export function changedPrices(picks: Picks, lines: CartLine[]): string[] {
  return lines.filter((l) => picks[l.id] && Number(picks[l.id].product.price) !== l.price).map((l) => l.id);
}
