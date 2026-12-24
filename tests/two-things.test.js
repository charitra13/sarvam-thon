// Two products in one clip without a pause, for every two kinds of product the shop has: never one row.
import { expect, test } from "bun:test";
import { buildIndex } from "../lib/catalog.js";
import { readSpoken } from "../lib/spoken.js";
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
