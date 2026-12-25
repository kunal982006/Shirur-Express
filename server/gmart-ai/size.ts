// Pack sizes: read from what the customer asked and from product names, so a 15 litre tin with
// no size in its name is never quietly offered for "1 litre oil". Grams and millilitres are
// compared as equals (oil is often sold as "870gm" for a litre).

const UNITS: [RegExp, number][] = [
  [/^(kgs?|kilos?|kilograms?|किलो|किग्रा|केजी)$/, 1000],
  [/^(g|gms?|gr|grams?|ग्रॅम|ग्राम|ग्रा)$/, 1],
  [/^(l|lt|ltrs?|litres?|liters?|लिटर|लीटर)$/, 1000],
  [/^(ml|mls|मिली|एमएल)$/, 1],
];

/** First size in the text, in grams or millilitres; null when there is none ("Piece", "Rs10"). */
export function parseSize(text: unknown): number | null {
  if (typeof text !== "string") return null;
  const t = text.toLowerCase().replace(/[\u0966-\u096f]/g, (d) => String(d.charCodeAt(0) - 0x966));
  const re = /(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*([a-z]+|[\u0900-\u097f]+)/g;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const unit = UNITS.find(([u]) => u.test(m![3]));
    const n = Number(m[1]) / (m[2] ? Number(m[2]) : 1);
    if (unit && Number.isFinite(n) && n > 0) return n * unit[1];
  }
  return null;
}

/** A product's size: its weight field when that is a real size (many say "Piece"), else its name. */
export const productSize = (p: { name: string; weight: string | null }) => parseSize(p.weight) ?? parseSize(p.name);

/**
 * True when the customer asked for a size and this product (alone or times quantity) is not
 * close to it, or does not say its size.
 */
export function sizeUnclear(asked: unknown, product: { name: string; weight: string | null }, quantity: number): boolean {
  const want = parseSize(asked);
  if (want === null) return false;
  const have = productSize(product);
  if (have === null) return true;
  const close = (x: number) => x >= want * 0.65 && x <= want * 1.5;
  return !close(have) && !close(have * quantity);
}

/** From this price (rupees), a product is not suggested first unless the customer gave its size. */
export const ASK_FIRST_PRICE = 500;

/** True for a costly product when the customer gave no size: "tel" must not lead with a ₹3275 tin. */
export const costlyGuess = (asked: unknown, product: { price: string }) =>
  parseSize(asked) === null && Number(product.price) >= ASK_FIRST_PRICE;
