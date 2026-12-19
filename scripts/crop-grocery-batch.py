"""Cut a 5x5 AI product sheet into single grocery photos.

usage: python scripts/crop-grocery-batch.py <sheet.png> <batch number> [skip numbers, e.g. 20,7]

Finds each product as a blob on the white background, places it by its centre in the 5x5
grid (1 = top-left), squares it on white and saves it to client/public/grocery under the
product's name (replacing its name card). server/data/grocery-catalog.json is updated; run
"Check new stock list" -> "Apply to app" in admin afterwards.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sheet, batch = sys.argv[1], int(sys.argv[2])
skip = {int(x) for x in sys.argv[3].split(",")} if len(sys.argv) > 3 and sys.argv[3] else set()
batches = json.load(open(f"{ROOT}/scripts/grocery-photo-batches.json"))
items = {x["n"]: x for x in batches[batch - 1]}
catalog_path = f"{ROOT}/server/data/grocery-catalog.json"
catalog = json.load(open(catalog_path))

im = Image.open(sheet).convert("RGB")
W, H = im.size
a = np.asarray(im).astype(int)
mask = np.abs(a - 255).sum(2) > 24
# Gemini's sparkle watermark sits near the bottom-right corner: paint small, pale
# marks there white before anything is cut (a product that reaches the corner is kept).
raw_lab, raw_n = ndimage.label(mask)
for sl, k in zip(ndimage.find_objects(raw_lab), range(1, raw_n + 1)):
    ys, xs = sl
    if xs.start > W * 0.88 and ys.start > H * 0.88 and (xs.stop - xs.start) < W * 0.06 and (ys.stop - ys.start) < H * 0.06:
        part = raw_lab[sl] == k
        if a[sl][part].mean() > 170:  # pale grey sparkle, not a coloured product
            a[sl][part] = 255
            mask[sl][part] = False
im = Image.fromarray(a.astype("uint8"))
mask = ndimage.binary_closing(mask, iterations=6)
mask = ndimage.binary_fill_holes(mask)
lab, n = ndimage.label(mask)
cells = {}
for sl, k in zip(ndimage.find_objects(lab), range(1, n + 1)):
    ys, xs = sl
    area = (lab[sl] == k).sum()
    if area < W * H * 0.002:
        continue
    # Gemini's small sparkle watermark in the bottom-right corner is not a product.
    if xs.start > W * 0.9 and ys.start > H * 0.9 and area < W * H * 0.004:
        continue
    cy, cx = (ys.start + ys.stop) / 2, (xs.start + xs.stop) / 2
    pos = int(cy // (H / 5)) * 5 + int(cx // (W / 5)) + 1
    box = cells.get(pos)
    # several pieces in one cell (e.g. two coconut halves) -> one box around them
    cells[pos] = (min(box[0], xs.start), min(box[1], ys.start), max(box[2], xs.stop), max(box[3], ys.stop)) if box else (xs.start, ys.start, xs.stop, ys.stop)

done, missing = [], []
for pos in range(1, 26):
    if pos in skip or pos not in items:
        continue
    if pos not in cells:
        missing.append(pos); continue
    x0, y0, x1, y1 = cells[pos]
    crop = im.crop((max(0, x0 - 4), max(0, y0 - 4), min(W, x1 + 4), min(H, y1 + 4)))
    side = int(max(crop.size) * 1.14)
    sq = Image.new("RGB", (side, side), "white")
    sq.paste(crop, ((side - crop.width) // 2, (side - crop.height) // 2))
    sq = sq.resize((600, 600), Image.LANCZOS)
    entry = catalog[items[pos]["idx"]]
    old = entry.get("image") or ""
    new = old[5:] if old.startswith("card-") else (old or f"photo-{items[pos]['idx']}.webp")
    sq.save(f"{ROOT}/client/public/grocery/{new}", "WEBP", quality=82, method=6)
    if old.startswith("card-") and os.path.exists(f"{ROOT}/client/public/grocery/{old}"):
        os.remove(f"{ROOT}/client/public/grocery/{old}")
    entry["image"], entry["imageUrl"] = new, None
    done.append(pos)

json.dump(catalog, open(catalog_path, "w"), ensure_ascii=False, indent=0)
print("saved", len(done), "| skipped", sorted(skip), "| not found", missing)
