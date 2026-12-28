// Reads the exact map position out of a Google Maps link, so an admin can paste a shop's
// "Share" link instead of dropping a pin by hand. Works with short links from the phone app
// (maps.app.goo.gl/…, goo.gl/maps/…) and full links from a browser.

import { inShirurArea } from "@shared/maps-area";

export type LinkLocation = { lat: number; lng: number };
/** iPhone share links name the place but not its position; the app looks the place id up on Google Maps. */
export type LinkPlace = { placeId: string; name: string | null };

const valid = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/** Coordinates written in a Google Maps URL or page text, most exact form first. */
export function coordinatesInText(text: string): LinkLocation | null {
  const decoded = (() => { try { return decodeURIComponent(text); } catch { return text; } })();
  const patterns = [
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,                       // the place's own pin
    /[?&](?:q|query|ll|destination|daddr|center)=(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/, // q=18.8,74.3
    /\/place\/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/,               // /place/18.8,74.3
    /\/search\/(-?\d{1,2}\.\d+)\s*,\s*\+?(-?\d{1,3}\.\d+)/,           // /search/18.8,+74.3
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,                             // map centre (less exact)
    /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/,                // plain "18.82, 74.37"
  ];
  for (const pattern of patterns) {
    const m = decoded.match(pattern);
    if (m && valid(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]) };
  }
  return null;
}

/** Google's place id (ChIJ…) for the "0x…:0x…" feature id found in Maps links: the same two numbers, repacked. */
export function placeInUrl(url: string): LinkPlace | null {
  const decoded = (() => { try { return decodeURIComponent(url); } catch { return url; } })();
  const m = decoded.match(/0x([0-9a-f]{1,16}):0x([0-9a-f]{1,16})/i);
  if (!m) return null;
  const bytes = Buffer.alloc(20);
  bytes.set([0x0a, 0x12, 0x09]);
  bytes.writeBigUInt64LE(BigInt(`0x${m[1]}`), 3);
  bytes[11] = 0x11;
  bytes.writeBigUInt64LE(BigInt(`0x${m[2]}`), 12);
  let name: string | null = null;
  try {
    const u = new URL(url);
    const inPath = u.pathname.match(/\/place\/([^/@]+)/)?.[1];
    name = u.searchParams.get("q") || (inPath ? decodeURIComponent(inPath.replace(/\+/g, " ")) : null);
  } catch { /* the id is enough */ }
  return { placeId: bytes.toString("base64url"), name };
}

const GOOGLE_HOST = /(^|\.)(google\.[a-z.]+|goo\.gl|app\.goo\.gl|g\.co)$/i;

/** Follows a Google Maps link (short links redirect) and returns the place's coordinates, or its place id. */
export async function locationFromMapsLink(input: string): Promise<LinkLocation | LinkPlace> {
  const text = String(input || "").trim();
  const direct = coordinatesInText(text);
  if (direct) return inShirurArea(direct);

  const urlMatch = text.match(/https?:\/\/\S+/);
  if (!urlMatch) throw new Error("Paste the link from Google Maps (Share → Copy link).");
  let url = urlMatch[0];
  let place: LinkPlace | null = null;

  // Follow redirects ourselves, only within Google, so the link can't send the server elsewhere.
  for (let hop = 0; hop < 6; hop++) {
    const host = new URL(url).hostname;
    if (!GOOGLE_HOST.test(host)) throw new Error("That is not a Google Maps link.");
    const found = coordinatesInText(url);
    if (found) return inShirurArea(found);
    place = placeInUrl(url) || place;
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36", "Accept-Language": "en-IN,en" },
      signal: AbortSignal.timeout(8000),
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      url = new URL(next, url).toString();
      continue;
    }
    if (place) return place;
    // The page itself may still name the coordinates.
    const body = await res.text();
    const inPage = coordinatesInText(body);
    if (inPage) return inShirurArea(inPage);
    break;
  }
  if (place) return place;
  throw new Error("This link has no map position. In Google Maps, press and hold exactly on the shop to drop a pin, copy the numbers shown (like 18.82403, 74.37692) and paste them here.");
}
