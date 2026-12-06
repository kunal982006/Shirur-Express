// Shop QR landing page: a staff member only shows a QR; the page explains the app on its own.
// QR → /z/:code (e.g. /z/Z01, one code per staff member) → one-screen page about the app → store.
// Every scan and download tap is counted per code, so each staff member's ₹ can be worked out.

import type { Express, RequestHandler } from "express";
import { randomBytes, randomUUID } from "crypto";
import { pool } from "./db";

const APP_STORE = "https://apps.apple.com/in/app/shirur-express/id6758577647";
const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.shirurexpress.app";

const cleanCode = (raw: unknown) => {
  const c = String(raw || "").trim().toUpperCase();
  return /^[A-Z0-9]{1,12}$/.test(c) ? c : "";
};

// Short codes without look-alike characters (no 0/O, 1/I/L), e.g. "K7MPX".
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(randomBytes(5), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");

const isApple = (ua: string) => /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua));

// Android apps that open links in their own browser (PhonePe, Paytm, Google app, Instagram...).
// Their cookies are separate from Chrome's, so the same phone could be counted twice.
// Such visits are sent on to Chrome and only counted there.
const isInAppAndroid = (ua: string) =>
  /Android/i.test(ua) && (/; wv\)/.test(ua) || /GSA\/|PhonePe|Paytm|GPay|Instagram|FBAN|FBAV|Snapchat/i.test(ua));

function openInChromePage(code: string, host: string) {
  const intent = `intent://${host}/z/${encodeURIComponent(code)}#Intent;scheme=https;package=com.android.chrome;end`;
  return `<!doctype html><html lang="mr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Shirur Express</title><meta name="theme-color" content="#0b1f3f">
<style>*{box-sizing:border-box;margin:0;padding:0}
body{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;text-align:center;
font-family:system-ui,sans-serif;color:#fff;background:linear-gradient(165deg,#0b1f3f,#1d2b5c 60%,#8a1f3a)}
img{width:96px;height:96px;border-radius:50%;background:#fff}
h1{font-size:26px;font-weight:800}p{font-size:17px;color:#c9d6f2;line-height:1.4}
a.b{display:block;width:100%;max-width:340px;padding:17px;border-radius:16px;background:#16a34a;color:#fff;font-size:20px;font-weight:800;text-decoration:none;box-shadow:0 8px 22px rgba(22,163,74,.45)}
a.s{color:#c9d6f2;font-size:15px}</style></head><body>
<img src="/shirur-express-logo.png" alt=""><h1>Shirur Express</h1>
<p>पुढे जाण्यासाठी Chrome मध्ये उघडा</p>
<a class="b" href="${intent}">Chrome मध्ये उघडा</a>
<a class="s" href="${PLAY_STORE}">थेट Play Store वर जा</a>
<script>location.href=${JSON.stringify(intent)};</script>
</body></html>`;
}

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
    const ua = String(req.headers["user-agent"] || "");
    res.set("Cache-Control", "no-store");
    if (isInAppAndroid(ua)) return res.type("html").send(openInChromePage(code, req.get("host") || "shirur-express.onrender.com"));
    void logScan(code, deviceId(req, res), isApple(ua) ? "ios" : "android", "view");
    res.type("html").send(page(code));
  });

  app.get("/z/:code/go", (req, res) => {
    const code = cleanCode(req.params.code);
    const ua = String(req.headers["user-agent"] || "");
    const apple = isApple(ua);
    if (code && !isInAppAndroid(ua)) void logScan(code, deviceId(req, res), apple ? "ios" : "android", "download");
    res.set("Cache-Control", "no-store");
    res.redirect(302, apple ? APP_STORE : PLAY_STORE);
  });

  // People who hold a QR (store staff, shop owners...). Each gets their own code, so every
  // scan and install tap is counted against their name and phone.
  app.get("/api/admin/qr-agents", isAdmin, async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `WITH s AS (
           SELECT code,
                  COUNT(DISTINCT device_id) FILTER (WHERE event = 'view')     AS scanned,
                  COUNT(DISTINCT device_id) FILTER (WHERE event = 'download') AS installs,
                  COUNT(DISTINCT device_id) FILTER (WHERE event = 'download'
                    AND (created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date
                        = (NOW() AT TIME ZONE 'Asia/Kolkata')::date)           AS installs_today,
                  MAX(created_at) AS last_scan
             FROM qr_scans GROUP BY code)
         SELECT COALESCE(a.code, s.code) AS code, a.name, a.phone, a.place, a.created_at,
                COALESCE(s.scanned, 0)::int AS scanned, COALESCE(s.installs, 0)::int AS installs,
                COALESCE(s.installs_today, 0)::int AS installs_today, s.last_scan
           FROM qr_agents a FULL JOIN s ON s.code = a.code
          ORDER BY a.created_at DESC NULLS LAST, code`,
      );
      res.json({ agents: rows });
    } catch (err: any) {
      console.error("[QR agents]", err?.message || err);
      res.status(500).json({ message: "Couldn't load QR people." });
    }
  });

  app.post("/api/admin/qr-agents", isAdmin, async (req, res) => {
    const name = String(req.body?.name || "").trim().slice(0, 80);
    const phone = String(req.body?.phone || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    const place = String(req.body?.place || "").trim().slice(0, 60) || null;
    const wanted = cleanCode(req.body?.code);
    if (!name) return res.status(400).json({ message: "Enter the person's name." });
    if (!/^\d{10}$/.test(phone)) return res.status(400).json({ message: "Enter a 10-digit phone number." });
    try {
      for (let i = 0; i < 6; i++) {
        const code = wanted || newCode();
        const { rowCount } = await pool.query(
          `INSERT INTO qr_agents (code, name, phone, place) VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING`,
          [code, name, phone, place],
        );
        if (rowCount) return res.json({ code, name, phone, place });
        if (wanted) return res.status(409).json({ message: `Code ${wanted} already has a name.` });
      }
      res.status(500).json({ message: "Couldn't make a new code, try again." });
    } catch (err: any) {
      console.error("[QR agents]", err?.message || err);
      res.status(500).json({ message: "Couldn't save." });
    }
  });

  app.delete("/api/admin/qr-agents/:code", isAdmin, async (req, res) => {
    try {
      await pool.query("DELETE FROM qr_agents WHERE code = $1", [cleanCode(req.params.code)]);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: "Couldn't remove." });
    }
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
