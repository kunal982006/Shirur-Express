// Sharing a combo offer: its picture plus a link that opens the offer in the app.
// "Share" opens the phone's share sheet; "Instagram Story" opens Instagram's story editor
// with the 9:16 picture (Android app 1.5.4+), else the share sheet, where Instagram's
// "Stories" option is listed.

import { offerDatesLabel, offerLink, type ComboOffer } from "@shared/offers";

export type OfferShareResult = "shared" | "cancelled" | "downloaded" | "failed";

export function offerShareText(o: ComboOffer): string {
  const items = o.items.map((i) => `${i.quantity} ${i.name}`).join(" + ");
  const dates = offerDatesLabel(o);
  return `${o.emoji || "🍔"} ${o.title} at ${o.shopName}: ${items} in just ₹${o.price}!${dates ? ` Only on ${dates}.` : ""}\nOrder on Shirur Express: ${offerLink(o)}`;
}

async function fetchBlob(path: string): Promise<Blob | null> {
  try {
    const res = await fetch(path);
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** The app's share bridge sends files as PNG, so convert the JPEG first (same-origin, no taint). */
async function toPng(blob: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
  } catch {
    return null;
  }
}

async function shareFile(blob: Blob, name: string, text: string | undefined): Promise<OfferShareResult | null> {
  const bridge = (window as any).AndroidApp;
  if (typeof bridge?.shareImage === "function") {
    try {
      const png = await toPng(blob);
      if (png) {
        bridge.shareImage(await blobToBase64(png), text || "", name.replace(/\.jpe?g$/i, ".png"));
        return "shared";
      }
    } catch { /* fall through */ }
  }
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (typeof nav.share === "function") {
    const file = new File([blob], name, { type: blob.type || "image/jpeg" });
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share(text ? { files: [file], text } : { files: [file] });
        return "shared";
      } catch (err: any) {
        if (err?.name === "AbortError") return "cancelled";
      }
    }
  }
  return null;
}

/** Share sheet with the offer picture, text and link (WhatsApp, Instagram, …). */
export async function shareOffer(o: ComboOffer): Promise<OfferShareResult> {
  const text = offerShareText(o);
  const blob = await fetchBlob(o.image);
  if (blob) {
    const done = await shareFile(blob, `${o.slug}.jpg`, text);
    if (done) return done;
  }
  const nav = navigator as Navigator;
  if (typeof nav.share === "function") {
    try {
      await nav.share({ title: o.title, text });
      return "shared";
    } catch (err: any) {
      if (err?.name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch { /* ignore */ }
  if (blob) {
    download(blob, `${o.slug}.jpg`);
    return "downloaded";
  }
  return "failed";
}

/** The 9:16 story picture, straight into Instagram's story editor where the app can. */
export async function shareOfferToInstagramStory(o: ComboOffer): Promise<OfferShareResult> {
  const blob = await fetchBlob(o.storyImage);
  if (!blob) return "failed";
  const bridge = (window as any).AndroidApp;
  if (typeof bridge?.shareImageToInstagramStory === "function") {
    try {
      if (bridge.shareImageToInstagramStory(await blobToBase64(blob), offerLink(o))) return "shared";
    } catch { /* fall through */ }
  }
  // Instagram lists "Stories" in the share sheet; no text, so the picture stays clean.
  const done = await shareFile(blob, `${o.slug}-story.jpg`, undefined);
  if (done) return done;
  download(blob, `${o.slug}-story.jpg`);
  return "downloaded";
}
