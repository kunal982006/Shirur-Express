// Shop QR landing page: a staff member only shows a QR; the page explains the app on its own.
// QR → /z/:code (e.g. /z/Z01, one code per staff member) → short Marathi page → store.
// Every scan and download tap is counted per code, so each staff member's ₹ can be worked out.

import type { Express, RequestHandler } from "express";
import { randomUUID } from "crypto";
import { pool } from "./db";

const APP_STORE = "https://apps.apple.com/in/app/shirur-express/id6758577647";
const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.shirurexpress.app";
const HELPLINE = "7840940113";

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

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

function page(code: string, apple: boolean) {
  const store = apple ? "App Store" : "Play Store";
  const go = `/z/${encodeURIComponent(code)}/go`;
  const offer = (process.env.QR_LANDING_OFFER || "").trim();
  return `<!doctype html><html lang="mr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Shirur Express · शिरूरचं स्वतःचं ॲप</title>
<meta name="theme-color" content="#082a5e">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Mukta:wght@600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Mukta,system-ui,sans-serif;background:#0d3d84;color:#fff;-webkit-font-smoothing:antialiased}
.wrap{max-width:480px;margin:0 auto;padding:18px 16px 32px}
.top{display:flex;align-items:center;gap:12px}
.top img{width:56px;height:56px;border-radius:50%;background:#fff;object-fit:contain;padding:3px}
.top b{display:block;font-size:24px;line-height:1.1}
.top span{color:#ffc414;font-size:16px;font-weight:700}
h1{font-size:32px;line-height:1.15;margin:20px 0 14px;font-weight:800}
h1 em{font-style:normal;color:#ffc414}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:16px;border-radius:16px;background:#ffc414;color:#082a5e;font-size:22px;font-weight:800;text-decoration:none;box-shadow:0 6px 0 #c99500}
.btn small{font-size:15px;font-weight:700;opacity:.8}
.offer{margin-top:14px;background:#fff3c4;color:#6b4a00;border-radius:14px;padding:10px 14px;font-size:18px;font-weight:800;text-align:center}
.cards{display:grid;gap:12px;margin-top:20px}
.card{border-radius:18px;overflow:hidden;background:#0a2f66;border:1px solid rgba(255,255,255,.15)}
.card img{width:100%;height:auto;display:block}
.card img.ph{height:150px;object-fit:cover;object-position:50% 22%}
.card div{padding:10px 14px 12px}
.card b{display:block;font-size:21px;line-height:1.2}
.card span{font-size:16px;color:#cfe0ff;font-weight:600}
.more{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.more span{border:2px solid #ffc414;border-radius:999px;padding:4px 12px;font-size:16px;font-weight:700}
.call{display:block;text-align:center;margin-top:16px;color:#fff;font-size:18px;font-weight:700;text-decoration:none}
.call b{color:#ffc414}
.gap{height:18px}
</style></head><body><div class="wrap">
<div class="top"><img src="/shirur-express-logo.png" alt=""><div><b>Shirur Express</b><span>शिरूरचं स्वतःचं ॲप</span></div></div>
<h1>शिरूरमधील सगळ्या सेवा, <em>एकाच ॲपमध्ये</em></h1>
<a class="btn" href="${go}">ॲप डाउनलोड करा <small>· ${store} · मोफत</small></a>
${offer ? `<div class="offer">${esc(offer)}</div>` : ""}
<div class="cards">
 <div class="card"><img class="ph" src="/images/beauty/bridal_makeup.jpg" alt=""><div><b>💄 मेकअप आणि पार्लर, घरी</b><span>लग्न, कार्यक्रमासाठी: ब्युटीशियन तुमच्या घरी येतील</span></div></div>
 <div class="card"><img src="/images/food-banner-biryani.jpg" alt=""><div><b>🍛 जेवण घरपोच</b><span>शिरूरच्या हॉटेल्समधून, गरम गरम</span></div></div>
 <div class="card"><img src="/images/homecare-repairs-banner.jpg" alt=""><div><b>🔧 इलेक्ट्रिशियन आणि प्लंबर, घरी</b><span>फ्रिज, एसी, वायरिंग, नळ, पाईप: सर्व कामे</span></div></div>
</div>
<div class="more"><span>🛒 किराणा</span><span>🎂 केक</span><span>🏠 घर भाड्याने, ब्रोकरशिवाय</span></div>
<div class="gap"></div>
<a class="btn" href="${go}">ॲप डाउनलोड करा</a>
<a class="call" href="tel:${HELPLINE}">किंवा कॉल करा: <b>${HELPLINE.replace(/(\d{5})(\d{5})/, "$1 $2")}</b></a>
</div></body></html>`;
}

export function registerQrLandingRoutes(app: Express, isAdmin: RequestHandler) {
  app.get("/z/:code", (req, res) => {
    const code = cleanCode(req.params.code);
    if (!code) return res.redirect(302, "/get-app");
    const ua = String(req.headers["user-agent"] || "");
    const apple = isApple(ua);
    void logScan(code, deviceId(req, res), apple ? "ios" : "android", "view");
    res.set("Cache-Control", "no-store");
    res.type("html").send(page(code, apple));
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
