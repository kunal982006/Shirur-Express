// Sharing a dish or salon service: builds a picture card (photo on top, then name, price,
// shop and the link) and hands it to the phone's share sheet, so it can go to WhatsApp,
// Instagram and anywhere else. The link opens the item in the app, or the Play Store /
// App Store for people who don't have the app (see server/share-pages.ts).

export type ShareKind = "food" | "street" | "beauty";

export interface ShareableItem {
  kind: ShareKind;
  id: string;
  name: string;
  price: string;            // "₹170", "From ₹499", "Price on call"
  shop: string;
  description?: string | null;
  imageUrl?: string | null;
  parlorId?: string;        // beauty only
  providerId?: string;      // restaurant / stall of a dish
}

// Share links always use the public site, also when the page runs inside the app shell.
const SITE = "https://shirur-express.onrender.com";

// The item's own app address: every app version opens it, and the server answers browsers and
// link previews with the share page (server/share-pages.ts).
export function shareLink(item: ShareableItem): string {
  if (item.kind === "beauty") return `${SITE}/beauty/${encodeURIComponent(item.parlorId || "salon")}?service=${encodeURIComponent(item.id)}`;
  if (item.providerId) {
    const base = item.kind === "street" ? "street-food" : "restaurants";
    return `${SITE}/${base}/${encodeURIComponent(item.providerId)}?item=${encodeURIComponent(item.id)}`;
  }
  return `${SITE}/s/${item.kind}/${encodeURIComponent(item.id)}`;
}

export function shareText(item: ShareableItem): string {
  return `${item.name}${item.price ? ` – ${item.price}` : ""} from ${item.shop} 😋\nOrder on Shirur Express: ${shareLink(item)}`;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
    setTimeout(() => resolve(null), 6000);
  });
}

// Bigger photo for the card than the small menu thumbnail (Cloudinary only).
function largerPhoto(url: string): string {
  return url.replace(/\/upload\/((?:[a-z]_[^/,]+,?)+\/)?(v\d+\/)/, "/upload/w_1080,h_810,c_fill,q_auto,f_jpg/$2");
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) { line = test; continue; }
    if (line) lines.push(line);
    line = word;
    if (lines.length === maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

/** The share picture: 1080×1350 PNG. */
export async function buildShareCard(item: ShareableItem): Promise<Blob | null> {
  const W = 1080, H = 1350, PHOTO_H = 810, PAD = 64;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = (weight: number, size: number) => `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", sans-serif`;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Photo (cover crop), or a coloured block with the dish name's first letter.
  const photo = item.imageUrl ? await loadImage(largerPhoto(item.imageUrl)) : null;
  if (photo) {
    const scale = Math.max(W / photo.width, PHOTO_H / photo.height);
    const w = photo.width * scale, h = photo.height * scale;
    ctx.drawImage(photo, (W - w) / 2, (PHOTO_H - h) / 2, w, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, PHOTO_H);
    g.addColorStop(0, "#fb923c");
    g.addColorStop(1, "#e11d48");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, PHOTO_H);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = font(800, 260);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(item.name.trim().charAt(0).toUpperCase() || "S", W / 2, PHOTO_H / 2);
    ctx.textAlign = "left";
  }

  // Brand tag on the photo.
  ctx.fillStyle = "rgba(15,23,42,0.75)";
  const tag = "Shirur Express";
  ctx.font = font(700, 34);
  const tagW = ctx.measureText(tag).width + 48;
  ctx.beginPath();
  if (typeof (ctx as any).roundRect === "function") (ctx as any).roundRect(PAD - 16, 40, tagW, 64, 32);
  else ctx.rect(PAD - 16, 40, tagW, 64); // older Android WebView
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(tag, PAD + 8, 72);

  // Name, price, shop, description.
  ctx.textBaseline = "alphabetic";
  let y = PHOTO_H + 92;
  ctx.fillStyle = "#0f172a";
  ctx.font = font(800, 58);
  for (const line of wrapLines(ctx, item.name, W - PAD * 2, 2)) {
    ctx.fillText(line, PAD, y);
    y += 68;
  }
  if (item.price) {
    ctx.fillStyle = "#15803d";
    ctx.font = font(800, 60);
    ctx.fillText(item.price, PAD, y + 6);
    y += 78;
  }
  ctx.fillStyle = "#475569";
  ctx.font = font(600, 36);
  ctx.fillText(wrapLines(ctx, item.shop, W - PAD * 2, 1)[0] || "", PAD, y);
  y += 52;
  if (item.description && y < H - 190) {
    ctx.fillStyle = "#64748b";
    ctx.font = font(400, 32);
    for (const line of wrapLines(ctx, item.description, W - PAD * 2, y < H - 240 ? 2 : 1)) {
      ctx.fillText(line, PAD, y);
      y += 42;
    }
  }

  // Bottom bar: call to action and the link.
  const BAR = 130;
  ctx.fillStyle = "#2563eb";
  ctx.fillRect(0, H - BAR, W, BAR);
  ctx.fillStyle = "#ffffff";
  ctx.font = font(800, 40);
  ctx.fillText("Order now on Shirur Express", PAD, H - BAR + 58);
  ctx.font = font(500, 28);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillText(shareLink(item).replace(/^https:\/\//, ""), PAD, H - BAR + 102);

  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    } catch {
      resolve(null); // a photo without CORS headers "taints" the canvas
    }
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export type ShareResult = "shared" | "cancelled" | "fallback";

/**
 * Opens the phone's share sheet with the picture card and the text + link.
 * Returns "fallback" when this device can't share files (older app, desktop): the caller then
 * shows its own WhatsApp / copy-link options.
 */
export async function shareItem(item: ShareableItem): Promise<ShareResult> {
  const text = shareText(item);
  const card = await buildShareCard(item).catch(() => null);
  const fileName = `${item.name.replace(/[^\w]+/g, "-").slice(0, 40) || "shirur-express"}.png`;

  // Android app (version 1.5.2+): native share sheet with the image attached.
  const bridge = (window as any).AndroidApp;
  if (card && typeof bridge?.shareImage === "function") {
    try {
      bridge.shareImage(await blobToBase64(card), text, fileName);
      return "shared";
    } catch { /* fall through */ }
  }

  // Phones' browsers and the iPhone app: Web Share with the image.
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (card && typeof nav.share === "function") {
    const file = new File([card], fileName, { type: "image/png" });
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], text });
        return "shared";
      } catch (err: any) {
        if (err?.name === "AbortError") return "cancelled";
      }
    }
  }
  // Text-only share sheet (the link preview in WhatsApp still shows the photo).
  if (typeof nav.share === "function") {
    try {
      await nav.share({ title: item.name, text });
      return "shared";
    } catch (err: any) {
      if (err?.name === "AbortError") return "cancelled";
    }
  }
  return "fallback";
}

/** Downloads the picture card (computer / when the share sheet is not available). */
export async function downloadShareCard(item: ShareableItem): Promise<boolean> {
  const card = await buildShareCard(item).catch(() => null);
  if (!card) return false;
  const url = URL.createObjectURL(card);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${item.name.replace(/[^\w]+/g, "-").slice(0, 40) || "shirur-express"}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
