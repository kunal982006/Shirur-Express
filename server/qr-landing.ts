// Shop QR landing page: a staff member only shows a QR; the page explains the app on its own.
// QR → /z/:code (e.g. /z/Z01, one code per staff member) → one-screen page about the app → store.
// Every scan and download tap is counted per code, so each staff member's ₹ can be worked out.

import type { Express, RequestHandler } from "express";
import { randomUUID } from "crypto";
import { pool } from "./db";

const APP_STORE = "https://apps.apple.com/in/app/shirur-express/id6758577647";
const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.shirurexpress.app";

const cleanCode = (raw: unknown) => {
  const c = String(raw || "").trim().toUpperCase();
  return /^[A-Z0-9]{1,12}$/.test(c) ? c : "";
};

const isApple = (ua: string) => /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua));

function deviceId(req: any, res: any): string {
  const m = /(?:^|;\s*)sx_did=([A-Za-z0-9-]{10,64})/.exec(String(req.headers.cookie || ""));
  if (m) return m[1];
  const id = randomUUID();
  res.cookie?.("sx_did", id, { maxAge: 365 * 24 * 3600 * 1000, httpOnly: true, sameSite: "lax" });
  return id;
}

async function logScan(code: string, device: string, platform: string, event: "view" | "download") {
  try {
    await pool.query(
      "INSERT INTO qr_scans (code, device_id, platform, event) VALUES ($1, $2, $3, $4)",
      [code, device, platform, event],
    );
  } catch (err: any) {
    console.error("[QR scan log]", err?.message || err);
  }
}


function page(code: string) {
  const go = `/z/${encodeURIComponent(code)}/go`;
  // The poster is one image (client/public/zudio-poster.webp, 1080x1920). The links below sit
  // exactly over the INSTALL NOW button and the two store badges drawn on it (positions in %).
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Shirur Express · Shirur's Own App</title>
<meta name="theme-color" content="#0b1f3f">
<link rel="preload" as="image" href="/zudio-poster.webp">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#0b1f3f;overflow-x:hidden}
body{min-height:100vh;min-height:100svh;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}
.poster{position:relative;width:min(100vw,480px,calc(100svh * 9 / 16));aspect-ratio:9/16}
.poster img{display:block;width:100%;height:100%}
.poster a{position:absolute;display:block;border-radius:999px;transition:transform .12s ease}
.poster a:active{transform:scale(.95);background:rgba(255,255,255,.12)}
.cta{left:23%;top:81.8%;width:53.8%;height:7%;animation:pulse 2s ease-out infinite}
.poster .bd{top:93.2%;width:23%;height:4.3%;border-radius:10px}
.play{left:26%}
.apple{left:51%}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(34,197,94,.65)}100%{box-shadow:0 0 0 18px rgba(34,197,94,0)}}
@media (prefers-reduced-motion:reduce){.cta{animation:none}}
</style></head><body>
<main class="poster">
<img src="/zudio-poster.webp" width="1080" height="1920" alt="Shirur Express - Shirur's Own App. Food, Grocery, Beauty Parlour, Electrician, Plumbing, No Brokerage. ₹20 delivery, 20 minutes.">
<a class="cta" href="${go}" aria-label="Install now"></a>
<a class="bd play" href="${go}" aria-label="Get it on Google Play"></a>
<a class="bd apple" href="${go}" aria-label="Download on the App Store"></a>
</main>
</body></html>`;
}

export function registerQrLandingRoutes(app: Express, isAdmin: RequestHandler) {
  app.get("/z/:code", (req, res) => {
    const code = cleanCode(req.params.code);
    if (!code) return res.redirect(302, "/get-app");
    const apple = isApple(String(req.headers["user-agent"] || ""));
    void logScan(code, deviceId(req, res), apple ? "ios" : "android", "view");
    res.set("Cache-Control", "no-store");
    res.type("html").send(page(code));
  });

  app.get("/z/:code/go", (req, res) => {
    const code = cleanCode(req.params.code);
    const apple = isApple(String(req.headers["user-agent"] || ""));
    if (code) void logScan(code, deviceId(req, res), apple ? "ios" : "android", "download");
    res.set("Cache-Control", "no-store");
    res.redirect(302, apple ? APP_STORE : PLAY_STORE);
  });

  // Per-code totals, counting each phone once: ?days=7 (default 30).
  app.get("/api/admin/qr-scans", isAdmin, async (req, res) => {
    try {
      const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
      const { rows } = await pool.query(
        `SELECT code,
                COUNT(DISTINCT device_id) FILTER (WHERE event = 'view')     AS phones_scanned,
                COUNT(DISTINCT device_id) FILTER (WHERE event = 'download') AS phones_tapped_download,
                MIN(created_at) AS first_scan, MAX(created_at) AS last_scan
           FROM qr_scans
          WHERE created_at > NOW() - ($1 || ' days')::interval
          GROUP BY code ORDER BY code`,
        [String(days)],
      );
      res.json({ days, codes: rows });
    } catch (err: any) {
      console.error("[QR scans]", err?.message || err);
      res.status(500).json({ message: "Couldn't load QR scans." });
    }
  });
}
