// Draws the "Share Snap" image: soft blurred lights in the colours of the time of day, film grain,
// and a small glass "NOW SERVING · Rahul's dinner · Shirur Express · 9:47 PM" sticker.
// The lights are random, so no two snaps look the same.

const W = 1080;
const H = 1920;

type Slot = { meal: string; emoji: string; top: string; bottom: string; lights: string[] };

/** Morning, lunch, evening or night, from the hour the order was delivered. */
export function snapSlot(hour: number): Slot {
  if (hour >= 5 && hour < 11)
    return { meal: "breakfast", emoji: "☀️", top: "#4a3428", bottom: "#a8754d", lights: ["255,214,160", "255,235,200", "255,190,130"] };
  if (hour >= 11 && hour < 16)
    return { meal: "lunch", emoji: "🍱", top: "#3a4a48", bottom: "#8a9a8c", lights: ["255,250,235", "215,240,225", "255,228,175"] };
  if (hour >= 16 && hour < 19)
    return { meal: "evening treat", emoji: "🌇", top: "#3f2014", bottom: "#b0582a", lights: ["255,175,80", "255,130,70", "255,215,130"] };
  if (hour >= 19 && hour < 23)
    return { meal: "dinner", emoji: "🍽️", top: "#0d1224", bottom: "#2a1a10", lights: ["255,195,100", "130,165,255", "255,150,95"] };
  return { meal: "midnight cravings", emoji: "🌙", top: "#0b0f1e", bottom: "#1d1430", lights: ["255,195,100", "150,140,255", "255,150,95"] };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function softLight(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.55, `rgba(${rgb},${alpha * 0.55})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
  return t + "…";
}

export async function drawSnapCard(opts: { name: string; at: Date }): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const slot = snapSlot(opts.at.getHours());

  // Background colour of the time of day.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, slot.top);
  bg.addColorStop(1, slot.bottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Blurred lights, big and small, placed at random.
  ctx.globalCompositeOperation = "screen";
  const pick = () => slot.lights[Math.floor(Math.random() * slot.lights.length)];
  for (let i = 0; i < 26; i++)
    softLight(ctx, Math.random() * (W + 100) - 50, Math.random() * (H + 100) - 50, 60 + Math.random() * 150, pick(), 0.25 + Math.random() * 0.3);
  for (let i = 0; i < 40; i++)
    softLight(ctx, Math.random() * W, Math.random() * H, 10 + Math.random() * 18, pick(), 0.55);
  ctx.globalCompositeOperation = "source-over";

  // Soft dark edges.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);

  // Film grain.
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);

  // The sticker.
  const cw = 900, ch = 236, cx = (W - cw) / 2, cy = (H - ch) / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 24;
  roundRect(ctx, cx, cy, cw, ch, 46);
  ctx.fillStyle = "rgba(18,16,14,0.55)";
  ctx.fill();
  ctx.restore();
  roundRect(ctx, cx, cy, cw, ch, 46);
  ctx.strokeStyle = "rgba(255,255,255,0.2)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Logo tile.
  const lx = cx + 38, ly = cy + (ch - 140) / 2;
  roundRect(ctx, lx, ly, 140, 140, 30);
  ctx.fillStyle = "#fff";
  ctx.fill();
  const logo = await loadImage("/shirur-express-logo.png");
  if (logo) ctx.drawImage(logo, lx + 8, ly + 8, 124, 124);

  // Words.
  const tx = lx + 140 + 30, tw = cx + cw - 38 - tx;
  const font = "\"Outfit Variable\", Outfit, \"Inter Variable\", Inter, system-ui, sans-serif";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f0cf74";
  ctx.font = `500 24px ${font}`;
  (ctx as any).letterSpacing = "6px";
  ctx.fillText("NOW SERVING", tx, cy + 64);
  (ctx as any).letterSpacing = "0px";
  ctx.fillStyle = "#fff";
  ctx.font = `600 46px ${font}`;
  const who = opts.name ? `${opts.name}'s` : "My";
  ctx.fillText(fitText(ctx, `${who} ${slot.meal} ${slot.emoji}`, tw), tx, cy + 120);
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.font = `400 28px ${font}`;
  const time = opts.at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  ctx.fillText(`Shirur Express · ${time}`, tx, cy + 162);
  // Progress bar, like a music player.
  roundRect(ctx, tx, cy + 186, tw, 6, 3);
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fill();
  roundRect(ctx, tx, cy + 186, tw * 0.62, 6, 3);
  ctx.fillStyle = "#f0cf74";
  ctx.fill();

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't draw the snap"))), "image/jpeg", 0.92),
  );
}
