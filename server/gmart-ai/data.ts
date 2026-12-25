// Database reads for the G-Mart AI shopkeeper. Every call reads current data (no caching), so
// stock, prices, provider identity and availability are checked at the moment of use.
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { groceryProducts, serviceCategories, serviceProviders, type GroceryProduct } from "@shared/schema";
import { browseGroceryTile, searchGroceryProducts } from "../grocery-search";
import { matchOils, sortOils } from "./cooking-oil";
import { filterValidProducts, pickGmartProvider, type GmartPick } from "./validate";

/** Enough for every option of a long list; validate-cart limits its own input further. */
const MAX_LOAD_IDS = 200;

/** Current in-stock rows of this provider for these ids, at customer price. */
export async function loadValidProducts(providerId: string, ids: string[]): Promise<Map<string, GroceryProduct>> {
  const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id))).slice(0, MAX_LOAD_IDS);
  if (!unique.length) return new Map();
  const rows = await db
    .select()
    .from(groceryProducts)
    .where(and(inArray(groceryProducts.id, unique), eq(groceryProducts.providerId, providerId), eq(groceryProducts.inStock, true)));
  return filterValidProducts(providerId, rows);
}

/** Which provider is G-Mart right now (fails closed when unsure), read fresh each time. */
export async function currentGmart(): Promise<GmartPick> {
  const category = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.slug, "grocery") });
  if (!category) return { ok: false, reason: "none" };
  const rows = await db
    .select({ id: serviceProviders.id, businessName: serviceProviders.businessName, isAvailable: serviceProviders.isAvailable })
    .from(serviceProviders)
    .where(eq(serviceProviders.categoryId, category.id));
  return pickGmartProvider(rows, process.env.GMART_PROVIDER_ID || undefined);
}

export async function searchCatalog(providerId: string, query: string): Promise<GroceryProduct[]> {
  if (/oil|tel|tail|तेल/i.test(query)) {
    const oils = matchOils(await browseGroceryTile(providerId, "oil-masala", "oil"), query);
    if (oils.length) return sortOils(oils, query);
  }
  return searchGroceryProducts(providerId, query);
}
