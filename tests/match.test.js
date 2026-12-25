// Finding the items a spoken or typed description could mean.
// tests/fixtures/catalog.json is the full 3,950-item shop catalog (ids, names, units, list prices; no cost or stock).
import { describe, expect, test } from "bun:test";
import { aliasKey, aliasLearnable, buildIndex, findCandidates, isOneItem, isWholeName, kindSet, lookalikes, saysOnly, startsWithCode, tokens } from "../lib/catalog.js";
import rows from "./fixtures/catalog.json";

const items = rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price }));
const index = buildIndex(items);
const ids = (description) => findCandidates(index, description).candidates.map((c) => c.item.id);

describe("candidate retrieval", () => {
  test("exact English names find their item first", () => {
    expect(ids("Doms Fusion Pencil")[0]).toBe(1750);
    expect(ids("DOMS INXTRA BALLPEN")[0]).toBe(2662);
  });

  test("Hindi and transliterated names find the same items", () => {
    expect(ids("पेन डोम्स इनक्स्ट्रा")).toEqual(expect.arrayContaining([2662, 3999, 2663]));
    expect(ids("कॉपी शिवालाल 25/-")[0]).toBe(2050);
    expect(ids("डोम्स ट्रायंगल रबर")).toEqual(expect.arrayContaining([1438, 1439]));
    expect(ids("नटराज पेंसिल")).toContain(1896);
  });

  test("pack variants are never hidden behind each other", () => {
    expect(ids("Elkos Signy Pen")).toEqual(expect.arrayContaining([2766, 3997]));
    expect(ids("Doms Triangle Eraser")).toEqual(expect.arrayContaining([1438, 1439]));
  });

  test("lists stay bounded", () => {
    for (const d of ["pen", "Shivalal copy", "Doms", "नटराज"]) expect(ids(d).length).toBeLessThanOrEqual(12);
  });

  test("unresolvable shorthand is marked weak instead of forced", () => {
    expect(findCandidates(index, "जिस पत्ती फोर्ट 20").weak).toBe(true);
    expect(findCandidates(index, "PFKKO").weak).toBe(true);
    expect(findCandidates(index, "—").candidates).toEqual([]);
  });

  test("lookalikes: same name, pcs vs pkt, and number-only descriptions", () => {
    expect(lookalikes(index, 2766, ids("Elkos Signy Pen"), "Elkos Signy Pen")).toContain(3997);
    expect(lookalikes(index, 3999, ids("पेन डोम्स इनक्स्ट्रा"), "पेन डोम्स इनक्स्ट्रा")).toContain(2662);
    expect(lookalikes(index, 1896, ids("Natraj 621"), "Natraj 621")).toEqual(expect.arrayContaining([1898, 1454]));
    // The slip's "25/-" tells the 25/- copy apart from the 12/- copy.
    expect(lookalikes(index, 2050, ids("कॉपी शिवालाल 25/-"), "कॉपी शिवालाल 25/-")).not.toContain(2048);
    expect(lookalikes(index, 1750, ids("Doms Fusion Pencil"), "Doms Fusion Pencil")).toEqual([]);
  });

  test("aliases: only specific names are learnable, and a confirmed one leads the list", () => {
    expect(aliasLearnable(aliasKey("पेन"))).toBe(false);
    expect(aliasLearnable(aliasKey("pen 20"))).toBe(false);
    expect(aliasLearnable(aliasKey("पोसम डोम ब्लन"))).toBe(true);
    const learned = buildIndex(items, [{ alias: aliasKey("पोसम डोम ब्लन"), item_id: 1750 }]);
    expect(findCandidates(learned, "पोसम डोम ब्लन")).toMatchObject({ alias: 1750 });
    expect(findCandidates(learned, "पोसम डोम ब्लन").candidates[0].item.id).toBe(1750);
  });

  test("a word that every object has is only a word", () => {
    for (const word of ["constructor", "toString", "hasOwnProperty", "__proto__", "valueOf"]) {
      expect(aliasKey(word)).not.toMatch(/nativ|objekt/);
      expect(() => findCandidates(index, `${word} pencil`)).not.toThrow();
    }
    expect(aliasKey("constructor")).toBe("konstruktor");
    expect(tokens("constructor pencil").map((t) => t.word)).toEqual(["constructor", "pencil"]);
    expect(kindSet(tokens("constructor"))).toEqual(new Set(["konstruktor"]));
  });

  test("alias keys preserve explicit pack and size distinctions", () => {
    expect(aliasKey("Elkos Signy pcs")).not.toBe(aliasKey("Elkos Signy pkt"));
    expect(aliasKey("Rim 16x26")).not.toBe(aliasKey("Rim 17x27"));
    expect(aliasKey("File 1.5 inch")).not.toBe(aliasKey("File 1/5 inch"));
    expect(aliasLearnable(aliasKey("pen 20 pcs"))).toBe(false);
    expect(aliasLearnable(aliasKey("Doms pcs"))).toBe(false);
    expect(aliasLearnable(aliasKey("Doms -"))).toBe(false);
  });

  test("brand-only and numeric-only descriptions remain weak", () => {
    for (const description of ["Doms", "Natraj", "621", "pen 20"]) expect(findCandidates(index, description).weak).toBe(true);
  });
});

test("looking words up by their letter pairs finds the same items as comparing with every word", () => {
  const everyWord = { get: () => [...index.vocab.values()] };
  const full = { ...index, near: new Map(), having: new Map(), byPair: everyWord };
  const misheard = items.filter((_, i) => i % 25 === 0).flatMap(({ name }) => [name, name.toLowerCase().replace(/[aeiou]/, ""), name.split(" ").reverse().join(" ")]);
  for (const text of [...misheard, "नटराज पेंसिल", "dom pensil", "x", "621"]) {
    expect([text, findCandidates(index, text)]).toEqual([text, findCandidates(full, text)]);
    expect([text, isOneItem(index, { name: text })]).toEqual([text, isOneItem(full, { name: text })]);
  }
  for (const name of ["72 duster", "8628 sketch book", "four flap", "doms pencil", "x", ""]) {
    const [code, word] = tokens(name);
    const fullScan = Boolean(word) && index.entries.some(({ toks }) => toks[0]?.loose === code.loose && toks[1] && saysOnly([word], [toks[1]]));
    expect([name, startsWithCode(index, name)]).toEqual([name, fullScan]);
  }
  for (const name of ["NATRAJ PENCIL 621", "Ballpen 5", "Register 5", "DOMS FUSION PENCIL", "not an item"]) {
    expect(isWholeName(index, name)).toBe(index.entries.some(({ item }) => aliasKey(item.name) === aliasKey(name)));
  }
}, 60000);
