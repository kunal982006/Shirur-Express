// Share links for dishes and salon services: https://<site>/s/food/<itemId>, /s/street/<itemId>,
// /s/beauty/<parlorId>/<serviceId>.
//
// Opened in WhatsApp / Instagram / a browser, the page:
//  - gives link previews the dish photo, name, price and shop (Open Graph tags), and
//  - on a phone never shows the website: Android opens the Shirur Express app at that item if it
//    is installed, else the Play Store; iPhone / iPad go to the App Store.
//  - only a computer opens the item on the website.
// Inside our own app it goes straight to the item.

import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { restaurantMenuItems, serviceProviders, streetFoodItems } from "@shared/schema";
import { findSalonService } from "@shared/salon-menu";
import { SALON_MENU_IMAGES } from "../client/src/data/salonMenuImages";

const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.shirurexpress.app";
const ANDROID_PACKAGE = "com.shirurexpress.app";
// The iPhone app's App Store page (IOS_APP_STORE_URL can override it).
const APP_STORE_URL = "https://apps.apple.com/in/app/shirur-express/id6758577647";
const appStoreUrl = () => process.env.IOS_APP_STORE_URL || APP_STORE_URL;

type SharedItem = {
  name: string;
  price: string;            // "₹170" or "Price on call"
  description: string;
  shop: string;
  imageUrl: string | null;
  path: string;             // in-app / website path of the item
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const rupees = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? `₹${Number.isInteger(n) ? n : n.toFixed(2)}` : "";
};

// Cloudinary images get a 1200×630 crop, the size link previews show best.
function previewImage(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?:[a-z]_[^/]+\/)*(v\d+\/.+)$/);
  return m ? `${m[1]}w_1200,h_630,c_fill,q_auto,f_jpg/${m[2]}` : url;
}

async function loadFood(id: string): Promise<SharedItem | null> {
  const [row] = await db.select({ item: restaurantMenuItems, shop: serviceProviders.businessName })
    .from(restaurantMenuItems)
    .innerJoin(serviceProviders, eq(serviceProviders.id, restaurantMenuItems.providerId))
    .where(eq(restaurantMenuItems.id, id));
  if (!row) return null;
  return {
    name: row.item.name,
    price: rupees(row.item.price),
    description: row.item.description || "",
    shop: row.shop,
    imageUrl: row.item.imageUrl,
    path: `/restaurants/${row.item.providerId}?item=${encodeURIComponent(id)}`,
  };
}

async function loadStreet(id: string): Promise<SharedItem | null> {
  const [row] = await db.select({ item: streetFoodItems, shop: serviceProviders.businessName })
    .from(streetFoodItems)
    .innerJoin(serviceProviders, eq(serviceProviders.id, streetFoodItems.providerId))
    .where(eq(streetFoodItems.id, id));
  if (!row) return null;
  return {
    name: row.item.name,
    price: rupees(row.item.price),
    description: row.item.description || "",
    shop: row.shop,
    imageUrl: row.item.imageUrl,
    path: `/street-food/${row.item.providerId}?item=${encodeURIComponent(id)}`,
  };
}

function loadBeauty(parlorId: string, serviceId: string): SharedItem | null {
  const found = findSalonService(serviceId);
  if (!found || !/^[\w-]{1,64}$/.test(parlorId)) return null;
  const { item, section } = found;
  const price = item.priceOnCall ? "Price on call" : rupees(item.variants?.[0]?.ourPrice ?? item.ourPrice);
  return {
    name: item.name,
    price: item.startsFrom && price.startsWith("₹") ? `From ${price}` : price,
    description: item.desc || section.title,
    shop: "Shirur Express Salon",
    imageUrl: SALON_MENU_IMAGES[item.id] ? SALON_MENU_IMAGES[item.id].replace(/w_240,h_240/, "w_1200,h_630") : null,
    path: `/beauty/${parlorId}?service=${encodeURIComponent(serviceId)}`,
  };
}

function page(req: Request, item: SharedItem): string {
  const origin = `${req.protocol}://${req.get("host")}`;
  const shareUrl = `${origin}${req.originalUrl.replace(/[?&]web=1\b/, "")}`;
  const title = `${item.name}${item.price ? ` · ${item.price}` : ""}`;
  const subtitle = `${item.shop} · Order on Shirur Express`;
  const image = previewImage(item.imageUrl) || `${origin}/icons/icon-512x512.png`;
  const host = req.get("host") || "shirur-express.onrender.com";
  const intentUrl = `intent://${host}${item.path}#Intent;scheme=https;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`;
  // Computers and the iPhone app (which asks the server for pages) get the normal website page:
  // "web=1" tells the item routes below not to answer with this share page again.
  const webPath = `${item.path}${item.path.includes("?") ? "&" : "?"}web=1`;
  const config = JSON.stringify({ path: webPath, intentUrl, play: PLAY_STORE_URL, appStore: appStoreUrl() }).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | Shirur Express</title>
<meta name="description" content="${esc(subtitle)}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="Shirur Express">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(item.description ? `${item.description.slice(0, 120)} · ${subtitle}` : subtitle)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:url" content="${esc(shareUrl)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:image" content="${esc(image)}">
<style>
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f1f5f9;color:#0f172a}
.c{max-width:420px;margin:0 auto;background:#fff;min-height:100vh}
img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block;background:#e2e8f0}
.b{padding:18px}.n{font-size:22px;font-weight:800;margin:0}.p{font-size:22px;font-weight:800;color:#15803d;margin:6px 0}
.s{color:#475569;font-size:14px;margin:0}.d{color:#64748b;font-size:14px;line-height:1.45}
a.btn{display:block;text-align:center;padding:14px;border-radius:12px;font-weight:700;text-decoration:none;margin-top:12px}
.pri{background:#2563eb;color:#fff}.sec{background:#f1f5f9;color:#0f172a}
.w{color:#2563eb;font-weight:600;font-size:14px;margin-top:10px}a.tap img{cursor:pointer}
</style></head>
<body><div class="c">
${item.imageUrl ? `<a class="tap" href="${esc(webPath)}"><img src="${esc(previewImage(item.imageUrl)!)}" alt="${esc(item.name)}"></a>` : ""}
<div class="b">
<p class="n">${esc(item.name)}</p>
${item.price ? `<p class="p">${esc(item.price)}</p>` : ""}
<p class="s">${esc(item.shop)}</p>
${item.description ? `<p class="d">${esc(item.description)}</p>` : ""}
<p class="w" id="wait" style="display:none">Opening Shirur Express…</p>
<a class="btn pri tap" id="open" href="${esc(webPath)}">Order on Shirur Express</a>
<a class="btn sec" id="store" href="${esc(PLAY_STORE_URL)}" style="display:none">Get the app</a>
</div></div>
<script>
(function(){
  var c=${config}, ua=navigator.userAgent||"";
  var inApp=!!(window.AndroidApp||window.Capacitor)||ua.indexOf("ShirurExpressApp")>=0;
  var android=/Android/i.test(ua);
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  var ios=/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
  var taps=document.querySelectorAll(".tap"), store=document.getElementById("store");
  function point(url){for(var i=0;i<taps.length;i++)taps[i].href=url;}
  if(inApp){location.replace(c.path);return;}
  if(android){
    // Phones never open the website: the app at this item, or the Play Store.
    point(c.intentUrl); store.href=c.play; store.style.display="block";
    document.getElementById("wait").style.display="block";
    location.href=c.intentUrl;
    // Browsers that ignore intent:// links (some in-app browsers) still end up in the Play Store.
    setTimeout(function(){ if(!document.hidden) location.href=c.play; },2500);
  }else if(ios){
    point(c.appStore); store.href=c.appStore; store.style.display="block";
    document.getElementById("wait").style.display="block";
    location.href=c.appStore;
  }else{
    // Computers open the item on the website.
    location.replace(c.path);
  }
})();
</script>
</body></html>`;
}

export function registerSharePages(app: Express) {
  // Inside the Android app a share link is opened by the app's own copy of the website, which
  // has no /s/ page; the /s/ route in the app asks here where the item lives and goes there.
  app.get("/api/share-target/:kind/:id", async (req, res) => {
    try {
      const { kind, id } = req.params;
      const item = kind === "food" ? await loadFood(id) : kind === "street" ? await loadStreet(id) : null;
      res.json({ path: item?.path || "/" });
    } catch {
      res.json({ path: "/" });
    }
  });

  const send = (req: Request, res: Response, item: SharedItem | null) => {
    if (!item) return res.redirect(302, "/");
    res.set("Cache-Control", "public, max-age=300").type("html").send(page(req, item));
  };
  // Share links are the item's own app address (/restaurants/<shop>?item=<dish>,
  // /street-food/<shop>?item=<dish>, /beauty/<parlour>?service=<id>), so every app version can open
  // them. Browsers and link previews get the share page; "web=1" means "the website, please".
  const itemLink = (kind: "food" | "street") => async (req: Request, res: Response, next: () => void) => {
    const itemId = typeof req.query.item === "string" ? req.query.item : "";
    if (!itemId || req.query.web) return next();
    try {
      const item = kind === "food" ? await loadFood(itemId) : await loadStreet(itemId);
      if (!item || !item.path.startsWith(req.path)) return next();
      send(req, res, item);
    } catch {
      next();
    }
  };
  app.get("/restaurants/:providerId", itemLink("food"));
  app.get("/street-food/:providerId", itemLink("street"));
  app.get("/beauty/:parlorId", (req, res, next) => {
    const serviceId = typeof req.query.service === "string" ? req.query.service : "";
    if (!serviceId || req.query.web) return next();
    const item = loadBeauty(req.params.parlorId, serviceId);
    if (!item) return next();
    send(req, res, item);
  });

  app.get("/s/food/:id", async (req, res) => {
    try { send(req, res, await loadFood(req.params.id)); } catch { res.redirect(302, "/"); }
  });
  app.get("/s/street/:id", async (req, res) => {
    try { send(req, res, await loadStreet(req.params.id)); } catch { res.redirect(302, "/"); }
  });
  app.get("/s/beauty/:parlorId/:serviceId", (req, res) => {
    send(req, res, loadBeauty(req.params.parlorId, req.params.serviceId));
  });
}
