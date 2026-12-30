// Grocery catalogue sync (admin): brings the G-Mart products in the database in line with
// server/data/grocery-catalog.json, which is built from the store's stock sheet and carries
// a cleaned, white-background photo for each product (served from /grocery/ on this site).
//
// Safe to run again: products keep their ids (carts and past orders still point at them).
// Existing products are matched by id, else by name; new ones are added. Store products that
// are not in the sheet any more are deleted (past orders keep their names). Customers only
// see in-stock products.
//
// Only products whose price, stock or photo changed are written, and a real run works in
// the background (the admin page polls its status), so it never hits the proxy timeout.

import fs from "fs";
import path from "path";
import type { Express, RequestHandler } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "./db";
import { groceryOrders, groceryProducts, serviceCategories, serviceProviders } from "@shared/schema";
import { correctCategory, formatProductName } from "./import-gmart-products";
import { clearGrocerySearchCache } from "./grocery-search";
import { REVIEWED_PHOTO_MARK } from "./grocery-photo-review";

interface CatalogItem {
  name: string;
  price: number;
  mrp: number;
  stock: number;
  uom?: string | null;
  brand?: string | null;
  image?: string | null;      // path under /grocery/ on this site
  imageUrl?: string | null;   // or a full image URL (the product's own photo, squared on white)
  liveId?: string | null;     // id of the matching product already in the app
  category?: string | null;   // category already chosen in the app, kept as is
}

const CATALOG_FILE = path.resolve(process.cwd(), "server/data/grocery-catalog.json");
const SITE = "https://shirur-express.onrender.com";

const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function groceryProviderId(): Promise<string | null> {
  const category = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.slug, "grocery") });
  if (!category) return null;
  const provider = await db.query.serviceProviders.findFirst({ where: eq(serviceProviders.categoryId, category.id) });
  return provider?.id ?? null;
}

type SyncResult = { dryRun: boolean; inSheet: number; updated: number; added: number; removed: number; withNewPhoto: number };

/** Writes in small parallel groups: one round trip per row is too slow for thousands. */
async function inGroups<T>(rows: T[], size: number, fn: (row: T) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await Promise.all(rows.slice(i, i + size).map(fn));
}

async function runSync(dryRun: boolean): Promise<SyncResult> {
  const catalog: CatalogItem[] = JSON.parse(fs.readFileSync(CATALOG_FILE, "utf8"));
  const providerId = await groceryProviderId();
  if (!providerId) throw new Error("Grocery store (provider) not found.");

  const existing = await db.select().from(groceryProducts).where(eq(groceryProducts.providerId, providerId));
  const byId = new Map(existing.map((p) => [p.id, p]));
  const byName = new Map<string, (typeof existing)[number]>();
  for (const p of existing) if (!byName.has(nameKey(p.name))) byName.set(nameKey(p.name), p);

  const touched = new Set<string>();
  const now = new Date();
  const updates: Array<{ id: string; values: Record<string, unknown> }> = [];
  const inserts: Array<Record<string, unknown>> = [];
  let withNewPhoto = 0;

  for (const item of catalog) {
    if (!item.name || !(item.price > 0)) continue;
    const match = (item.liveId && byId.get(item.liveId)) || byName.get(nameKey(item.name));
    // A photo an admin accepted in the photo review is never replaced by a name card.
    const keepReviewed = !item.imageUrl && !!match?.imageUrl?.includes(REVIEWED_PHOTO_MARK) && (!item.image || item.image.startsWith("card-"));
    const imageUrl = keepReviewed ? match!.imageUrl : item.imageUrl || (item.image ? `${SITE}/grocery/${item.image}` : match?.imageUrl ?? null);
    const values = {
      price: String(item.price),
      mrp: String(Math.max(item.mrp || 0, item.price)),
      stockQuantity: Math.max(0, Math.round(item.stock || 0)),
      inStock: (item.stock || 0) > 0,
      imageUrl,
    };
    if (match) {
      touched.add(match.id);
      const changed =
        Number(match.price) !== Number(values.price) || Number(match.mrp) !== Number(values.mrp) ||
        match.stockQuantity !== values.stockQuantity || match.inStock !== values.inStock || match.imageUrl !== imageUrl;
      if (match.imageUrl !== imageUrl) withNewPhoto++;
      if (changed) updates.push({ id: match.id, values: { ...values, updatedAt: now } });
    } else {
      withNewPhoto++;
      inserts.push({
        providerId,
        name: formatProductName(item.name),
        category: item.category || correctCategory(item.name, "Manual Product"),
        brand: item.brand || null,
        weight: item.uom || null,
        ...values,
      });
    }
  }
  const gone = existing.filter((p) => !touched.has(p.id));

  if (!dryRun) {
    await inGroups(updates, 25, (u) => db.update(groceryProducts).set(u.values).where(eq(groceryProducts.id, u.id)));
    for (let i = 0; i < inserts.length; i += 200) await db.insert(groceryProducts).values(inserts.slice(i, i + 200) as any);

    // Products not in the new sheet are deleted. Past orders that list them get the
    // product's name written into the order first, so order history still shows it.
    if (gone.length) {
      const goneById = new Map(gone.map((p) => [p.id, p]));
      const orders = await db.select({ id: groceryOrders.id, items: groceryOrders.items }).from(groceryOrders);
      const renamed = orders.flatMap((o) => {
        const items = (o.items || []) as Array<{ productId: string; name?: string; [k: string]: unknown }>;
        if (!items.some((it) => goneById.has(it?.productId) && !it.name)) return [];
        return [{ id: o.id, items: items.map((it) => (goneById.has(it?.productId) && !it.name ? { ...it, name: goneById.get(it.productId)!.name } : it)) }];
      });
      await inGroups(renamed, 25, (o) => db.update(groceryOrders).set({ items: o.items as any }).where(eq(groceryOrders.id, o.id)));
      const ids = gone.map((p) => p.id);
      for (let i = 0; i < ids.length; i += 200) {
        await db.delete(groceryProducts).where(and(eq(groceryProducts.providerId, providerId), inArray(groceryProducts.id, ids.slice(i, i + 200))));
      }
    }
  }

  return { dryRun, inSheet: catalog.length, updated: updates.length, added: inserts.length, removed: gone.length, withNewPhoto };
}

// The one real run in progress, and how the last one ended.
let job: { running: boolean; startedAt: string; result?: SyncResult; error?: string } | null = null;

export function registerGroceryCatalogSync(app: Express, isAdmin: RequestHandler) {
  // ?dryRun=1 reports what would change without writing anything (quick, answered directly).
  // A real run starts in the background; poll GET /api/admin/grocery/sync-catalog for it.
  app.post("/api/admin/grocery/sync-catalog", isAdmin, async (req, res) => {
    if (req.query.dryRun === "1") {
      try {
        return res.json(await runSync(true));
      } catch (error: any) {
        console.error("Grocery catalog check error:", error);
        return res.status(500).json({ message: error.message || "Check failed" });
      }
    }
    if (job?.running) return res.status(202).json(job);
    job = { running: true, startedAt: new Date().toISOString() };
    const current = job;
    runSync(false)
      .then((result) => { current.result = result; clearGrocerySearchCache(); console.log("[Grocery sync] done", result); })
      .catch((error) => { current.error = error?.message || String(error); console.error("Grocery catalog sync error:", error); })
      .finally(() => { current.running = false; });
    res.status(202).json(job);
  });

  app.get("/api/admin/grocery/sync-catalog", isAdmin, (_req, res) => {
    res.json(job ?? { running: false });
  });
}
