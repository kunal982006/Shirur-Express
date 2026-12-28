// Pure state helpers for the shopkeeper sheet (tested in server/gmart-ai/tests/client.test.ts).
import type { GroceryProduct } from "@shared/schema";
import { SHOPKEEPER_LIMITS } from "@shared/gmart-ai";
import type { ChatTurn, ValidatedCart } from "./api";

/** A product the customer tapped ADD on. Nothing else ever becomes a pick. */
export type Pick = { product: GroceryProduct; quantity: number };
export type Picks = Record<string, Pick>;

export function addPick(picks: Picks, product: GroceryProduct): Picks {
  return picks[product.id] ? picks : { ...picks, [product.id]: { product, quantity: 1 } };
}

/** Plus and minus; going below 1 takes the product out again. */
export function changeQuantity(picks: Picks, id: string, delta: number): Picks {
  const p = picks[id];
  if (!p) return picks;
  const quantity = Math.min(SHOPKEEPER_LIMITS.maxQuantity, p.quantity + delta);
  if (quantity < 1) {
    const { [id]: _gone, ...rest } = picks;
    return rest;
  }
  return { ...picks, [id]: { ...p, quantity } };
}

/** Shown total of the basket. Server prices only; the cart re-checks them anyway. */
export function picksTotal(picks: Picks): number {
  return Object.values(picks).reduce((sum, p) => sum + (Number(p.product.price) || 0) * p.quantity, 0);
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
