// What a person's pick does to a line and what is remembered of it, on every item of the shop's list and not on examples.
import { expect, test } from "bun:test";
import { aliasKey, buildIndex } from "../lib/catalog.js";
import { numbersInDigits, parseLine } from "../lib/line.js";
import { chooseItem, draftLine, rememberedName } from "../lib/match.js";
import rows from "./fixtures/catalog.json";

const items = rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name: name.replace(/\s+/g, " ").trim(), category, unit, sell_price }));
const index = buildIndex(items);
const WORDS = "zero ek do teen char paanch chhah saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees ikkis bais teis chaubis pachis chhabbis sattais atthais untis tees ikattis battis taintis chauntis paintis chhattis saintis adtis untalis chalis".split(" ");
const BRANDS = { Doms: "doms", Natraj: "natraj", Apsara: "apsara", Camlin: "camlin", Cello: "cello", Reynolds: "reynolds", Linc: "linc", Classmate: "classmate", Luxor: "luxor", नटराज: "natraj", क्लासमेट: "classmate", डोम्स: "doms" };
const kept = (heard, item) => rememberedName(index, { heard, item_id: item.id }) !== null;

test("never with any number of the name changed", () => {
  const wrong = [];
  let said = 0;
  for (const item of items) {
    for (const { 0: text, index: at } of item.name.matchAll(/\d+/g)) {
      const rest = (number) => `10 ${item.name.slice(0, at)}${number}${item.name.slice(at + text.length)}`;
      const other = Number(text) + 1;
      for (const heard of [rest(other), ...(other <= 40 ? [rest(` ${WORDS[other]} `)] : [])]) {
        if (parseLine(heard).rate === other) continue; // "@226" is the line's own rate
        said += 1;
        if (kept(heard, item)) wrong.push([heard, item.name]);
      }
    }
  }
  expect(said).toBeGreaterThan(6000);
  expect(wrong).toEqual([]);
}, 60000);

test("never with another brand", () => {
  const wrong = [];
  let said = 0;
  for (const item of items) {
    const brand = /\b(?:doms|natraj|elkos|shivalal|apsara|linc|camlin|cello|reynolds|pentel|paras|hauser|flair|sangam|unomax|chawla|premier|luxor|montex|kangaro|rorito|classmate|fevicol|ganpati|goldex)\b/i.exec(item.name)?.[0];
    if (!brand) continue;
    for (const [other, inLatin] of Object.entries(BRANDS)) {
      const heard = `10 ${item.name.replace(brand, other)}`;
      if (item.name.toLowerCase().includes(inLatin)) continue;
      said += 1;
      if (kept(heard, item)) wrong.push([heard, item.name]);
    }
  }
  expect(said).toBeGreaterThan(4000);
  expect(wrong).toEqual([]);
}, 60000);

test("never with another colour or size word", () => {
  const LOOKS = { red: "lal लाल", blue: "neela नीली", black: "kala काला", green: "hara हरी", yellow: "peela पीला", white: "safed सफेद", pink: "gulabi गुलाबी", orange: "ऑरेंज", brown: "ब्राउन", purple: "पर्पल", big: "bada बड़ी", small: "chhota छोटी", mota: "मोटा", patla: "पतली" };
  const words = Object.entries(LOOKS).map(([look, others]) => [look, ...others.split(" ")]);
  const wrong = [];
  let said = 0;
  for (const item of items) {
    const looks = words.filter((same) => same.some((word) => new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "iu").test(item.name)));
    for (const [look] of looks) {
      for (const other of words.filter((same) => !looks.includes(same)).flat()) {
        const heard = `10 ${item.name.replace(new RegExp(`(?<!\\p{L})${look}(?!\\p{L})`, "iu"), other)}`;
        if (heard === `10 ${item.name}`) continue; // it says "kala"
        said += 1;
        if (kept(heard, item)) wrong.push([heard, item.name]);
      }
    }
  }
  expect(said).toBeGreaterThan(3000);
  expect(wrong).toEqual([]);
}, 60000);

test("a number of the item's own name is never its quantity, and a quantity before the whole name is", () => {
  const wrong = [];
  let said = 0;
  const quantity = (heard, item) => {
    const row = draftLine(index, heard);
    return row.item_id === item.id ? row.qty : chooseItem(row, item).qty;
  };
  for (const item of items) {
    if (!/\d{3}/.test(item.name)) continue;
    if (quantity(`10 ${item.name}`, item) !== 10) wrong.push([item.name, "10"]);
    for (const { 0: number, index: at } of item.name.matchAll(/(?<![\d.])[1-9]\d{2,}(?![\d.]*\d)/g)) {
      const heard = `${number} ${item.name.slice(0, at)} ${item.name.slice(at + number.length)}`;
      if (parseLine(heard).unit) continue; // "102 Pkt Notebook" is 102 packets
      said += 1;
      if (quantity(heard, item) !== null) wrong.push([heard, item.name]);
    }
  }
  expect(said).toBeGreaterThan(1200);
  expect(wrong).toEqual([]);
}, 60000);

test("a stored pick never makes one sure row of two items", () => {
  const wrong = [];
  const some = items.filter((_, i) => i % 13 === 0);
  for (let i = 0; i < 300; i++) {
    const [first, second] = [some[i], some[(i * 7 + 3) % some.length]];
    for (const heard of [`10 ${first.name} ${second.name}`, `10 ${first.name} 20 ${second.name}`, `ten ${first.name} twenty ${second.name}`, `das ${first.name} bees pcs ${second.name}`]) {
      // As if it had been stored, whatever `rememberedName` says.
      const { name, printed_price } = parseLine(heard);
      const alias = aliasKey(`${numbersInDigits(name)}${printed_price === null ? "" : ` ${printed_price}/-`}`);
      for (const { id } of [first, second]) {
        if (rememberedName(index, { heard, item_id: id }) !== null) wrong.push([heard, id, "stored"]);
        if (draftLine({ ...index, aliases: new Map([[alias, new Set([id])]]) }, heard).status === "sure") wrong.push([heard, id]);
      }
    }
  }
  expect(wrong).toEqual([]);
}, 60000);
