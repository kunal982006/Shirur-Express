// G-Mart pricing. Shirur Express buys from G-Mart at the store's selling price and sells
// to customers at MRP, so customers always pay MRP (or the store price when a product
// has no MRP, or an MRP below the store price).

/** Delivery fee on G-Mart grocery orders. */
export const GMART_DELIVERY_FEE = 25;

export function gmartCustomerPrice(p: { price: string | number | null | undefined; mrp?: string | number | null }): number {
  const price = Number(p.price) || 0;
  const mrp = Number(p.mrp) || 0;
  return mrp > price ? mrp : price;
}

/** A product as customers see it: price is the MRP, with no "% off" (price = mrp). */
export function withCustomerPrice<T extends { price: string; mrp?: string | null }>(p: T): T {
  const c = String(gmartCustomerPrice(p));
  return { ...p, price: c, mrp: c };
}
