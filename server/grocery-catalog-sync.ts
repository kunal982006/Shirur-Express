// Grocery catalogue sync (admin): brings the G-Mart products in the database in line with
// server/data/grocery-catalog.json, which is built from the store's stock sheet and carries
// a cleaned, white-background photo for each product (served from /grocery/ on this site).
//
// Safe to run again: products keep their ids (carts and past orders still point at them).
// Existing products are matched by id, else by name; new ones are added. Store products that
// are not in the sheet any more are deleted (past orders keep their names). Customers only
// see in-stock products.

import fs from "fs";
import path from "path";
import type { Express, RequestHandler } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "./db";
import { groceryOrders, groceryProducts, serviceCategories, serviceProviders } from "@shared/schema";
import { correctCategory, formatProductName } from "./import-gmart-products";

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

export function registerGroceryCatalogSync(app: Express, isAdmin: RequestHandler) {
  // ?dryRun=1 reports what would change without writing anything.
  app.post("/api/admin/grocery/sync-catalog", isAdmin, async (req, res) => {
    const dryRun = req.query.dryRun === "1";
    try {
      const catalog: CatalogItem[] = JSON.parse(fs.readFileSync(CATALOG_FILE, "utf8"));
      const providerId = await groceryProviderId();
      if (!providerId) return res.status(400).json({ message: "Grocery store (provider) not found." });

      const existing = await db.select().from(groceryProducts).where(eq(groceryProducts.providerId, providerId));
      const byId = new Map(existing.map((p) => [p.id, p]));
      const byName = new Map<string, (typeof existing)[number]>();
      for (const p of existing) if (!byName.has(nameKey(p.name))) byName.set(nameKey(p.name), p);

      const touched = new Set<string>();
      let updated = 0, added = 0, withPhoto = 0;
      const now = new Date();

      for (const item of catalog) {
        if (!item.name || !(item.price > 0)) continue;
        const match = (item.liveId && byId.get(item.liveId)) || byName.get(nameKey(item.name));
        const imageUrl = item.imageUrl || (item.image ? `${SITE}/grocery/${item.image}` : match?.imageUrl ?? null);
        if (item.image || item.imageUrl) withPhoto++;
        const values = {
          price: String(item.price),
          mrp: String(Math.max(item.mrp || 0, item.price)),
          stockQuantity: Math.max(0, Math.round(item.stock || 0)),
          inStock: (item.stock || 0) > 0,
          imageUrl,
          updatedAt: now,
        };
        if (match) {
          touched.add(match.id);
          updated++;
          if (!dryRun) await db.update(groceryProducts).set(values).where(eq(groceryProducts.id, match.id));
        } else {
          added++;
          if (!dryRun) {
            const [row] = await db.insert(groceryProducts).values({
              providerId,
              name: formatProductName(item.name),
              category: item.category || correctCategory(item.name, "Manual Product"),
              brand: item.brand || null,
              weight: item.uom || null,
              ...values,
            }).returning({ id: groceryProducts.id });
            touched.add(row.id);
          }
        }
      }

      // Products not in the new sheet are deleted. Past orders that list them get the
      // product's name written into the order first, so order history still shows it.
      const gone = existing.filter((p) => !touched.has(p.id));
      const goneById = new Map(gone.map((p) => [p.id, p]));
      if (!dryRun && gone.length) {
        const orders = await db.select({ id: groceryOrders.id, items: groceryOrders.items }).from(groceryOrders);
        for (const o of orders) {
          const items = (o.items || []) as Array<{ productId: string; name?: string; [k: string]: unknown }>;
          if (!items.some((it) => goneById.has(it?.productId) && !it.name)) continue;
          const named = items.map((it) => (goneById.has(it?.productId) && !it.name ? { ...it, name: goneById.get(it.productId)!.name } : it));
          await db.update(groceryOrders).set({ items: named as any }).where(eq(groceryOrders.id, o.id));
        }
        const ids = gone.map((p) => p.id);
        for (let i = 0; i < ids.length; i += 200) {
          await db.delete(groceryProducts).where(and(eq(groceryProducts.providerId, providerId), inArray(groceryProducts.id, ids.slice(i, i + 200))));
        }
      }

      res.json({ dryRun, inSheet: catalog.length, updated, added, removed: gone.length, withNewPhoto: withPhoto });
    } catch (error: any) {
      console.error("Grocery catalog sync error:", error);
      res.status(500).json({ message: error.message || "Sync failed" });
    }
  });
}
