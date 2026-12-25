import { describe, expect, test } from "bun:test";
import { aliasKey, buildIndex } from "../lib/catalog.js";
import { numbersInDigits, parseLine } from "../lib/line.js";
import { chooseItem, draftLine, matchLine, rememberedName } from "../lib/match.js";
import { editRowUnit } from "../lib/draft.js";
import rows from "./fixtures/catalog.json";

const items = rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price }));
const index = buildIndex(items);

const hindi = { 11: "ग्यारह", 41: "इकतालीस", 42: "बयालीस", 70: "सत्तर", 72: "बहत्तर", 80: "अस्सी", 81: "इक्यासी", 82: "बयासी", 84: "चौरासी", 86: "छियासी", 92: "बानवे", 94: "चौरानवे", 97: "सत्तानवे", 98: "अट्ठानवे", 99: "निन्यानवे" };

describe("matchLine", () => {
  test("returns sure for unambiguous exact token or strong matches", () => {
    const natraj = matchLine(index, parseLine("natraj 621 pencil"));
    expect(natraj.status).toBe("sure");
    expect(natraj.item.id).toBe(1896);
    expect(natraj.choices).toEqual([]);

    const eraser = matchLine(index, parseLine("100 doms eraser 1/-"));
    expect(eraser.status).toBe("sure");
    expect(eraser.item.id).toBe(1429);
    expect(eraser.choices).toEqual([]);

    const fusion = matchLine(index, parseLine("doms fusion pencil"));
    expect(fusion.status).toBe("sure");
    expect(fusion.item.id).toBe(1750);
    expect(fusion.choices).toEqual([]);
  });

  test("asks on lookalike pack variants and never forces weak hits", () => {
    const tri = matchLine(index, parseLine("doms triangle eraser"));
    expect(tri.status).toBe("ask");
    expect(tri.item).toBeNull();
    expect(tri.choices.length).toBeLessThanOrEqual(3);
    expect(tri.choices.map((c) => c.id)).toEqual(expect.arrayContaining([1438, 1439]));
    expect(tri.choices.map((c) => c.id)).not.toContain(1465);

    const copy = matchLine(index, parseLine("photocopy machine"));
    expect(copy.status).not.toBe("sure");
  });

  test("handles Latin rubber, rubber band, and nukta eraser spellings", () => {
    const domsEraserIds = new Set([1424, 1425, 1426, 1427, 1428, 1429, 1430, 1431, 1432, 1433, 1434, 1435, 1436, 1437, 1438, 1439, 1440, 1742, 1778]);

    const domsRubber5 = matchLine(index, parseLine("sau rubber doms paanch wala"));
    expect(domsRubber5.status).toBe("ask");
    expect(domsRubber5.choices.length).toBeGreaterThan(0);
    expect(domsRubber5.choices.length).toBeLessThanOrEqual(3);
    for (const c of domsRubber5.choices) {
      expect(domsEraserIds.has(c.id)).toBe(true);
    }

    const domsRubber = matchLine(index, parseLine("rubber doms"));
    expect(domsRubber.status).toBe("ask");
    expect(domsRubber.choices.length).toBeGreaterThan(0);
    for (const c of domsRubber.choices) {
      expect(domsEraserIds.has(c.id)).toBe(true);
    }

    const band = matchLine(index, parseLine("rubber band"));
    expect(band.status).toBe("ask");
    expect(band.choices.map((c) => c.id)).toEqual(expect.arrayContaining([1984, 1985]));
    for (const c of band.choices) {
      expect(domsEraserIds.has(c.id)).toBe(false);
    }

    const nukta = matchLine(index, parseLine("डोम्स इरेज़र"));
    expect(nukta.status).toBe("ask");
    expect(nukta.choices.length).toBeGreaterThan(0);
    for (const c of nukta.choices) {
      expect(domsEraserIds.has(c.id)).toBe(true);
    }

    const hindiBand = matchLine(index, parseLine("20 रबर बैंड"));
    expect(hindiBand.status).toBe("ask");
    expect(hindiBand.choices.map((c) => c.id)).toEqual(expect.arrayContaining([1984, 1985]));
    for (const c of hindiBand.choices) {
      expect(domsEraserIds.has(c.id)).toBe(false);
    }
  });

  test("asks instead of picking a close or wrong-brand match", () => {
    const lucky = matchLine(index, parseLine("20 लकी कॉपी 40/-"));
    expect(lucky.status).toBe("ask");
    expect(lucky.choices.map((c) => c.id)).toContain(1871);

    const crayons = matchLine(index, parseLine("100 doms crayons"));
    expect(crayons.status).toBe("ask");

    const cutter = matchLine(index, parseLine("50 doms cutter"));
    expect(cutter.status).toBe("ask");

    const inxtra = matchLine(index, parseLine("50 doms inxtra pen"));
    expect(inxtra.status).toBe("ask");
    expect(inxtra.choices.map((c) => c.id)).toEqual(expect.arrayContaining([3999, 2662]));
  });

  test("filters two-letter skeleton noise and keeps right-brand items in shortlist", () => {
    const pen = matchLine(index, parseLine("pen"));
    expect(pen.status).toBe("ask");
    expect(pen.choices.map((c) => c.id)).not.toContain(3389);

    const rim = matchLine(index, parseLine("10 rim 16x26"));
    expect(rim.status).toBe("ask");
    expect(rim.choices.map((c) => c.id)).not.toContain(3672);

    const geo = matchLine(index, parseLine("20 doms geometry box"));
    expect(geo.status).toBe("ask");
    expect(geo.choices.some((c) => [2643, 2645, 2646].includes(c.id))).toBe(true);
  });

  test("asks when a word that was said is not in the item's name", () => {
    for (const phrase of [
      "50 classmate notebook", "10 DELI WM01120 DESKTOP CALCULATOR green", "50 doms eraser purple",
      "10 kangaro white glue 100gm", "10 kangaro fixy gum 50ml",
    ]) expect([phrase, draftLine(index, phrase).status]).toEqual([phrase, "ask"]);
    expect(draftLine(index, "10 DELI WM01120 DESKTOP CALCULATOR black")).toMatchObject({ status: "sure", item_id: 2569 });
  });

  test("when no item has the printed price, the ones carrying that number come first", () => {
    const { choices } = draftLine(index, "sau rubber doms paanch wala");
    expect(choices.slice(0, 2).map((c) => c.name).sort()).toEqual(["Doms Neon Hex Dust Ferr Eraser (5)", "Doms Recit 5 Eraser"]);
  });

  test("a word of the catalogue is not read as another one of its words", () => {
    // Without "stick" in the list it could be a slip.
    expect(draftLine(index, "10 register 2 stick")).toMatchObject({ status: "ask", item_id: null });
    const small = (...names) => buildIndex(names.map((name, i) => ({ id: i + 1, name, unit: "pc", sell_price: 10 + i })));
    expect(draftLine(small("Goldex Klassy Ballpen", "Parker Gold Marker"), "10 gold klassy ballpen").status).toBe("ask");
    expect(draftLine(small("Goldex Klassy Ballpen", "Parker Silver Marker"), "10 gold klassy ballpen")).toMatchObject({ status: "sure", item_id: 1 });
    // One long word spelled two ways, and two words for one kind of product.
    expect(draftLine(small("Epson Ribbon Cartridge", "Canon Ink Cartridges"), "10 epson ribbon cartridges")).toMatchObject({ status: "sure", item_id: 1 });
    expect(draftLine(small("Classmate Long Notebook", "Sangam Copy"), "10 classmate long copy")).toMatchObject({ status: "sure", item_id: 1 });
  });

  test("a shortened name that fits two items is asked about", () => {
    const { status, choices } = draftLine(index, "10 doms e racer");
    expect(status).toBe("ask");
    expect(choices.map((c) => c.name)).toEqual(expect.arrayContaining(["DOMS E RACER ERASER", "DOMS E RACER MINI"]));
  });

  test("a name that fits another item with a different rate, unit or pack is asked about, with both on offer", () => {
    for (const [phrase, ids] of [
      ["दस डोम्स Y1 पेंसिल", [1794, 1795]], // ₹258 and ₹2.41
      ["das Doms Inxtra Fine", [4000, 2663]], // a ₹20 packet and a ₹5 pen
      ["das Paras EVR Ballpen", [3452, 3453]], // one pen and a jar of 50
      ["10 doms inxify plus", ["DOMS INXIFY PLUS", "DOMS INXIFY PLUS JAR"]], // the same rate for one and for a jar
      ["10 scrap book colourd", ["SCRAP BOOK COLOURED", "SCRAP BOOK COLOURD 20/09+"]], // one spelled as said, one not
      ["10 elkos lovino ball pen", ["Elkos Lovino Ball Pen", "Elkos Lovino BallPen"]], // a ₹35 packet and a ₹5 pen
      ["10 Montex Crown Ballpen", [3305, 3306]], // the pen at ₹16.81 and its pouch at ₹13.66
      ["10 result register", ["Result Register Board Paper", "Result Reg High School Chawla 105.50A"]],
      ["10 kstaple remover", ["Kstaple Remover SR -500", "K. Staple Reemover SR- 100"]], // neither named in full
    ]) {
      const { status, choices } = draftLine(index, phrase);
      expect([phrase, status]).toEqual([phrase, "ask"]);
      expect(choices.map((c) => (typeof ids[0] === "number" ? c.id : c.name))).toEqual(expect.arrayContaining(ids));
    }
    expect(draftLine(index, "10 Montex Crown Ballpen Pouch")).toMatchObject({ status: "sure", item_id: 3306, unit_price: 13.66 });
    // A pouch for something is still not that thing.
    expect(draftLine(index, "10 lamination pouch").choices.every((c) => /pouch/i.test(c.name))).toBe(true);
    // One more word settles it, and so does an earlier pick for the same words.
    expect(draftLine(index, "das Paras EVR Ballpen 50 pcs jar")).toMatchObject({ status: "sure", item_id: 3453 });
    const learned = buildIndex(items, [{ alias: aliasKey("Doms Inxtra Fine"), item_id: 4000 }]);
    expect(draftLine(learned, "das Doms Inxtra Fine")).toMatchObject({ status: "sure", item_id: 4000, unit_price: 20 });
    // The other one costs the same, so there is nothing to lose.
    expect(draftLine(index, "10 Shivalal Copy 12/-")).toMatchObject({ status: "sure", item_id: 2048 });
  });

  test("a one-word line suggests items that really carry that word", () => {
    const expected = {
      "2 darjan pencil": /pencil|pecil/i, "२ दर्जन पेंसिल": /pencil|pecil/i, "5 pen": /\b(ball)?pen\b/i, "5 पेन": /\b(ball)?pen\b/i,
      "10 register": /\breg/i, "10 रजिस्टर": /\breg/i, "10 कॉपी": /cop(y|ies)|note ?book/i, "10 glue": /glue|gloo/i, "10 eraser": /eras/i, "10 रबर": /eras/i, "10 कागज": /paper/i,
    };
    for (const [phrase, word] of Object.entries(expected)) {
      const { status, choices } = draftLine(index, phrase);
      expect([phrase, status, choices.length, choices.filter((c) => !word.test(c.name)).map((c) => c.name)]).toEqual([phrase, "ask", 3, []]);
    }
  });

  test("a name the shop confirmed before is not asked about again", () => {
    const phrase = "100 doms triangle eraser";
    expect(draftLine(index, phrase).status).toBe("ask");
    const learned = buildIndex(items, [{ alias: aliasKey("doms triangle eraser"), item_id: 1439 }]);
    expect(draftLine(learned, phrase)).toMatchObject({ status: "sure", item_id: 1439, unit_price: 3 });
  });

  test("a remembered choice with a printed price needs no question, in either script", () => {
    const { id } = items.find((item) => item.name === "Doms Recit 5 Eraser");
    const learned = buildIndex(items, [{ alias: aliasKey("rubber Doms 5/-"), item_id: id }]);
    for (const phrase of ["sau rubber Doms paanch wala", "सौ रबर डोम्स पांच वाला"]) {
      expect(draftLine(index, phrase).status).toBe("ask");
      expect(draftLine(learned, phrase)).toMatchObject({ status: "sure", item_id: id, qty: 100, choices: [] });
    }
    // Another price is another item.
    expect(draftLine(learned, "sau rubber Doms das wala").status).toBe("ask");
  });

  test("a brand spelled in Hindi finds what was picked in English", () => {
    const learned = buildIndex(items, [{ alias: aliasKey("natraj pencil 2/-"), item_id: 1896 }]);
    for (const phrase of ["das nataraj pencil do wali", "दस नटराज पेंसिल दो वाली"]) {
      expect(draftLine(index, phrase).status).toBe("ask");
      expect(draftLine(learned, phrase)).toMatchObject({ status: "sure", item_id: 1896 });
    }
  });

  test("two different picks for the same words are asked about again, with both on top", () => {
    const learned = (name, ...ids) => buildIndex(items, ids.map((item_id) => ({ alias: aliasKey(name), item_id })));
    const wala = draftLine(learned("rubber Doms 5/-", 1433, 1440), "sau rubber Doms paanch wala");
    expect(wala.status).toBe("ask");
    expect(wala.choices.slice(0, 2).map((c) => c.id).sort()).toEqual([1433, 1440]);

    // Also when the words name one item exactly, which needs no question on its own.
    expect(draftLine(index, "10 doms fusion pencil")).toMatchObject({ status: "sure", item_id: 1750 });
    const exact = draftLine(learned("doms fusion pencil", 1750, 1796), "10 doms fusion pencil");
    expect(exact.status).toBe("ask");
    expect(exact.choices.slice(0, 2).map((c) => c.id).sort()).toEqual([1750, 1796]);
  });

  test("a remembered choice never beats a number that is in another item's name", () => {
    const learned = (...ids) => buildIndex(items, ids.map((item_id) => ({ alias: aliasKey("natraj 621 pencil"), item_id })));
    const picture = 1897;
    for (const phrase of ["10 natraj 621 pencil", "सौ नटराज 621 पेंसिल"]) {
      const { status, choices } = draftLine(learned(picture), phrase);
      expect([phrase, status]).toEqual([phrase, "ask"]);
      expect(choices.slice(0, 2).map((c) => c.id)).toEqual([picture, 1896]);
      expect(draftLine(learned(1896), phrase)).toMatchObject({ status: "sure", item_id: 1896 });
      // Two picks that differ ask, also when only one of them could be remembered today.
      expect(draftLine(learned(picture, 1896), phrase).status).toBe("ask");
    }
    // Also a number that no item has.
    const own = buildIndex(items, [{ alias: aliasKey("natraj 777 pencil"), item_id: picture }]);
    expect(draftLine(own, "10 natraj 777 pencil").status).toBe("ask");
  });

  test("a number that begins an item's name is not added to the quantity", () => {
    for (const phrase of ["दस Lac Stick (Chapda) 200gm", "das lac stick chapda"]) expect([phrase, draftLine(index, phrase)]).toMatchObject([phrase, { qty: 10, item_id: 1062 }]);
    expect(draftLine(index, "दस लाख स्टिक चपड़ा")).toMatchObject({ qty: 10, choices: [{ id: 1062 }, {}, {}] });
    // 172 dusters, or 100 of the duster called 72.
    for (const [phrase, item_id] of [["सौ बहत्तर DUSTER JOHNY", 1499], ["do sau ninyanve clip board lucky white", 2160], ["sau saat fero walle hand written notes", 640]]) {
      expect([phrase, draftLine(index, phrase)]).toMatchObject([phrase, { qty: null, item_id }]);
    }
    expect(draftLine(index, "twenty one side 9x13 118")).toMatchObject({ qty: null, choices: [{ id: 3382 }, {}] });
    expect(draftLine(index, "sau bahattar natraj pencil 621")).toMatchObject({ qty: 172, item_id: 1896 });
    // "Lac" is the item's word in any order. Otherwise a lakh in words is a slip, or only a person can say so.
    for (const phrase of ["das Lac Chapda Stick", "10 lac 200gm stick", "10 lac chapda 200gm", "दस लाख चपड़ा स्टिक 200gm"]) {
      const row = draftLine(index, phrase);
      expect([phrase, (row.item_id ? row : chooseItem(row, items.find(({ id }) => id === 1062))).qty]).toEqual([phrase, 10]);
    }
    const lac = draftLine(index, "10 lac chapda");
    expect(lac).toMatchObject({ status: "ask", qty: null });
    expect(chooseItem(lac, items.find(({ id }) => id === 1062)).qty).toBe(10);
    expect(chooseItem(lac, items.find(({ id }) => id === 1896)).qty).toBeNull();
    for (const phrase of ["do lakh natraj pencil 621", "do lakh pcs natraj pencil 621", "natraj pencil 621 do lakh pcs"]) expect([phrase, draftLine(index, phrase)]).toMatchObject([phrase, { qty: null, item_id: 1896 }]);
    expect(draftLine(index, "200000 natraj pencil 621").qty).toBe(200000);
    expect(draftLine(index, "sau bahattar pcs duster johny").qty).toBe(172);
  });

  test("a quantity in front of any name that starts with a number is the one said, or is asked for", () => {
    const wrong = [];
    for (const item of items.filter(({ name }) => /^\(?[1-9]|^(?:one|two|four|lac|saat) /i.test(name))) {
      const name = item.name.replace(/^\(?(\d+)(?= )/, (_, n) => (n < 100 ? hindi[n] : n));
      for (const [said, qty] of [["दस", 10], ["सौ", 100], ["do sau", 200]]) {
        const row = draftLine(index, `${said} ${name}`);
        if (row.qty !== null && row.qty !== qty) wrong.push([said, name, row.qty]);
      }
    }
    expect(wrong).toEqual([]);
  }, 60000);

  test("the number an item's own name starts with is no quantity", () => {
    const own = items.map(({ name }) => ({ ...parseLine(name), name })).filter(({ qty, unit }) => qty !== null && unit === null);
    const rows = own.map(({ name }) => draftLine(index, name)).filter(({ status }) => status === "sure");
    expect(rows.length).toBeGreaterThan(80);
    expect(rows.filter(({ qty }) => qty !== null)).toEqual([]);
    for (const [heard, qty, item_id] of [
      ["8628 sketch book 50 wala", null, 1502], ["72 duster johny", null, 1499], ["बहत्तर DUSTER JOHNY", null, 1499], ["72 duster johny rate 6", null, 1499], ["saat fero walle hand written notes", null, 640],
      ["7358 Doms HX Spiral", null, items.find(({ name }) => /^Doms HX Spiral/i.test(name)).id], ["72 natraj 621 pencil", 72, 1896], ["621 natraj 621 pencil", 621, 1896],
      ["10 8628 sketch book 50 wala", 10, 1502], ["72 pcs duster johny", 72, 1499], ["72 72 duster johny", 72, 1499], ["50 duster johny", 50, 1499],
    ]) expect([heard, draftLine(index, heard)]).toMatchObject([heard, { qty, item_id }]);
    expect(draftLine(index, "72 pencil").qty).toBe(72);
  });

  test("nor when a person picks the item, and it is remembered with its number", () => {
    const [sketch, plain] = [1502, 1804].map((id) => items.find((item) => item.id === id));
    const row = draftLine(index, "8628 sketch book");
    expect(row).toMatchObject({ status: "ask", qty: 8628 });
    expect(chooseItem(row, sketch)).toMatchObject({ qty: null, name: sketch.name });
    expect(chooseItem({ ...row, qty: 5 }, sketch).qty).toBe(5); // typed since
    expect(chooseItem({ ...chooseItem(row, sketch), qty: 8628 }, sketch).qty).toBe(8628); // typed, and the page opened again
    expect(chooseItem(draftLine(index, "72 duster"), plain).qty).toBe(72);
    expect(rememberedName(index, { heard: "8628 sketch book", item_id: 1502 })).toBe("8628 sketc buk");
    expect(rememberedName(index, { heard: "72 sketch book", item_id: 1502 })).toBe("sketc buk");
    const pencil = items.find(({ id }) => id === 1896);
    expect(chooseItem(draftLine(index, "621 natraj pencil"), pencil).qty).toBeNull();
    expect(rememberedName(index, { heard: "621 natraj pencil", item_id: 1896 })).toBe("621 natraj pensil");
    expect(chooseItem(draftLine(index, "100 natraj pencil"), pencil).qty).toBe(100);
  });

  test("a pick is not remembered against the price or the brand that was said", () => {
    const next = (heard, item_id) => draftLine(buildIndex(items, [{ alias: aliasKey(numbersInDigits(heard.replace(/^\S+ /, ""))), item_id }]), heard);
    for (const [heard, item_id] of [["10 shivalal copy 25/-", 2048], ["दस शिवालाल कॉपी पच्चीस वाली", 2048], ["10 doms eraser 5/-", 1429], ["10 classmate copy 100pg", 2048], ["10 luxor pencil dark", 1896], ["10 classmate notebook long", 1251]]) {
      expect([heard, rememberedName(index, { heard, item_id })]).toEqual([heard, null]);
      // Learned by an earlier version.
      expect([heard, next(heard, item_id).item_id]).not.toEqual([heard, item_id]);
    }
    // The name has no price, or the same one.
    for (const [heard, item_id] of [["10 rubber doms 5/-", 1436], ["10 shivalal copy 12/-", 2048], ["10 doms eraser 1/-", 1429], ["10 natraj pencil 2/-", 1896]]) {
      expect([heard, rememberedName(index, { heard, item_id })]).not.toEqual([heard, null]);
    }
  });

  test("a pick is not remembered against the size or price that was said, or when the words surely mean another item", () => {
    const next = (heard, item_id) => draftLine(buildIndex(items, [{ alias: aliasKey(numbersInDigits(heard.replace(/^\S+ /, "").replace(/ (\d+) wala$/, " $1/-"))), item_id }]), heard);
    const id = (name) => items.find((item) => item.name === name).id;
    for (const [heard, name] of [
      ["10 fevicol sh 125 gram", "Fevicol SH 250gm  62+"], ["दस फेविकोल एसएच एक सौ पच्चीस ग्राम", "Fevicol SH 250gm  62+"], ["10 natraj scale 15 cm", "Natraj Scale 30cm   12/-"], ["10 fevicol sh 125gm", "Fevicol SH 250gm  62+"],
      ["10 fevicol sh 1 kg", "Fevicol SH 250gm  62+"], ["10 fevicol sh one kg", "Fevicol SH 250gm  62+"], ["10 fevicol sh aadha kilo", "Fevicol SH 250gm  62+"], ["10 fevicol sh 200 page", "Fevicol SH 250gm  62+"], ["10 stationary tape 13x25", "STATIONARY TAPE  12 MTR (12X24) (Box)"], ["दस फेविकोल एसएच एक किलो", "Fevicol SH 250gm  62+"], ["10 camlin marker ink 1 litre", "Camlin W/B Marker Ink 500 ML  900/-"], ["10 natraj scale 150 mm", "Natraj Scale 30cm   12/-"],
      ["10 Parker frontier ST ST GT RB 900 wala", "PARKER FRONTIER ST ST GT RB MRP 750"], ["10 Doms MY 1st Pencil kit 5 wala", "DOMS MY 1ST PENCIL KIT RS.15"], ["10 fevicol sh 33 wala", "Fevicol SH 250gm  62+"], ["10 tape brown 250 wala", "TAPE 300@"],
      ["10 Montex Crown Ballpen Pouch", "Montex Crown Ballpen"], ["10 doms fusion pencil", "DOMS HELLO PENCIL"],
    ]) {
      expect([heard, rememberedName(index, { heard, item_id: id(name) })]).toEqual([heard, null]);
      // Learned by an earlier version.
      expect([heard, next(heard, id(name))]).not.toMatchObject([heard, { status: "sure", item_id: id(name) }]);
    }
    const sized = buildIndex(["Fevicol Jar 1000gm", "Fevicol Jar 500gm", "Steel Scale 30cm", "Steel Scale 15cm", "Masking Tape 24mm"].map((name, i) => ({ id: i + 1, name, unit: "pc", sell_price: 100 + i })));
    for (const [heard, item_id, isKept] of [
      ["10 fevicol white jar 1 kg", 1, true], ["10 fevicol white jar 1 kg", 2, false], ["10 steel scale lamba 300 mm", 3, true], ["10 steel scale lamba 300 mm", 4, false],
      ["10 masking tape brown 20 meter", 5, false], ["10 masking tape brown 24 mm", 5, true],
    ]) expect([heard, item_id, rememberedName(sized, { heard, item_id }) !== null]).toEqual([heard, item_id, isKept]);
    // The same size or price, or no price in the name.
    for (const [heard, name] of [
      ["10 fevicol sh 250 gram wali", "Fevicol SH 250gm  62+"], ["10 fevicol sh bada 62 wala", "Fevicol SH 250gm  62+"], ["10 fevicol sh 0.25 kg", "Fevicol SH 250gm  62+"], ["10 fevicol sh dhai sau gram", "Fevicol SH 250gm  62+"], ["10 Parker frontier ST GT 750 wala", "PARKER FRONTIER ST ST GT RB MRP 750"], ["10 rubber doms 5/-", "Doms Recit 5 Eraser"],
    ]) {
      expect([heard, rememberedName(index, { heard, item_id: id(name) })]).not.toEqual([heard, null]);
      expect([heard, next(heard, id(name))]).toMatchObject([heard, { status: "sure", item_id: id(name) }]);
    }
  });

  test("a pick is not remembered against the colour or size word that was said", () => {
    const shelf = buildIndex(["Disney Gel Blue", "Chawla Map (Big)", "Doms Zoom Pencil", "Kraft Paper (Mota)", "Sangam File Red"].map((name, i) => ({ id: i + 1, name, unit: "pc", sell_price: 10 + i })));
    for (const [heard, item_id, isKept] of [
      ["10 disney gel black", 1, false], ["10 disney gel lal", 1, false], ["10 disney gel नीली wali", 1, true], ["10 disney gel neela", 1, true], ["10 disney gel blue black", 1, false],
      ["10 chawla map small", 2, false], ["10 chawla map chhoti wali", 2, false], ["10 chawla map bada", 2, true], ["10 kraft paper patla", 4, false], ["10 kraft paper मोटा", 4, true],
      // English and Hindi for one colour are the same, and a name without any says nothing.
      ["10 sangam file laal", 5, true], ["10 doms zoom pencil lal wali", 3, true], ["10 doms zoom pencil badi", 3, true],
    ]) {
      const alias = rememberedName(shelf, { heard, item_id });
      expect([heard, alias !== null]).toEqual([heard, isKept]);
      if (isKept) expect([heard, draftLine({ ...shelf, aliases: new Map([[alias, new Set([item_id])]]) }, heard)]).toMatchObject([heard, { status: "sure", item_id }]);
    }
    // Learned by an earlier version.
    const [blue, big] = ["Disney Gel Blue", "CHAWLA MAP (Big)"].map((name) => items.find((item) => item.name === name).id);
    for (const [heard, item_id] of [["disney gel black", blue], ["chawla map small", big]]) expect([heard, draftLine(buildIndex(items, [{ alias: aliasKey(heard), item_id }]), `10 ${heard}`).item_id]).not.toEqual([heard, item_id]);
  });

  test("a pick is remembered only when every word the catalogue knows is in its name", () => {
    const id = (name) => items.find((item) => item.name === name).id;
    for (const [heard, name] of [
      ["10 doms white board marker", "DOMS MAGNETIC WHITE BOARD DUSTER"], ["10 pentonic pen 10 wala", "RORITO FIBER POINT PEN 10/-"], ["10 doms jumbo pencil", "DOMS JUMBO WAX CRAYONS 12 SHADE"], ["10 doms fusion pencil 5 wala", "Doms Karbon Pencil"],
      ["दस डोम्स व्हाइट बोर्ड मार्कर", "DOMS MAGNETIC WHITE BOARD DUSTER"], ["10 natraj HB pencil", "NATRAJ PICTURE PENCIL"],
      ["10 नटराज पेंसिल ६२१एचबी", "NATRAJ PICTURE PENCIL"], ["10 natraj pencil no६२१", "NATRAJ PICTURE PENCIL"], ["10 फेविकोल एसएच २५०ग्राम", "Fevicol SH 125gm  33+"], ["10 natraj scale १५cm", "Natraj Scale 30cm   12/-"],
    ]) expect([heard, rememberedName(index, { heard, item_id: id(name) })]).toEqual([heard, null]);
    // Words that no item has say nothing.
    for (const [heard, name] of [["10 fevicol sh bittu wali", "Fevicol SH 250gm  62+"], ["10 rubber doms 5/-", "Doms Recit 5 Eraser"], ["10 फेविकोल एसएच २५०ग्राम", "Fevicol SH 250gm  62+"], ["दस नटराज पिक्चर पेंसिल", "NATRAJ PICTURE PENCIL"], ["10 natraj picture pencil lal wali", "NATRAJ PICTURE PENCIL"]]) {
      expect([heard, rememberedName(index, { heard, item_id: id(name) })]).not.toEqual([heard, null]);
    }
  });

  test("a code is remembered only with its letters", () => {
    const id = (name) => items.find((item) => item.name === name).id;
    for (const [heard, name, isKept] of [
      ["10 doms x1 pencil", "Doms Y1+ Pencil", false], ["10 doms y1 pencil 32 wala", "Doms X1 Pencil (32)", false], ["10 doms x 1 pencil", "Doms Y1+ Pencil", false], ["10 doms x-1 pencil", "Doms Y1+ Pencil", false], ["10 डोम्स एक्स1 पेंसिल", "Doms Y1+ Pencil", false],
      ["10 luxor a5 notebook", "LUXOR 20408 B5 160SINGLE NOTEBOOK", false], ["10 luxor b5 notebook", "LUXOR 20408 B5 160SINGLE NOTEBOOK", true], ["10 luxor बी5 notebook", "LUXOR 20408 B5 160SINGLE NOTEBOOK", true], ["10 doms x1 pencil lal", "Doms X1 Pencil (32)", true],
    ]) expect([heard, name, rememberedName(index, { heard, item_id: id(name) }) !== null]).toEqual([heard, name, isKept]);
    // A stored one asks.
    for (const [heard, name] of [["doms x1 pencil", "Doms Y1+ Pencil"], ["luxor a5 notebook", "LUXOR 20408 B5 160SINGLE NOTEBOOK"]]) {
      expect([heard, draftLine(buildIndex(items, [{ alias: aliasKey(heard), item_id: id(name) }]), `10 ${heard}`).status]).toEqual([heard, "ask"]);
    }
    // However the list writes it, and in whichever order.
    const shelf = buildIndex(["Natraj Pencil 621HB", "Natraj Marker HB 621", "Century A-4 Rim", "Copier Paper A4", "Camlin Canvas 12X18", "Glue Bottle 50GM"].map((name, i) => ({ id: i + 1, name, unit: "pc", sell_price: 10 + i })));
    for (const [heard, item_id, isKept] of [
      ["10 natraj pencil 621HB zed", 1, true], ["10 natraj marker 621HB zed", 2, true], ["10 natraj marker 621 hb zed", 2, true], ["10 zed natraj marker hb 621", 2, true], ["10 natraj marker 621xb zed", 2, false], ["10 natraj pencil 621h zed", 1, false],
      ["10 century a4 rim zed", 3, true], ["10 century A-4 rim zed", 3, true], ["10 century b4 rim zed", 3, false], ["दस copier paper ए4 zed", 4, true], ["दस copier paper बी4 zed", 4, false], ["10 camlin canvas 18x12 zed", 5, true], ["10 camlin canvas 12x18 zed", 5, true], ["10 zed glue bottle 50 gram", 6, true], ["10 glue bottle 50g zed", 6, true],
    ]) expect([heard, rememberedName(shelf, { heard, item_id }) !== null]).toEqual([heard, isKept]);
  });

  test("a remembered pick waits when the quantity is another item's number", () => {
    const [big, small] = [2817, 2816]; // Fevicol SH 250gm and 125gm
    const learned = (item_id) => buildIndex(items, [{ alias: rememberedName(index, { heard: "10 Fevicol SH", item_id }), item_id }]);
    for (const [item_id, heard] of [[big, "125 Fevicol SH"], [big, "एक सौ पच्चीस Fevicol SH"], [small, "250 Fevicol SH"]]) {
      const row = draftLine(learned(item_id), heard);
      expect([heard, row.status]).toEqual([heard, "ask"]);
      expect(chooseItem(row, items.find((item) => item.id === item_id)).qty).toBe(Number(heard.split(" ")[0]) || 125);
    }
    for (const [heard, qty] of [["20 Fevicol SH", 20], ["200 Fevicol SH", 200], ["125 pcs Fevicol SH", 125]]) expect([heard, draftLine(learned(big), heard)]).toMatchObject([heard, { status: "sure", item_id: big, qty }]);
  });

  test("a typed line that may hold two things asks", () => {
    for (const heard of [
      "10 pen 25 marker rate 3", "10 cello 25 marker", "10 pen 25 cello", "10 cello pachees marker", "10 cello twenty-five marker", "दस सेलो पच्चीस मार्कर", "10 cello 25marker", "10 pen 25pcs marker", "10 doms 8 stick", "10 doms 20 marker", "10 shivalal 90 book",
      "10 camlin 200 brush", "10 sangam 500 ladger", "10 kangaro 1395 gum", "10 apsera 25 chalk", "10 natraj 12 scale",
      // Not only after a brand on a list: after any word of the catalogue.
      "10 frostron 10 pen", "10 kent 75 ballpen", "10 adhesive 20 tape", "10 stock 1 book", "10 drawing 50 ink", "10 long 55 notebook", "10 banker das pen", "10 pen 20 frostron",
    ]) {
      const { status, choices } = draftLine(index, heard);
      expect([heard, status]).not.toEqual([heard, "sure"]);
      if (heard === "10 cello 25 marker") expect(choices.map(({ name }) => name)).toContain("CELLO WB MARKER PEN 25/-");
    }
    // The number and the word stand together in the name, or the number is the item's code: 100 or more, and no price.
    for (const [heard, name] of [
      ["10 natraj 621 pencil", "Natraj Pencil 621"], ["10 luxor 902 marker", "LUXOR 902 PRO PAINT MARKER"], ["10 sangam No 5 notebook", "Sangam Notebook No 5 Paunia  194A"], ["10 cello wb marker pen 25 wala", "CELLO WB MARKER PEN 25/-"], ["das doms recit paanch eraser rate 3", "Doms Recit 5 Eraser"], ["10 sangam 2 canvas", "Sangam Ladger No 2 Canvas"],
    ]) expect([heard, draftLine(index, heard)]).toMatchObject([heard, { status: "sure", qty: 10, name }]);
  });

  test("a picked line with no words has nothing to remember", () => {
    for (const heard of [null, undefined, ""]) {
      expect(rememberedName(index, { heard, item_id: 1896 })).toBeNull();
      expect(draftLine(index, heard)).toMatchObject({ heard: "", qty: null, status: "none" });
    }
  });

  test("no describing word hides another item's number from a pick", () => {
    const picture = 1897;
    for (const phrase of [
      "10 natraj pencil number 621", "दस नटराज पेंसिल नंबर छः सौ इक्कीस", "10 natraj 621 pencil box", "10 natraj 621 HB pencil", "10 natraj picture pencil 621", "10 natraj wali 621 pencil", "10 natraj 621",
    ]) {
      expect([phrase, rememberedName(index, { heard: phrase, item_id: picture })]).toEqual([phrase, null]);
      // Learned by an earlier version.
      const { name } = parseLine(phrase);
      const learned = buildIndex(items, [{ alias: aliasKey(numbersInDigits(name)), item_id: picture }]);
      expect([phrase, draftLine(learned, phrase).status]).toEqual([phrase, "ask"]);
      // The right one is, when the words read as one line. "Box" or "HB" could be another item.
      expect([phrase, rememberedName(index, { heard: phrase, item_id: 1896 }) !== null]).toEqual([phrase, /number|नंबर|621$/.test(phrase) && !/picture/.test(phrase)]);
    }
    // "The 621 one" is said like a printed price.
    for (const heard of ["10 natraj 621 wali pencil", "दस नटराज छः सौ इक्कीस वाली पेंसिल"]) {
      expect(rememberedName(index, { heard, item_id: picture })).toBeNull();
      expect(draftLine(buildIndex(items, [{ alias: aliasKey("natraj pencil 621/-"), item_id: picture }]), heard).status).toBe("ask");
    }
    // However the number is written, and also one that no item has.
    for (const heard of ["10 natraj pencil no621", "10 natraj pencil 621HB", "दस नटराज पेंसिल छह दो एक", "10 natraj 777 pencil box"]) expect([heard, rememberedName(index, { heard, item_id: picture })]).toEqual([heard, null]);
  });

  test("a number said in words finds the item that has it in digits, and stays out of the quantity and the rate", () => {
    for (const [phrase, item_id, qty, unit_price] of [
      ["पचास नटराज पेंसिल छः सौ इक्कीस रेट तीन रुपये", 1896, 50, 3],
      ["पचास नटराज छः सौ इक्कीस पेंसिल", 1896, 50, 2.76],
      ["das natraj pencil chhe sau ikkis", 1896, 10, 2.76],
      ["dus natraj pencil six hundred twenty one", 1896, 10, 2.76],
      // These numbers are words in the item's name too.
      ["10 Four Flap File Delux", 2893, 10, 33.9],
      ["10 SAAT FERO WALLE HAND WRITTEN NOTES", 640, 10, 253.12],
      ["पाँच Subodh All in One छह", 1372, 5, 207],
    ]) expect([phrase, draftLine(index, phrase)]).toMatchObject([phrase, { status: "sure", item_id, qty, unit_price }]);
    // The 50 is part of the rate, not of "Sketch Book 50/-".
    for (const rate of ["rate do pachaas", "@2 पचास", "rate rs.2 पचास", "₹2 pachaas", "do rupaye pachaas", "do pachaas rupaye"]) {
      expect([rate, draftLine(index, `10 8628 sketch book ${rate}`)]).toMatchObject([rate, { status: "ask", unit_price: null }]);
    }
    // Another number is another item.
    expect(draftLine(index, "पचास नटराज पेंसिल छः सौ बाईस").status).toBe("ask");
    // "आठ" is not the "Att" of the register with No 1.
    expect(draftLine(index, "पचास Sangam Register Att No आठ 18sh 45A").status).toBe("ask");
  });

  test("a number that counts something, or could be the rate, is not taken for one in the item's name", () => {
    for (const phrase of [
      "do sau natraj pencil नटराज पेंसिल छः सौ इक्कीस", // two lines without a pause
      "दस डोम्स रेसिट पाँच पीस रबर रेट तीन रुपये", "das doms recit 5 pcs eraser rate 3", "10 doms recit 5 packet eraser",
      // 50 is the printed price of this sketch book. Without "wala" it may be the rate.
      "10 8628 sketch book pachaas",
    ]) expect([phrase, draftLine(index, phrase).status]).toEqual([phrase, "ask"]);
    expect(draftLine(index, "das doms recit paanch eraser rate 3")).toMatchObject({ status: "sure", unit_price: 3 });
    expect(draftLine(index, "10 8628 sketch book pachaas wali")).toMatchObject({ status: "sure", item_id: 1502 });
    // The item's own name counts them too.
    expect(draftLine(index, "das Paras EVR Ballpen pachaas pcs jar")).toMatchObject({ status: "sure", item_id: 3453, qty: 10 });
  });

  test("a pick is remembered whether its number was said in words or typed in digits", () => {
    const learn = (heard, item_id) => buildIndex(items, [{ alias: rememberedName(index, { heard, item_id }), item_id }]);
    const [words, digits] = ["दस नटराज पेंसिल नंबर छः सौ इक्कीस", "10 नटराज पेंसिल नंबर 621"];
    for (const heard of [words, digits]) {
      expect(draftLine(index, heard).status).toBe("ask");
      for (const phrase of [words, digits]) expect(draftLine(learn(heard, 1896), phrase)).toMatchObject({ status: "sure", item_id: 1896 });
    }
    // And never for another item's number, however it was said.
    expect(rememberedName(index, { heard: "दस नटराज छः सौ इक्कीस पेंसिल", item_id: 1897 })).toBeNull();
    const wrong = buildIndex(items, [{ alias: aliasKey("natraj 621 pencil"), item_id: 1897 }]);
    expect(draftLine(wrong, "सौ नटराज पेंसिल छः सौ इक्कीस").status).not.toBe("none");
    expect(draftLine(wrong, "दस नटराज छः सौ इक्कीस पेंसिल").status).toBe("ask");
  });

  test("a remembered choice gives way when another brand or kind of product was said", () => {
    for (const [name, item_id] of [["rubber Doms 5/-", 1413], ["rubber Doms 5/-", 1750]]) {
      const row = draftLine(buildIndex(items, [{ alias: aliasKey(name), item_id }]), "sau rubber Doms paanch wala");
      expect(row.status).toBe("ask");
      expect(row.choices.map((c) => c.id)).not.toContain(item_id);
    }
  });

  test("catalog names never return wrong sure or ask without themselves", () => {
    const sameName = new Map();
    for (const it of items) {
      if (!sameName.has(it.name)) sameName.set(it.name, new Set());
      sameName.get(it.name).add(it.id);
    }

    const wrongSure = [];
    const missingSelf = [];
    for (const it of items) {
      const row = draftLine(index, it.name);
      if (row.status === "sure" && !sameName.get(it.name).has(row.item_id)) {
        wrongSure.push([it.id, it.name, row.item_id, row.name]);
      }
      if (row.status === "ask" && row.qty == null && !row.choices.some((c) => c.id === it.id)) {
        missingSelf.push([it.id, it.name, row.choices.map((c) => `${c.id}:${c.name}`)]);
      }
    }
    expect(wrongSure).toEqual([]);
    expect(missingSelf).toEqual([]);
  }, 60000);
});

describe("draftLine and chooseItem", () => {
  test("builds bill rows with compatible saved rates, said rates, and visible printed price", () => {
    expect(draftLine(index, "sau natraj 621 pencil")).toEqual({
      heard: "sau natraj 621 pencil",
      qty: 100,
      unit: "pc",
      item_id: 1896,
      name: "Natraj Pencil 621",
      unit_price: 2.76,
      rate_from: "saved",
      status: "sure",
      choices: [],
    });

    expect(draftLine(index, "100 pcs natraj 621 pencil")).toMatchObject({
      qty: 100,
      unit: "pcs",
      item_id: 1896,
      unit_price: 2.76,
      rate_from: "saved",
      status: "sure",
    });

    expect(draftLine(index, "5 packet natraj 621 pencil")).toMatchObject({
      qty: 5,
      unit: "packet",
      item_id: 1896,
      unit_price: null,
      rate_from: null,
      status: "sure",
    });

    expect(draftLine(index, "5 packet natraj 621 pencil rate 25")).toMatchObject({
      qty: 5,
      unit: "packet",
      item_id: 1896,
      unit_price: 25,
      rate_from: "said",
      status: "sure",
    });

    const askRow = draftLine(index, "sau rubber doms paanch wala");
    expect(askRow).toMatchObject({
      heard: "sau rubber doms paanch wala",
      qty: 100,
      unit: null,
      item_id: null,
      name: "rubber doms 5/-",
      unit_price: null,
      rate_from: null,
      status: "ask",
    });
    expect(askRow.choices.length).toBeGreaterThan(0);

    expect(draftLine(index, "100 5 wala")).toEqual({
      heard: "100 5 wala",
      qty: 100,
      unit: null,
      item_id: null,
      name: "5/-",
      unit_price: null,
      rate_from: null,
      status: "none",
      choices: [],
    });

    expect(draftLine(index, "")).toEqual({
      heard: "",
      qty: null,
      unit: null,
      item_id: null,
      name: "",
      unit_price: null,
      rate_from: null,
      status: "none",
      choices: [],
    });
  });

  test("chooseItem returns a new row, re-derives saved rate, preserves said rate, and ignores zero price", () => {
    const row = draftLine(index, "10 doms triangle eraser");
    const jar = items.find((i) => i.id === 1438);
    const pcs = items.find((i) => i.id === 1439);
    const picked = chooseItem(row, jar);
    expect(row.status).toBe("ask");
    expect(row.item_id).toBeNull();
    expect(picked).toEqual({
      heard: "10 doms triangle eraser",
      qty: 10,
      unit: "jar",
      item_id: 1438,
      name: "Doms Triangle Eraser",
      unit_price: 150,
      rate_from: "saved",
      status: "sure",
      choices: [],
    });
    const repicked = chooseItem(picked, pcs);
    expect(repicked).toMatchObject({ item_id: 1439, unit: "pcs", unit_price: 3, rate_from: "saved" });

    const saidRow = draftLine(index, "10 doms triangle eraser @ 2.5");
    expect(chooseItem(saidRow, pcs)).toMatchObject({ item_id: 1439, unit: "pcs", unit_price: 2.5, rate_from: "said" });

    const zeroItem = items.find((i) => i.id === 1454);
    expect(chooseItem(row, zeroItem)).toMatchObject({ item_id: 1454, unit_price: null, rate_from: null });
  });

  test("a rate that was said but can't be used stays empty, also after an item is picked", () => {
    for (const phrase of [
      "10 natraj 621 pencil rate ₹0", "10 natraj 621 pencil rate ₹2.555", "10 natraj 621 pencil ₹2.555", "दस नटराज 621 पेंसिल रेट ₹शून्य",
      "10 natraj 621 pencil रेट 2,50", "10 natraj 621 pencil ₹2,50", "10 natraj 621 pencil @2,50", "10 natraj 621 pencil Rs.2,50", "10 natraj 621 pencil 2,50 rupaye",
      "10 natraj 621 pencil 2,50 ke hisaab se", "10 natraj 621 pencil rate2.50", "10 natraj 621 pencil rate 40/-", "10 natraj 621 pencil rate",
      // "Do pachaas" is 2.50 to the person who says it.
      "das natraj 621 pencil rate do pachaas", "दस नटराज 621 पेंसिल रेट दो पचास", "10 natraj 621 pencil rate 2 50", "10 natraj 621 pencil ₹2 50", "das natraj 621 pencil do rupaye pachaas",
      "दस नटराज 621 पेंसिल शून्य रुपये", "das natraj 621 pencil do rupaye pachyass paise", "10 natraj 621 pencil rate 100000000",
    ]) {
      const row = draftLine(index, phrase);
      expect([phrase, row.qty, row.unit_price, row.rate_from]).toEqual([phrase, 10, null, null]);
      const picked = chooseItem(row, items.find((item) => item.id === 1896));
      expect([phrase, picked.item_id, picked.unit_price, picked.rate_from]).toEqual([phrase, 1896, null, null]);
    }
    // A price on the packet says nothing about the rate.
    expect(chooseItem(draftLine(index, "10 natraj 621 pencil paanch rupaye wali"), items.find((item) => item.id === 1896)).unit_price).toBe(2.76);
    expect(chooseItem(draftLine(index, "दस नटराज 621 पेंसिल ₹पाँच वाली"), items.find((item) => item.id === 1896)).unit_price).toBe(2.76);
  });

  test("once the item is known, its rate is an amount with nothing else beside it", () => {
    const pencil = items.find(({ id }) => id === 1896);
    const picked = (heard, item = pencil) => { const row = draftLine(index, heard); return (row.item_id ? row : chooseItem(row, item)).unit_price; };
    for (const end of ["poore 30 rupaye", "overall 30 rupaye", "in all 30 rupaye", "30 rupaye mein", "5 rupaye kam", "3 rupaye chhoot", "advance 30 rupaye", "30 rupaye dibbi", "30 rupaye lot", "sau ka 250 rupaye", "2.50", "chaar aane", "10 percent discount", "30 rupaye ka bill"]) {
      expect([end, picked(`10 natraj 621 pencil ${end}`)]).toEqual([end, null]);
    }
    for (const end of ["rate 3", "3 rupaye", "@3", "lal 3 rupaye", "badi wali rate 3", "3 rupaye bhaiya", "3 rupaye ke hisaab se", "rate 3 likh do"]) expect([end, picked(`10 natraj 621 pencil ${end}`)]).toEqual([end, 3]);
    // Before the pick a "pack" may be what the price is for. In this item's name it is its own.
    const tin = items.find(({ name }) => name === "DOMS HSC 12 TIN PACK");
    expect(picked("10 DOMS HSC 12 TIN PACK 40 rupaye", tin)).toBe(40);
    expect(picked("10 fevicol 250 gram 60 rupaye", items.find(({ id }) => id === 2817))).toBe(60);
    expect(picked("10 fevicol 250 gram 60 rupaye", items.find(({ id }) => id === 2816))).toBeNull();
  });

  test("the price of a piece is the rate of a line without a unit, when the item is sold in pieces", () => {
    const sold = (unit) => ({ id: 1, name: "Zebrano Marker", unit, sell_price: 20 });
    for (const end of ["3 rupaye piece", "3 rupaye nag", "3 rupaye each", "3 rupaye ek", "3 rupaye per pc", "piece ka 3 rupaye", "3 रुपये पीस"]) {
      const row = draftLine(index, `10 zebrano marker ${end}`);
      expect([end, chooseItem(row, sold("pc")).unit_price, chooseItem(row, sold("pcs")).unit_price]).toEqual([end, 3, 3]);
      // Of a packet, nobody can tell. "Each" and "ek" are one of whatever is counted.
      expect([end, chooseItem(row, sold("pkt")).unit_price]).toEqual([end, /each|ek$/.test(end) ? 3 : null]);
      expect(draftLine(index, `10 natraj 621 pencil ${end}`)).toMatchObject({ status: "sure", item_id: 1896, qty: 10, unit: "pc", unit_price: 3, rate_from: "said" });
    }
    expect(draftLine(index, "10 packet natraj 621 pencil 3 rupaye piece")).toMatchObject({ unit: "packet", unit_price: null });
    expect(draftLine(index, "10 darjan natraj 621 pencil 3 rupaye piece")).toMatchObject({ qty: 120, unit_price: 3 });
  });

  test("a unit said after the amount is the price's, whatever the item is called", () => {
    const named = (name) => items.find((item) => item.name.replace(/\s+/g, " ") === name);
    const [gum, gel, tube] = [named("DOMS FIXY FIX GUM JAR (50 Pcs)"), named("FLAIR GLASS GEL 10 PCS CARD"), items.find(({ name }) => /^AOC TUBE SR1 20ML YELLOW/.test(name))];
    const rate = (heard, item) => { const row = draftLine(index, heard); return (row.item_id === item.id ? row : chooseItem(row, item)).unit_price; };
    for (const [heard, item] of [
      ["दस पीस doms fixy fix gum सौ रुपये जार", gum], ["10 pcs doms fixy fix gum 100 rupaye jar", gum], ["10 pcs doms fixy fix gum jar ka 100 rupaye", gum], ["10 doms fixy fix gum jar 100 rupaye jar", gum], ["10 pcs doms fixy fix gum 100 rupaye ka jar", gum], ["10 pcs doms fixy fix gum ₹100/jar", gum],
      ["10 box flair glass gel 5 rupaye pcs", gel], ["10 packet flair glass gel 5 rupaye pcs", gel], ["10 packet flair glass gel 50 rupaye card", gel], ["10 packet flair glass gel card ka 50 rupaye", gel], ["10 packet aoc tube yellow ochre 120 rupaye tube", tube],
    ]) expect([heard, rate(heard, item)]).toEqual([heard, null]);
    // The line's own unit, and a unit before the amount that is the item's own word.
    for (const [heard, item, want] of [["10 jar doms fixy fix gum 100 rupaye jar", gum, 100], ["10 pcs flair glass gel 5 rupaye pcs", gel, 5], ["10 doms fixy fix gum jar 100 rupaye", gum, 100], ["10 doms fixy fix gum jar rate 100", gum, 100], ["10 flair glass gel 10 pcs card 5 rupaye", gel, 5]]) expect([heard, rate(heard, item)]).toEqual([heard, want]);
  });

  test("a rate the person typed is never taken away by the words", () => {
    const [pencil, picture] = [1896, 1897].map((id) => items.find((item) => item.id === id));
    const row = draftLine(index, "10 natraj pencil poore 30 rupaye");
    expect(chooseItem({ ...row, unit_price: 3 }, pencil)).toMatchObject({ unit_price: 3, rate_from: "said" });
    const typed = { ...chooseItem(row, pencil), unit_price: 30, rate_from: "said" };
    expect(chooseItem(typed, pencil)).toMatchObject({ unit_price: 30, rate_from: "said" }); // the page opened again
    expect(chooseItem({ ...typed, unit_price: 4 }, picture)).toMatchObject({ unit_price: 4, rate_from: "said" });
  });

  test("a unit the person changed survives picking another item", () => {
    const row = editRowUnit(draftLine(index, "10 pcs natraj 621 pencil"), "box");
    const picked = chooseItem(row, items.find((item) => item.id === 1439));
    expect(picked).toMatchObject({ item_id: 1439, qty: 10, unit: "box", unit_price: null, rate_from: null });
    // Untouched units still follow what was said, or the new item.
    expect(chooseItem(draftLine(index, "10 natraj 621 pencil"), items.find((item) => item.id === 1438)).unit).toBe("jar");
  });
});
