// Reads the exact map position out of a Google Maps link, so an admin can paste a shop's
// "Share" link instead of dropping a pin by hand. Works with short links from the phone app
// (maps.app.goo.gl/…, goo.gl/maps/…) and full links from a browser.

// Shirur and the villages around it. A link outside this box is almost always the wrong place.
const AREA = { minLat: 18.4, maxLat: 19.3, minLng: 73.9, maxLng: 74.9 };

export type LinkLocation = { lat: number; lng: number };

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

const GOOGLE_HOST = /(^|\.)(google\.[a-z.]+|goo\.gl|app\.goo\.gl|g\.co)$/i;

/** Follows a Google Maps link (short links redirect) and returns the place's coordinates. */
export async function locationFromMapsLink(input: string): Promise<LinkLocation> {
  const text = String(input || "").trim();
  const direct = coordinatesInText(text);
  if (direct) return inArea(direct);

  const urlMatch = text.match(/https?:\/\/\S+/);
  if (!urlMatch) throw new Error("Paste the link from Google Maps (Share → Copy link).");
  let url = urlMatch[0];

  // Follow redirects ourselves, only within Google, so the link can't send the server elsewhere.
  for (let hop = 0; hop < 6; hop++) {
    const host = new URL(url).hostname;
    if (!GOOGLE_HOST.test(host)) throw new Error("That is not a Google Maps link.");
    const found = coordinatesInText(url);
    if (found) return inArea(found);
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
    // Some links only carry a place id; the page itself still names the coordinates.
    const body = await res.text();
    const inPage = coordinatesInText(body);
    if (inPage) return inArea(inPage);
    break;
  }
  // iPhone "Share" links of a place carry only its name and id, not its position.
  throw new Error("This link has no map position. In Google Maps, press and hold exactly on the shop to drop a pin, copy the numbers shown (like 18.82403, 74.37692) and paste them here.");
}

function inArea(loc: LinkLocation): LinkLocation {
  if (loc.lat < AREA.minLat || loc.lat > AREA.maxLat || loc.lng < AREA.minLng || loc.lng > AREA.maxLng) {
    throw new Error(`That link points outside Shirur (${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}). Check it's the right place.`);
  }
  return loc;
}
