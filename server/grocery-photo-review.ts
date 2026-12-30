// Grocery photo review (admin): products that still show a name card get possible photos from
// the open product databases (Open Food Facts / Open Beauty Facts / Open Products Facts,
// CC BY-SA), found by scripts/grocery-photo-match.mjs and kept in
// server/data/grocery-photo-candidates.json. Nothing goes live until an admin accepts a photo:
// it is then cleaned (white square), stored on Cloudinary under grocery-photos/, and set on
// the product. Accepted and skipped products are remembered in app_settings, so they are not
// shown again. The catalog sync keeps these photos (see REVIEWED_PHOTO_MARK).

import fs from "fs";
import path from "path";
import sharp from "sharp";
import type { Express, RequestHandler } from "express";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { appSettings, groceryProducts, serviceCategories, serviceProviders } from "@shared/schema";
import { uploadToCloudinary } from "./cloudinary";

export const REVIEWED_PHOTO_MARK = "/grocery-photos/";

interface Candidate {
  source: string;
  code: string;
  title: string;
  brands: string;
  quantity: string;
  imageUrl: string;
  link: string;
  score: number;
  size: "same" | "different" | "unknown";
}
interface CandidateProduct {
  name: string;
  category: string | null;
  uom: string | null;
  liveId: string | null;
  candidates: Candidate[];
}
interface Decision {
  status: "accepted" | "skipped";
  imageUrl?: string;
  source?: string;
  link?: string;
  at: string;
}

const CANDIDATES_FILE = path.resolve(process.cwd(), "server/data/grocery-photo-candidates.json");
const DECISIONS_KEY = "grocery_photo_review";
const IMAGE_HOSTS = new Set(["images.openfoodfacts.org", "images.openbeautyfacts.org", "images.openproductsfacts.org"]);

const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function loadCandidates(): CandidateProduct[] {
  if (!fs.existsSync(CANDIDATES_FILE)) return [];
  return JSON.parse(fs.readFileSync(CANDIDATES_FILE, "utf8")).products || [];
}

async function loadDecisions(): Promise<Record<string, Decision>> {
  const row = await db.query.appSettings.findFirst({ where: eq(appSettings.key, DECISIONS_KEY) });
  try {
    return row ? JSON.parse(row.value) : {};
  } catch {
    return {};
  }
}

async function saveDecision(key: string, decision: Decision) {
  // Read-modify-write; fine for one admin at a time.
  const all = await loadDecisions();
  all[key] = decision;
  const value = JSON.stringify(all);
  const row = await db.query.appSettings.findFirst({ where: eq(appSettings.key, DECISIONS_KEY) });
  if (row) await db.update(appSettings).set({ value, updatedAt: new Date() }).where(eq(appSettings.key, DECISIONS_KEY));
  else await db.insert(appSettings).values({ key: DECISIONS_KEY, value });
}

async function groceryProductsByKey() {
  const category = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.slug, "grocery") });
  const provider = category && (await db.query.serviceProviders.findFirst({ where: eq(serviceProviders.categoryId, category.id) }));
  if (!provider) return { byId: new Map(), byName: new Map() };
  const rows = await db
    .select({ id: groceryProducts.id, name: groceryProducts.name, imageUrl: groceryProducts.imageUrl, price: groceryProducts.price })
    .from(groceryProducts)
    .where(eq(groceryProducts.providerId, provider.id));
  type Row = (typeof rows)[number];
  const byId = new Map<string, Row>(rows.map((r) => [r.id, r]));
  const byName = new Map<string, Row>();
  for (const r of rows) if (!byName.has(nameKey(r.name))) byName.set(nameKey(r.name), r);
  return { byId, byName };
}

// White square, product centred, like the other grocery photos.
async function cleanPhoto(url: string): Promise<Buffer> {
  const r = await fetch(url, { headers: { "User-Agent": "shirur-express-grocery-photos/1.0" } });
  if (!r.ok) throw new Error(`Could not download the photo (${r.status})`);
  const input = Buffer.from(await r.arrayBuffer());
  const trimmed = await sharp(input)
    .rotate()
    .flatten({ background: "#ffffff" })
    .trim({ background: "#ffffff", threshold: 25 })
    .toBuffer()
    .catch(() => sharp(input).rotate().flatten({ background: "#ffffff" }).toBuffer());
  return sharp(trimmed)
    .resize(540, 540, { fit: "contain", background: "#ffffff" })
    .extend({ top: 30, bottom: 30, left: 30, right: 30, background: "#ffffff" })
    .webp({ quality: 85 })
    .toBuffer();
}

export function registerGroceryPhotoReview(app: Express, isAdmin: RequestHandler) {
  app.get("/api/admin/grocery/photo-review", isAdmin, async (_req, res) => {
    try {
      const [all, decisions, live] = await Promise.all([loadCandidates(), loadDecisions(), groceryProductsByKey()]);
      const pending = [];
      let accepted = 0, skipped = 0;
      for (const c of all) {
        const key = nameKey(c.name);
        const d = decisions[key];
        if (d?.status === "accepted") { accepted++; continue; }
        if (d?.status === "skipped") { skipped++; continue; }
        const product = (c.liveId && live.byId.get(c.liveId)) || live.byName.get(key);
        if (!product) continue; // not in the app (any more)
        if (product.imageUrl?.includes(REVIEWED_PHOTO_MARK)) continue;
        pending.push({ key, productId: product.id, name: product.name, category: c.category, uom: c.uom, price: product.price, currentImage: product.imageUrl, candidates: c.candidates });
      }
      res.json({ total: all.length, pending, accepted, skipped });
    } catch (error: any) {
      console.error("Grocery photo review list error:", error);
      res.status(500).json({ message: error.message || "Could not load photo matches" });
    }
  });

  // Body: { key, productId, imageUrl } to accept one of the suggested photos, or
  // { key, productId, imageUrl: null } to skip the product.
  app.post("/api/admin/grocery/photo-review", isAdmin, async (req, res) => {
    try {
      const { key, productId, imageUrl } = req.body || {};
      if (typeof key !== "string" || typeof productId !== "string") return res.status(400).json({ message: "key and productId are required" });
      const entry = loadCandidates().find((c) => nameKey(c.name) === key);
      if (!entry) return res.status(404).json({ message: "Product not in the photo matches" });

      if (imageUrl == null) {
        await saveDecision(key, { status: "skipped", at: new Date().toISOString() });
        return res.json({ ok: true, skipped: true });
      }

      // Only a photo the matcher suggested for this product can be used.
      const cand = entry.candidates.find((c) => c.imageUrl === imageUrl);
      if (!cand || !IMAGE_HOSTS.has(new URL(cand.imageUrl).hostname)) return res.status(400).json({ message: "Not one of the suggested photos" });

      const product = await db.query.groceryProducts.findFirst({ where: eq(groceryProducts.id, productId) });
      if (!product) return res.status(404).json({ message: "Product not found" });

      const photo = await cleanPhoto(cand.imageUrl);
      const url = await uploadToCloudinary(photo, REVIEWED_PHOTO_MARK.replace(/\//g, ""));
      await db.update(groceryProducts).set({ imageUrl: url, updatedAt: new Date() }).where(eq(groceryProducts.id, productId));
      await saveDecision(key, { status: "accepted", imageUrl: url, source: cand.source, link: cand.link, at: new Date().toISOString() });
      res.json({ ok: true, imageUrl: url });
    } catch (error: any) {
      console.error("Grocery photo review save error:", error);
      res.status(500).json({ message: error.message || "Could not save the photo" });
    }
  });
}
