// What a person's pick does to a line and what is remembered of it, on every item of the shop's list and not on examples.
import { expect, test } from "bun:test";
import { aliasKey, buildIndex, saysOnly, tokens } from "../lib/catalog.js";
import { isMeasure, numbersInDigits, parseLine } from "../lib/line.js";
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

test("never with one word swapped for another the catalogue knows", () => {
  // Hindi colours and sizes say nothing where the name has none: "doms pencil lal wali".
  const HINDI = /^(?:lal|neel[ai]|kal[ai]|har[ai]|peel[ai]|safed|gulabi|bad[aie]|ch?hot[aie]|mot[aie]|patl[aie])$/;
  const words = [...index.vocab.values()].map(({ tok }) => tok.word).filter((word) => /^[a-z]{4,}$/.test(word) && !HINDI.test(word)).filter((_, i, all) => i % Math.floor(all.length / 400) === 0);
  const wrong = [];
  let said = 0;
  items.forEach((item, i) => {
    const name = item.name.split(" ").slice(0, 3);
    for (let k = 0; k < 3; k++) {
      const at = (i + k) % name.length;
      const other = words[(i * 7 + k * 131) % words.length];
      // The same word in another spelling is no swap.
      if (!/[a-z]{3}/i.test(name[at]) || saysOnly(tokens(other), tokens(item.name))) continue;
      const heard = `10 ${name.with(at, other).join(" ")}`;
      // "10 rolls cello tape" is a quantity, and "ganpati 17x27 inch" the 17x27 one.
      if (parseLine(heard).unit || ["number", "walle"].includes(other) || (isMeasure(other) && /\d$/.test(name[at - 1]))) continue;
      said += 1;
      if (kept(heard, item)) wrong.push([heard, item.name]);
    }
  });
  expect(said).toBeGreaterThan(9000);
  expect(wrong).toEqual([]);
}, 60000);

test("never with another letter in a code", () => {
  const wrong = [];
  let said = 0;
  const HINDI = { a: "ए", b: "बी", c: "सी", x: "एक्स", y: "वाई" };
  for (const item of items) {
    for (const { 0: code, index: at } of item.name.matchAll(/(?<![\p{L}\d])(?:[a-z]{1,3}-?\d+|\d+[a-z])(?![\p{L}\d])/giu)) {
      const letters = code.match(/[a-z]+/i)[0];
      if (/^(?:no|rs|mrp|pg|m|g|x)$/i.test(letters)) continue; // "No5", a price, a size
      const other = ["a", "b", "c", "x", "y"].find((letter) => !item.name.toLowerCase().includes(letter + code.match(/\d+/)[0]) && !item.name.toLowerCase().includes(code.match(/\d+/)[0] + letter) && letter !== letters.toLowerCase());
      if (!other) continue;
      const number = code.match(/\d+/)[0];
      for (const wrongCode of [code.replace(letters, other), `${other} ${number}`, `${HINDI[other]}${number}`]) {
        const heard = `10 ${item.name.slice(0, at)}${wrongCode}${item.name.slice(at + code.length)}`;
        said += 1;
        if (kept(heard, item)) wrong.push([heard, item.name]);
      }
    }
  }
  expect(wrong).toEqual([]);
  expect(said).toBeGreaterThan(900);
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
