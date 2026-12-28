// Pack sizes, "found and not found" contradictions, and the one-time review of a proposal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchOils, sortOils } from "../cooking-oil";
import { parseSize, sizeUnclear } from "../size";
import { runShopkeeper, type Content } from "../shopkeeper";
import type { GroceryProduct } from "@shared/schema";

const P = (id: string, name: string, price: string) =>
  ({ id, name, price, mrp: price, weight: "Piece", brand: null, providerId: "g", inStock: true } as unknown as GroceryProduct);
const SUGAR = P("sugar", "Sugar 1kg", "70");
const TIN = P("tin", "Fortune Soyabean Oil", "3275");
const OIL = P("oil1", "Radhuni Palm Oil 1l", "150");
const MAGGI = P("maggi", "Maggi 300gm", "60");
const BISCUIT = P("jim", "Jimjam Biscuits 57 gm", "10");
const CUPPA = P("cuppa", "Maggi Masala Cuppa", "55");
const CUBES = P("cubes", "Maggi Magic Cubes 40gm", "33");
const ALL = [CUPPA, CUBES, SUGAR, TIN, OIL, MAGGI, BISCUIT];

const item = (product_id: string, asked_for: string, requested_size = "", quantity = 1, alternative_for = "") =>
  ({ product_id, asked_for, requested_size, quantity, alternative_for });
const propose = (args: any) => ({ name: "propose_cart", args: { kind: "items", language: "en", not_found: [], ...args } });
const search = (query: string) => ({ name: "search_products", args: { query } });

/** Options shown, per group. */
const options = (r: { groups: { title: string | null; products: GroceryProduct[] }[] }) => r.groups.map((g) => [g.title, g.products.map((p) => p.id)]);

/** Runs scripted model turns; each turn is a list of function calls. Returns the result and what the model was sent. */
async function run(text: string, turns: any[][], results: Record<string, GroceryProduct[]>) {
  const sent: Content[][] = [];
  const result = await runShopkeeper("g", [{ role: "user", parts: [{ text }] }], {
    callModel: async (c) => {
      sent.push(c.slice());
      const calls = turns.shift();
      assert.ok(calls, "the model was called more often than expected");
      return { candidates: [{ content: { role: "model", parts: calls.map((functionCall) => ({ functionCall })) } }] };
    },
    search: async (_p, q) => results[q] || [],
    loadProducts: async (_p, ids) => new Map(ALL.filter((p) => ids.includes(p.id)).map((p) => [p.id, p])),
  });
  const last = sent[sent.length - 1];
  return { result, rounds: sent.length, feedback: JSON.stringify(last[last.length - 1]) };
}

test("sizes are read from names and words; Piece and Rs10 are not sizes", () => {
  assert.equal(parseSize("Fortune Mustard Oil 1l"), 1000);
  assert.equal(parseSize("Madhur Sugar 1 kg"), 1000);
  assert.equal(parseSize("१ किलो"), 1000);
  assert.equal(parseSize("1/2 kg"), 500);
  assert.equal(parseSize("Maggi 300gm"), 300);
  for (const s of ["Piece", "Bourn Vita Biscuit Rs10", "Fortune Soyabean Oil", "", null]) assert.equal(parseSize(s), null);
});

test("a size is unclear when missing or far off, not when packs add up", () => {
  const p = (name: string) => ({ name, weight: "Piece" });
  assert.equal(sizeUnclear("1 litre", p("Fortune Soyabean Oil"), 1), true);
  assert.equal(sizeUnclear("1 litre", p("Soyabean Oil 15l"), 1), true);
  assert.equal(sizeUnclear("1 litre", p("Groundnut Oil 870gm"), 1), false);
  assert.equal(sizeUnclear("1 kg", p("Sugar 500g"), 2), false);
  assert.equal(sizeUnclear("1 kg", p("Sugar 1kg"), 3), false);
  assert.equal(sizeUnclear("", p("Fortune Soyabean Oil"), 1), false);
});

test("oil: the model is asked to look for the right size and then picks it", async () => {
  const { result, feedback } = await run("ek litre oil", [
    [search("oil")],
    [propose({ requested: ["oil"], items: [item("tin", "oil", "1 litre")] })],
    [search("1 litre oil")],
    [propose({ requested: ["oil"], items: [item("oil1", "oil", "1 litre")] })],
  ], { oil: [TIN], "1 litre oil": [OIL] });
  assert.deepEqual(result.items.map((i) => [i.product.id, i.sizeCheck]), [["oil1", false]]);
  assert.match(feedback, /Radhuni/);
});

test("oil: if no size can be confirmed the reply says to check it", async () => {
  const tin = propose({ requested: ["oil", "sugar"], items: [item("sugar", "sugar", "1 kg"), item("tin", "oil", "1 litre")] });
  const { result } = await run("1 kg sugar and 1 litre oil", [[search("oil"), search("sugar")], [tin], [tin]], { oil: [TIN], sugar: [SUGAR] });
  assert.equal(result.items.find((i) => i.product.id === "tin")!.sizeCheck, true);
  assert.match(result.reply, /Fortune Soyabean Oil \(₹3275\): please check the size/);
  assert.match(result.reply, /options: Sugar 1kg/);
  assert.ok(!result.reply.includes("3345") && !result.reply.includes("Total"));
});

test("an item that is offered is never also called not available", async () => {
  const { result, rounds } = await run("1 packet biscuits and saffron", [
    [search("biscuits"), search("saffron")],
    [propose({ requested: ["biscuits", "saffron"], items: [item("jim", "biscuits")], not_found: ["biscuits", "saffron"] })],
  ], { biscuits: [BISCUIT] });
  assert.equal(rounds, 2, "nothing to correct, so no extra round");
  assert.deepEqual(result.notFound, ["saffron"]);
});

test("a missing brand stays reported when only another product is offered", async () => {
  const { result } = await run("basmati rice", [
    [search("maggi")],
    [propose({ requested: ["basmati rice"], items: [item("maggi", "maggi")], not_found: ["basmati rice"] })],
  ], { maggi: [MAGGI] });
  assert.deepEqual(result.notFound, ["basmati rice"]);
});

test("a forgotten item is sent back once and then included", async () => {
  const { result, feedback } = await run("sugar and 2 maggi", [
    [search("sugar"), search("maggi")],
    [propose({ requested: ["sugar", "maggi"], items: [item("sugar", "sugar")] })],
    [propose({ requested: ["sugar", "maggi"], items: [item("sugar", "sugar"), item("maggi", "maggi", "", 2)] })],
  ], { sugar: [SUGAR], maggi: [MAGGI] });
  assert.match(feedback, /maggi.*was requested/);
  assert.deepEqual(result.items.map((i) => [i.product.id, i.quantity]), [["sugar", 1], ["maggi", 2]]);
});

test("'not found' is checked with our own search, and those products may then be used", async () => {
  const { result } = await run("maggi", [
    [search("मॅगी")],
    [propose({ requested: ["maggi"], items: [], not_found: ["maggi"] })],
    [propose({ requested: ["maggi"], items: [item("maggi", "maggi")] })],
  ], { maggi: [MAGGI] });
  assert.deepEqual(result.items.map((i) => i.product.id), ["maggi"]);
  assert.deepEqual(result.notFound, []);
});

test("a proposal made before reading the search results is not used", async () => {
  const { result } = await run("maggi", [
    [search("maggi"), propose({ requested: ["maggi"], items: [], not_found: ["maggi"] })],
    [propose({ requested: ["maggi"], items: [item("maggi", "maggi")] })],
  ], { maggi: [MAGGI] });
  assert.equal(result.items.length, 1);
});

test("the review happens once, so a stubborn answer still finishes", async () => {
  const bad = propose({ requested: ["sugar", "maggi"], items: [item("sugar", "sugar")] });
  const { result, rounds } = await run("sugar and maggi", [[search("sugar")], [bad], [bad]], { sugar: [SUGAR] });
  assert.equal(rounds, 3);
  assert.deepEqual(result.items.map((i) => i.product.id), ["sugar"]);
});

test("asking for maggi lists every Maggi product", async () => {
  const { result } = await run("मॅगी मिळेल का मॅगी", [
    [search("maggi")],
    [propose({ kind: "clarify", clarify_item: "मॅगी", language: "mr", requested: ["मॅगी"], items: [item("maggi", "मॅगी")] })],
  ], { maggi: [MAGGI, CUPPA, CUBES] });
  assert.deepEqual(result.items.map((i) => i.product.id), ["maggi"]);
  assert.deepEqual(options(result), [["मॅगी", ["maggi", "cuppa", "cubes"]]]);
  assert.match(result.reply, /खाली आणखी पर्याय आहेत/);
  assert.ok(!result.reply.includes("कोणत्या प्रकारचं"));
});

test("each item has its own options, re-checked in the database, with no product twice", async () => {
  const soldOut = P("old", "Maggi Old Pack", "10"); // found by search, gone from the database
  const { result } = await run("sugar and maggi", [
    [search("sugar"), search("maggi")],
    [propose({ requested: ["sugar", "maggi"], items: [item("sugar", "sugar"), item("maggi", "maggi")] })],
  ], { sugar: [SUGAR, BISCUIT], maggi: [soldOut, MAGGI, CUPPA, SUGAR] });
  assert.deepEqual(options(result), [["sugar", ["sugar", "jim"]], ["maggi", ["maggi", "cuppa"]]]);
});

test("off-topic replies carry no options", async () => {
  const { result } = await run("cricket", [[search("maggi")], [propose({ kind: "off_topic", requested: [], items: [] })]], { maggi: [MAGGI] });
  assert.deepEqual(result.groups, []);
});

test("when the reply asks which oil, the oils are shown to pick from", async () => {
  const { result } = await run("sugar and oil", [
    [search("sugar"), search("oil")],
    [propose({ kind: "clarify", clarify_item: "oil", requested: ["sugar", "oil"], items: [item("sugar", "sugar")] })],
  ], { sugar: [SUGAR], oil: [TIN, OIL] });
  assert.deepEqual(options(result), [["sugar", ["sugar"]], ["oil", ["tin", "oil1"]]]);
  assert.match(result.reply, /Which type of oil/);
});

test("oil requests use the cooking oil shelf; hair oil and crayons do not", () => {
  const shelf = [TIN, OIL, P("gs", "Gemini Soya 840gm", "206"), P("sun", "Fortune Sun Lite 15l", "3500"), P("m", "Fortune Mustard Oil 1l", "300")];
  const ids = (q: string) => matchOils(shelf, q).map((p) => p.id);
  for (const q of ["tel", "oil", "1 litre tel", "cooking oil 1l", "तेल", "१ लिटर तेल", "khanyache tel"]) assert.equal(ids(q).length, 5, q);
  assert.deepEqual(ids("soyabean oil 1 litre"), ["tin", "gs"]);
  assert.deepEqual(ids("sunflower tel"), ["sun"]);
  assert.deepEqual(ids("fortune mustard oil"), ["m"]);
  for (const q of ["hair oil", "coconut oil", "baby oil", "oil pastels", "sugar", "hotel"]) assert.deepEqual(ids(q), [], q);
});

test("oils are listed nearest to the asked size, about a litre by default, unknown sizes last", () => {
  const big = P("big", "Groundnut Oil 5ltr", "1420");
  const small = P("small", "Mustard Oil 250ml", "53");
  assert.deepEqual(sortOils([TIN, big, small, OIL], "tel").map((p) => p.id), ["oil1", "small", "big", "tin"]);
  assert.equal(sortOils([TIN, OIL, big], "5 litre oil")[0].id, "big");
});

test("a costly first choice is sent back once when no size was given", async () => {
  const tin = propose({ requested: ["oil"], items: [item("tin", "oil")] });
  const { result, feedback } = await run("oil", [[search("oil")], [tin], [tin]], { oil: [TIN, OIL] });
  assert.match(feedback, /costs 3275 rupees/);
  assert.deepEqual(options(result), [["oil", ["tin", "oil1"]]]);
});

test("all options are shown, past what the model sees, and cheap oil is not called an alternative", async () => {
  const many = Array.from({ length: 17 }, (_, i) => P(`m${i}`, `Maggi ${i}`, "10"));
  ALL.push(...many);
  const { result } = await run("maggi", [[search("maggi")], [propose({ requested: ["maggi"], items: [item("m3", "maggi", "", 2)] })]], { maggi: many });
  assert.equal(result.groups[0].products.length, 17);
  assert.equal(result.groups[0].products[0].id, "m3");
  const oil = await run("ek litre tel", [[search("tel")], [propose({ requested: ["tel"], items: [item("oil1", "tel", "1 litre", 1, "tel")] })]], { tel: [OIL] });
  assert.equal(oil.result.items[0].alternativeFor, null);
});
