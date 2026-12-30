// Finds possible photos for grocery products that still show a name card, from the open
// product databases (Open Food Facts, Open Beauty Facts, Open Products Facts; photos are
// CC BY-SA). Nothing goes live from here: it writes server/data/grocery-photo-candidates.json,
// and an admin accepts or skips each match on the admin page (Grocery > Review photo matches).
//
//   node scripts/grocery-photo-match.mjs            # full run (slow: polite to the servers)
//   node scripts/grocery-photo-match.mjs --limit 30 # quick test on a few products
//
// Safe to stop and run again: search results are cached in scratch/photo-match-cache.json.

import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const CATALOG = path.join(ROOT, "server/data/grocery-catalog.json");
const OUT = path.join(ROOT, "server/data/grocery-photo-candidates.json");
const CACHE = path.join(ROOT, "scratch/photo-match-cache.json");
const UA = "shirur-express-grocery-photos/1.0";
const limitArg = process.argv.indexOf("--limit");
const LIMIT = limitArg > 0 ? Number(process.argv[limitArg + 1]) : Infinity;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, "utf8")) : {};
let cacheDirty = 0;
const saveCache = () => { fs.mkdirSync(path.dirname(CACHE), { recursive: true }); fs.writeFileSync(CACHE, JSON.stringify(cache)); cacheDirty = 0; };

async function getJson(url, waitMs) {
  if (cache[url]) return cache[url];
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(waitMs);
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA } });
      const text = await r.text();
      if (r.ok && text.startsWith("{")) {
        const j = JSON.parse(text);
        cache[url] = j;
        if (++cacheDirty >= 20) saveCache();
        return j;
      }
      if (r.status === 429 || r.status >= 500 || !text.startsWith("{")) { await sleep(30000); continue; }
      return null;
    } catch { await sleep(10000); }
  }
  return null;
}

// ---------- name handling ----------
const STOP = new Set(["the", "and", "with", "new", "pack", "of", "for", "free", "offer", "combo", "pouch", "jar", "bottle", "box", "pc", "pcs", "piece", "mrp", "rs", "ml", "gm", "g", "kg", "l", "ltr", "x"]);
const ALIAS = { brit: "britannia", ori: "original", inst: "instant", choco: "chocolate", bisc: "biscuit", biscuits: "biscuit", pwd: "powder", pdr: "powder", masale: "masala", shampoo: "shampoo", soap: "soap" };

function sizeOf(text) {
  const m = String(text || "").toLowerCase().replace(/,/g, ".").match(/(\d+(?:\.\d+)?)\s*(kg|kgs|gm|gms|grams?|g|ml|ltr|litre|liter|l)\b/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2];
  if (/^kg/.test(u)) return { v: n * 1000, u: "g" };
  if (/^(gm|g)/.test(u)) return { v: n, u: "g" };
  if (u === "ml") return { v: n, u: "ml" };
  return { v: n * 1000, u: "ml" };
}

function tokens(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/xx:|en:/g, " ")
    .replace(/\brs\.?\s*\d+\b/g, " ")
    .replace(/(\d+(?:\.\d+)?)\s*(kg|kgs|gm|gms|grams?|g|ml|ltr|litre|liter|l)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .map((t) => ALIAS[t] || t)
    .filter((t) => t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t));
}

// Same word, or the same word with a short ending (biscuit / biscuits, masala / masale).
const near = (a, b) => {
  if (a === b) return true;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return s.length >= 4 && l.length - s.length <= 2 && l.startsWith(s.slice(0, -1));
};

function score(product, cand) {
  const ours = [...new Set(tokens(product.name))];
  if (!ours.length) return 0;
  const theirs = [...new Set(tokens(`${cand.brands} ${cand.title}`))];
  const joined = theirs.join("");
  const has = (t) => theirs.some((x) => near(t, x)) || (t.length >= 6 && joined.includes(t));
  const hit = ours.filter(has);
  // The first word is usually the brand: a match without it is rarely the same product.
  if (!has(ours[0])) return 0;
  const covered = hit.length / ours.length;
  const extra = theirs.filter((x) => !ours.some((t) => near(t, x))).length;
  return covered - Math.min(0.25, extra * 0.06);
}

function sizeNote(product, cand) {
  const a = sizeOf(product.name) || sizeOf(product.uom);
  const b = sizeOf(cand.quantity) || sizeOf(cand.title);
  if (!a || !b) return "unknown";
  if (a.u !== b.u) return "different";
  return Math.abs(a.v - b.v) / Math.max(a.v, b.v) < 0.06 ? "same" : "different";
}

const SITE = { food: "openfoodfacts", beauty: "openbeautyfacts", products: "openproductsfacts" };
const LABEL = { food: "Open Food Facts", beauty: "Open Beauty Facts", products: "Open Products Facts" };

function toCand(src, p) {
  const brands = Array.isArray(p.brands) ? p.brands.join(" ") : p.brands || "";
  const img = p.image_front_url || p.image_url;
  if (!img || !p.code) return null;
  return {
    source: LABEL[src],
    code: String(p.code),
    title: p.product_name || p.product_name_en || "",
    brands: brands.replace(/xx:|en:/g, "").replace(/-/g, " "),
    quantity: p.quantity || "",
    imageUrl: img.replace(/\.(100|200)\.jpg$/, ".400.jpg"),
    link: `https://world.${SITE[src]}.org/product/${p.code}`,
  };
}

// ---------- sources ----------
async function indiaList(src) {
  const out = [];
  for (let page = 1; page < 40; page++) {
    const j = await getJson(`https://world.${SITE[src]}.org/api/v2/search?countries_tags_en=india&fields=code,product_name,product_name_en,brands,quantity,image_front_url&page_size=200&page=${page}`, 7000);
    if (!j?.products?.length) break;
    for (const p of j.products) { const c = toCand(src, p); if (c) out.push(c); }
    if (page * 200 >= j.count) break;
  }
  console.log(`${LABEL[src]}: ${out.length} Indian products with a photo`);
  return out;
}

const queryOf = (name) => tokens(name).slice(0, 5).join(" ");

async function searchFood(name) {
  const q = queryOf(name);
  if (!q) return [];
  const j = await getJson(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=8&fields=code,product_name,brands,quantity,image_front_url`, 1200);
  return (j?.hits || []).map((p) => toCand("food", p)).filter(Boolean);
}

async function searchWorld(src, name) {
  const q = queryOf(name);
  if (!q) return [];
  const j = await getJson(`https://world.${SITE[src]}.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&json=1&page_size=8&fields=code,product_name,brands,quantity,image_front_url`, 7000);
  return (j?.products || []).map((p) => toCand(src, p)).filter(Boolean);
}

// Which databases to ask for each category.
function sourcesFor(category) {
  if (category === "Personal Care & Health") return ["beauty", "products", "food"];
  if (category === "Household & Cleaning") return ["products", "beauty"];
  if (category === "Puja Needs & General" || category === "Other") return ["food", "beauty", "products"];
  return ["food"];
}

// ---------- run ----------
const catalog = JSON.parse(fs.readFileSync(CATALOG, "utf8"));
const todo = catalog.filter((p) => p.name && (!p.image || p.image.startsWith("card-"))).slice(0, LIMIT);
console.log(`${todo.length} products without a real photo`);

const india = { beauty: await indiaList("beauty"), products: await indiaList("products") };
saveCache();

const results = [];
let done = 0;
for (const product of todo) {
  const pool = new Map();
  const add = (c) => { if (c && !pool.has(c.imageUrl)) pool.set(c.imageUrl, c); };
  const srcs = sourcesFor(product.category);
  for (const s of srcs) if (india[s]) india[s].forEach(add);
  if (srcs.includes("food")) (await searchFood(product.name)).forEach(add);

  let ranked = rank(product, pool);
  // Ask the worldwide beauty / household databases only when nothing good was found yet.
  if (!ranked.length || ranked[0].score < 0.75) {
    const found = await Promise.all(srcs.filter((s) => s !== "food").map((s) => searchWorld(s, product.name)));
    found.flat().forEach(add);
    ranked = rank(product, pool);
  }

  if (ranked.length) results.push({ name: product.name, category: product.category || null, uom: product.uom || null, liveId: product.liveId || null, candidates: ranked });
  if (++done % 25 === 0) {
    console.log(`${done}/${todo.length} checked, ${results.length} with a possible photo`);
    saveCache();
    write();
  }
}
saveCache();
write();
console.log(`Done: ${results.length} of ${todo.length} products have a possible photo -> ${path.relative(ROOT, OUT)}`);

function rank(product, pool) {
  return [...pool.values()]
    .map((c) => ({ ...c, score: Math.round(score(product, c) * 100) / 100, size: sizeNote(product, c) }))
    .filter((c) => c.score >= 0.6)
    .sort((a, b) => b.score - a.score || (b.size === "same") - (a.size === "same"))
    .slice(0, 4);
}

function write() {
  const sorted = [...results].sort((a, b) => b.candidates[0].score - a.candidates[0].score);
  fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), checked: todo.length, products: sorted }, null, 1));
}
