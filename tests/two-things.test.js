// Two products in one clip without a pause, for every two kinds of product the shop has: never one row.
import { expect, test } from "bun:test";
import { buildIndex, isLikeBrand, isProduct, saysOnly, tokens } from "../lib/catalog.js";
import { addLineRow } from "../lib/draft.js";
import { isMeasure, numbersIn, parseLine, unitOf } from "../lib/line.js";
import { draftLine } from "../lib/match.js";
import { describedIn, readSpoken } from "../lib/spoken.js";
import rows from "./fixtures/catalog.json";

const index = buildIndex(rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price })));
const KINDS = [["pen", "पेन"], ["pencil", "पेंसिल"], ["eraser", "इरेज़र"], ["rubber", "रबर"], ["sharpner", "शार्पनर"], ["copy", "कॉपी"], ["notebook", "नोटबुक"], ["pouch", "पाउच"], ["paper", "पेपर"], ["rim", "रिम"], ["register", "रजिस्टर"], ["refill", "रिफिल"], ["ink", "इंक"], ["glue", "ग्लू"], ["chalk", "चॉक"], ["envelope", "लिफाफा"], ["marker", "मार्कर"], ["scale", "स्केल"], ["file", "फाइल"]];
const COUNTS = [["10", "25 "], ["दस", "पच्चीस "], ["ten", "twenty-five "], ["das", "pachees "], ["10", "25"], ["10", "२५"], ["10", "20pcs "], ["ten", "five "]];
const RATES = ["", " rate 3", " रेट तीन रुपये", " 5 rupaye"];

test("a count before the second one starts another line", () => {
  const wrong = [];
  let said = 0;
  KINDS.forEach((first, a) => KINDS.forEach((second, b) => {
    if (a === b) return;
    // Every pair with half of the counts, and over all pairs every mix of count, script and rate.
    COUNTS.forEach(([one, two], c) => {
      if ((a + b + c) % 2) return;
      const heard = `${one} ${first[(a + c) % 2]} ${two}${second[(b + c) % 2]}${RATES[(a * 3 + b + c) % 4]}`;
      said += 1;
      const actions = readSpoken(heard, { index });
      if (actions.length === 1 && actions[0].type === "line") wrong.push(heard);
    });
  }));
  expect(said).toBeGreaterThan(1300);
  expect(wrong).toEqual([]);
}, 60000);

// Typed, or added from the Heard list, such a line stays one row. It asks, and is sure only for an item whose own name has the
// number right before that word, or has it as its code.
const BRANDS = ["doms", "natraj", "apsara", "camlin", "cello", "reynolds", "linc", "classmate", "luxor", "sangam", "shivalal", "flair", "kangaro", "डोम्स", "नटराज", "सेलो", "क्लासमेट"];
const hasTogether = (name, count, word) => {
  const toks = tokens(name);
  return toks.some((t, i) => parseInt(t.word) === count && toks[i + 1] && saysOnly(tokens(word), [toks[i + 1]]));
};

test("a brand counts as a product, and no line with a count in between is sure", () => {
  const wrong = [];
  let said = 0;
  const check = (heard, count, second) => {
    said += 1;
    const [row] = addLineRow(index, [], heard, "k");
    if (row.status === "sure" && !hasTogether(row.name, count, second)) wrong.push([heard, row.name]);
    const actions = readSpoken(heard, { index });
    if (actions.length === 1 && actions[0].type === "line" && row.status !== "sure") wrong.push([heard, "one row"]);
  };
  BRANDS.forEach((brand, a) => KINDS.forEach((kind, b) => {
    const [count, two] = [[25, "25 "], [25, "पच्चीस "], [25, "twenty-five "], [25, "25"], [100, "100 "], [5, "paanch "]][(a + b) % 6];
    check(`10 ${brand} ${two}${kind[b % 2]}`, count, kind[b % 2]);
    check(`10 ${kind[a % 2]} ${two}${brand} rate 3`, count, brand);
  }));
  expect(wrong).toEqual([]);
  expect(said).toBeGreaterThan(600);
}, 60000);

test("nor after any other word the catalogue knows, when an item has all of it", () => {
  const wrong = [];
  const seen = new Set();
  for (const { item, toks } of index.entries) {
    const product = toks.findLast((t) => isProduct(index, t));
    const words = toks.filter((t) => !t.num && t !== product && t.word.length > 2 && !isProduct(index, t) && !isLikeBrand(t));
    if (!product || !words.length) continue;
    for (const [n] of item.name.matchAll(/(?<![\d.])[1-9]\d?(?![\d.])/g)) {
      const { word } = words[seen.size % words.length];
      const [first, second] = seen.size % 4 ? [word, product.word] : [product.word, word];
      const heard = `10 ${first} ${n} ${second}`;
      // "10 pack 65 brush" is ten packets, "one" is a number, a colour is no thing and "12 inch" is a size.
      if (seen.has(heard) || parseLine(heard).unit || numbersIn(first).length || describedIn(word).length || isMeasure(second)) continue;
      seen.add(heard);
      const row = draftLine(index, heard);
      if (row.status === "sure" && !hasTogether(row.name, Number(n), second)) wrong.push([heard, row.name]);
    }
  }
  expect(wrong).toEqual([]);
  expect(seen.size).toBeGreaterThan(900);
}, 60000);

test("nor when some item of the brand has the number as its price, size or count", () => {
  const wrong = [];
  let said = 0;
  for (const { item, toks } of index.entries) {
    const brand = toks.find((t) => !t.num && isLikeBrand(t));
    const product = toks.find((t) => t !== brand && isProduct(index, t));
    if (!brand || !product) continue;
    for (const n of new Set((item.name.match(/(?<![\d.])[1-9]\d*(?![\d.])/g) ?? []).map(Number))) {
      const isPrice = new RegExp(`(?<!\\d)${n}\\s*(?:/-|\\+|@)|(?:mrp|rs|@)[\\s.]*${n}(?!\\d)`, "i").test(item.name);
      if (n >= 100 && n % 50 && !isPrice) continue; // a code
      const heard = `10 ${brand.word} ${n} ${product.word}`;
      said += 1;
      const row = draftLine(index, heard);
      if (row.status === "sure" && !hasTogether(row.name, n, product.word)) wrong.push([heard, row.name]);
    }
  }
  expect(wrong).toEqual([]);
  expect(said).toBeGreaterThan(700);
}, 60000);

test("ek after a price counts the next thing, just as 1 does", () => {
  const wrong = [];
  let said = 0;
  const AMOUNTS = ["3 rupaye", "rate 3", "तीन रुपये", "3 rupaye ka"];
  // What each way of saying it becomes, without the word itself.
  const reading = (heard) => {
    const [row] = addLineRow(index, [], heard, "k");
    const parts = readSpoken(heard, { index }).map(({ type, text }) => (type === "line" ? [parseLine(text).qty, parseLine(text).rate, draftLine(index, text).status] : [type]));
    return [row.status, row.item_id, row.qty, row.unit_price, ...parts].join();
  };
  index.entries.forEach(({ item, toks }, i) => {
    const product = toks.findLast((t) => isProduct(index, t));
    const others = toks.filter((t) => t !== product && !t.num && !unitOf(t.word)).slice(0, 2).map((t) => t.word);
    if (!product || !others.length || i % 24) return;
    // An item has every word that is said, so nothing but the count shows that these are two.
    const line = (one) => `10 ${product.word} ${AMOUNTS[(i / 24) % 4]} ${one} ${["", "packet ", "piece "][(i / 24) % 3]}${others.join(" ")}`;
    const [ek, one] = [line(i % 48 ? "ek" : "एक"), line("1")].map(reading);
    said += 1;
    if (ek !== one) wrong.push([line("ek"), ek, one]);
    if (ek.startsWith("sure")) wrong.push([line("ek"), "sure", item.name]);
  });
  expect(wrong).toEqual([]);
  expect(said).toBeGreaterThan(80);
}, 60000);
