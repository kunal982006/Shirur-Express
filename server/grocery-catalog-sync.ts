// Grocery catalogue sync (admin): brings the G-Mart products in the database in line with
// server/data/grocery-catalog.json, which is built from the store's stock sheet and carries
// a cleaned, white-background photo for each product (served from /grocery/ on this site).
//
// Safe to run again: products keep their ids (carts and past orders still point at them).
// Existing products are matched by id, else by name; new ones are added. Store products that
// are not in the sheet any more are deleted, or, if a past order or offer still points at
// them, hidden as out of stock (customers only see in-stock products).

import fs from "fs";
import path from "path";
import type { Express, RequestHandler } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "./db";
import { groceryOrders, groceryProducts, providerOffers, serviceCategories, serviceProviders } from "@shared/schema";
import { correctCategory, formatProductName } from "./import-gmart-products";

interface CatalogItem {
  name: string;
  price: number;
  mrp: number;
  stock: number;
  uom?: string | null;
  brand?: string | null;
  image?: string | null;      // path under /grocery/ on this site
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
        const imageUrl = item.image ? `${SITE}/grocery/${item.image}` : match?.imageUrl ?? null;
        if (item.image) withPhoto++;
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

      // Products not in the new sheet: deleted, unless an old order or an offer still points
      // at them (order history looks their names up), then hidden as out of stock.
      const gone = existing.filter((p) => !touched.has(p.id));
      const referenced = new Set<string>();
      for (const o of await db.select({ items: groceryOrders.items }).from(groceryOrders)) {
        for (const it of o.items || []) if (it?.productId) referenced.add(it.productId);
      }
      for (const o of await db.select({ ids: providerOffers.productIds }).from(providerOffers)) {
        for (const id of o.ids || []) referenced.add(id);
      }
      const toDelete = gone.filter((p) => !referenced.has(p.id)).map((p) => p.id);
      const toHide = gone.filter((p) => referenced.has(p.id) && p.inStock).map((p) => p.id);
      if (!dryRun) {
        for (let i = 0; i < toDelete.length; i += 200) {
          await db.delete(groceryProducts).where(and(eq(groceryProducts.providerId, providerId), inArray(groceryProducts.id, toDelete.slice(i, i + 200))));
        }
        for (let i = 0; i < toHide.length; i += 200) {
          await db.update(groceryProducts).set({ inStock: false, stockQuantity: 0, updatedAt: now })
            .where(and(eq(groceryProducts.providerId, providerId), inArray(groceryProducts.id, toHide.slice(i, i + 200))));
        }
      }

      res.json({ dryRun, inSheet: catalog.length, updated, added, removed: toDelete.length, markedOutOfStock: toHide.length, withNewPhoto: withPhoto });
    } catch (error: any) {
      console.error("Grocery catalog sync error:", error);
      res.status(500).json({ message: error.message || "Sync failed" });
    }
  });
}
