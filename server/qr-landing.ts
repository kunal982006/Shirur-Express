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

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

function page(code: string) {
  const go = `/z/${encodeURIComponent(code)}/go`;
  const offer = (process.env.QR_LANDING_OFFER || "").trim();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Shirur Express · Shirur's Own App</title>
<meta name="theme-color" content="#fff8ee">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff8ee}
body{font-family:Poppins,system-ui,sans-serif;color:#13302f;-webkit-font-smoothing:antialiased}
.wrap{max-width:440px;margin:0 auto;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;justify-content:space-between;gap:10px;padding:14px 16px calc(14px + env(safe-area-inset-bottom))}
.top{text-align:center}
.top img{width:50px;height:50px;border-radius:50%;background:#fff;object-fit:contain;padding:3px;box-shadow:0 4px 14px rgba(14,110,110,.18)}
.top h1{font-size:30px;font-weight:800;line-height:1.05;margin-top:4px;letter-spacing:-.5px}
.top h1 span{color:#ff6b1a}
.pill{display:inline-block;margin-top:6px;background:#0e6e6e;color:#fff;font-size:13px;font-weight:700;padding:5px 14px;border-radius:999px;letter-spacing:.3px}
.sub{text-align:center;font-size:15px;font-weight:600;line-height:1.35;color:#33504e}
.sub b{color:#0e6e6e;font-weight:700}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.tile{background:#fff;border-radius:18px;padding:10px 4px 9px;text-align:center;box-shadow:0 4px 14px rgba(19,48,47,.08);border:1px solid #f1e6d6}
.tile i{display:flex;align-items:center;justify-content:center;width:44px;height:44px;margin:0 auto 6px;border-radius:14px}
.tile.o i{background:#fff0e6;color:#ff6b1a}
.tile.t i{background:#e3f3f2;color:#0e6e6e}
.tile b{display:block;font-size:12.5px;font-weight:700;line-height:1.2}
.strip{border-radius:18px;background:linear-gradient(100deg,#ff6b1a,#ff8f3a);color:#fff;padding:11px 10px;text-align:center;font-weight:700;font-size:14px;line-height:1.25;box-shadow:0 6px 18px rgba(255,107,26,.3)}
.strip{display:flex;align-items:center;justify-content:space-around}
.strip div{display:flex;flex-direction:column;align-items:center}
.strip em{font-style:normal;font-weight:800;font-size:28px;line-height:1.1;white-space:nowrap}
.strip span{font-size:13px;font-weight:600;opacity:.95}
.strip i{width:2px;align-self:stretch;background:rgba(255,255,255,.45);border-radius:2px}
.offer{text-align:center;background:#e3f3f2;color:#0e6e6e;border-radius:14px;padding:8px 12px;font-weight:700;font-size:14px}
.cta{display:block;text-align:center;text-decoration:none;background:#16a34a;color:#fff;font-size:22px;font-weight:800;letter-spacing:1px;padding:15px;border-radius:18px;box-shadow:0 8px 20px rgba(22,163,74,.35),0 4px 0 #0f7a36}
.cap{text-align:center;font-size:12px;font-weight:600;color:#5b706e;margin-top:6px}
.badges{display:flex;gap:8px;justify-content:center;margin-top:8px}.bd{text-decoration:none;display:flex;align-items:center;gap:7px;background:#111;color:#fff;border-radius:10px;padding:5px 12px 5px 9px}.bd>span{display:flex;flex-direction:column;font-size:14px;font-weight:600;line-height:1.05}.bd small{font-size:8.5px;font-weight:500;letter-spacing:.2px}
</style></head><body><div class="wrap">
<div class="top"><img src="/shirur-express-logo.png" alt=""><h1>Shirur <span>Express</span></h1><div class="pill">Shirur's Own App</div></div>
<p class="sub">Get <b>Food, Grocery, Beauty Parlour, Electrician, Plumbing, No Brokerage</b> Services in One App</p>
<div class="grid"><div class="tile o"><i><svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"></path><path d="M7 2v20"></path><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"></path></svg></i><b>Food</b></div><div class="tile t"><i><svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 11-1 9"></path><path d="m19 11-4-7"></path><path d="M2 11h20"></path><path d="m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4"></path><path d="M4.5 15.5h15"></path><path d="m5 11 4-7"></path><path d="m9 11 1 9"></path></svg></i><b>Grocery</b></div><div class="tile o"><i><svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"></circle><path d="M8.12 8.12 12 12"></path><path d="M20 4 8.12 15.88"></path><circle cx="6" cy="18" r="3"></circle><path d="M14.8 14.8 20 20"></path></svg></i><b>Beauty Parlour</b></div><div class="tile t"><i><svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"></path></svg></i><b>Electrician</b></div><div class="tile o"><i><svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg></i><b>Plumbing</b></div><div class="tile t"><i><svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg></i><b>No Brokerage</b></div></div>
<div class="strip"><div><em>₹20</em><span>Delivery Charges</span></div><i></i><div><em>20 Minutes</em><span>Delivery</span></div></div>
${offer ? `<div class="offer">${esc(offer)}</div>` : ""}
<div><a class="cta" href="${go}">INSTALL NOW</a><div class="badges"><a class="bd" href="${go}"><svg viewBox="0 0 24 24" width="22" height="22"><path fill="#FBBC04" d="M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594z"/><path fill="#4285F4" d="M1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924z"/><path fill="#34A853" d="M13.544 10.989l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973z"/><path fill="#EA4335" d="M13.544 13.056l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z"/></svg><span><small>GET IT ON</small>Google Play</span></a><a class="bd" href="${go}"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg><span><small>Download on the</small>App Store</span></a></div></div>
</div></body></html>`;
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
