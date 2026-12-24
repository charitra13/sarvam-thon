import { describe, expect, test } from "bun:test";
import { buildIndex } from "../lib/catalog.js";
import { matchCustomer } from "../lib/customer-match.js";
import { parseLine } from "../lib/line.js";
import { draftLine } from "../lib/match.js";
import { readSpoken } from "../lib/spoken.js";
import rows from "./fixtures/catalog.json";

const index = buildIndex(rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price })));
const read = (text, context = {}) => readSpoken(text, { index, hasQuestion: true, hasLastRow: true, ...context });
// What a bill row made from each line would hold.
const lines = (text) => read(text).map((action) => {
  const { qty, name, printed_price, rate } = parseLine(action.text);
  return [action.type, qty, name, printed_price, rate];
});

describe("a rate said with its currency sign", () => {
  test.each([
    ["3 दर्जन Classmate copy rate ₹40", 36, "Classmate copy", 40],
    ["३ दर्जन क्लासमेट कॉपी रेट ₹40", 36, "क्लासमेट कॉपी", 40],
    ["10 natraj pencil rate rs 2.50", 10, "natraj pencil", 2.5],
    ["10 natraj pencil rate Rs. 40", 10, "natraj pencil", 40],
    ["10 natraj pencil @ ₹ 40", 10, "natraj pencil", 40],
  ])("%s", (text, qty, name, rate) => {
    expect(parseLine(text)).toMatchObject({ qty, name, rate });
  });
});

// ब and व are easily confused, by people and by the speech service.
describe("wala heard as bala", () => {
  test.each(["पच्चीस फेविकोल, पाँच बाला।", "पच्चीस फेविकोल पाँच बाले", "पच्चीस, पाँच बाली फेविकोल", "पच्चीस पाँच बाला फेविकोल", "पच्चीस फेविकोल पाँच रुपये बाला"])("%s", (text) => {
    expect(lines(text)).toEqual([["line", 25, "फेविकोल", 5, null]]);
  });
  test.each(["Pachees Fevicol, paanch bala.", "pachees Fevicol 5 bale", "pachees paanch bali Fevicol"])("%s", (text) => {
    expect(lines(text)).toEqual([["line", 25, "Fevicol", 5, null]]);
  });
  test("only straight after a number", () => {
    expect(lines("das Bala pencil")).toEqual([["line", null, "pencil", 10, null]]);
    expect(lines("das pencil Bala")).toEqual([["line", 10, "pencil Bala", null, null]]);
    expect(lines("पचास बालाजी रजिस्टर")).toEqual([["line", 50, "बालाजी रजिस्टर", null, null]]);
  });
});

// The speech service writes "teen rupaye" as "₹तीन".
describe("a currency sign before a number word", () => {
  test.each([
    ["दस नटराज पेंसिल रेट ₹दो", 10, "नटराज पेंसिल", null, 2],
    ["दस नटराज पेंसिल रेट ₹चालीस।", 10, "नटराज पेंसिल", null, 40],
    ["दस नटराज पेंसिल ₹चालीस", 10, "नटराज पेंसिल", null, 40],
    ["दस नटराज पेंसिल रेट ₹एक सौ बीस", 10, "नटराज पेंसिल", null, 120],
    ["दस नटराज पेंसिल रेट ₹ढाई", 10, "नटराज पेंसिल", null, 2.5],
    ["दस नटराज पेंसिल रेट ₹दो पचास पैसे", 10, "नटराज पेंसिल", null, 2.5],
    ["दस नटराज पेंसिल ₹दो रुपये पचास पैसे", 10, "नटराज पेंसिल", null, 2.5],
    ["10 natraj pencil rate ₹2 50 paise", 10, "natraj pencil", null, 2.5],
    ["दो सौ ₹पाँच वाला रबर", 200, "रबर", 5, null],
    ["दस पेंसिल ₹5 वाला", 10, "पेंसिल", 5, null],
  ])("%s", (text, qty, name, printed_price, rate) => {
    expect(parseLine(text)).toMatchObject({ qty, name, printed_price, rate });
  });
});

describe("a rate of only paise", () => {
  test.each(["das natraj pencil rate pachaas paise", "दस नटराज पेंसिल रेट पचास पैसे", "10 natraj pencil rate 50 paise", "दस नटराज पेंसिल रेट ₹पचास पैसे"])("%s", (text) => {
    expect(parseLine(text)).toMatchObject({ qty: 10, rate: 0.5 });
    expect(parseLine(text).name).toMatch(/^(natraj pencil|नटराज पेंसिल)$/);
  });
});

describe("a quantity said twice", () => {
  test.each(["sau do sau rubber", "सौ दो सौ रबर", "do sau teen sau rubber", "sau hazaar rubber"])("%s has no clear quantity", (text) => {
    expect(parseLine(text).qty).toBeNull();
  });
  test("bigger parts first is still one number", () => {
    expect(parseLine("do lakh pachaas hazaar teen sau rubber").qty).toBe(250300);
    expect(parseLine("एक हजार दो सौ पचास रबर").qty).toBe(1250);
  });
});

describe("lines", () => {
  test.each([
    ["सौ rubber Doms पांच वाला", 100, "rubber Doms", 5, null],
    ["sau rubber Doms paanch wala", 100, "rubber Doms", 5, null],
    ["दो सौ पांच वाला रबर", 200, "रबर", 5, null],
    ["do sau paanch wala rubber", 200, "rubber", 5, null],
    ["Sau rubber, Doms, paanch wala.", 100, "rubber Doms", 5, null],
    ["सौ रबर, डोम्स, पांच वाला।", 100, "रबर डोम्स", 5, null],
    ["हाँ सौ रबर", 100, "रबर", null, null],
    ["Haan, sau rubber", 100, "rubber", null, null],
    ["अच्छा दस natraj pencil rate दो रुपये पचास पैसे", 10, "natraj pencil", null, 2.5],
    ["Achha das natraj pencil rate do rupaye pachaas paise", 10, "natraj pencil", null, 2.5],
    ["Bhaiya pachaas Cello pen likh do", 50, "Cello pen", null, null],
    ["भैया, पचास सेलो पेन लिख दो।", 50, "सेलो पेन", null, null],
    ["3 दर्जन Classmate copy rate ₹40", 36, "Classmate copy", null, 40],
    ["तीन दर्जन क्लासमेट कॉपी रेट ₹40।", 36, "क्लासमेट कॉपी", null, 40],
    ["Haan haan, achha phir das natraj pencil likho.", 10, "natraj pencil", null, null],
    ["ओके और फिर दस नटराज पेंसिल लिखो", 10, "नटराज पेंसिल", null, null],
    ["das natraj pencil rate 2.50", 10, "natraj pencil", null, 2.5],
    ["दस नटराज पेंसिल रेट 2.50।", 10, "नटराज पेंसिल", null, 2.5],
  ])("%s", (text, qty, name, printed, rate) => {
    expect(lines(text)).toEqual([["line", qty, name, printed, rate]]);
  });
});

describe("commands", () => {
  test.each([
    ["Bill poora.", { type: "finish" }],
    ["बिल पूरा।", { type: "finish" }],
    ["bill pura", { type: "finish" }],
    ["Haan, bill poora ho gaya", { type: "finish" }],
    ["बिल पूरा हो गया।", { type: "finish" }],
    ["Pehla", { type: "answer", n: 1 }],
    ["पहला।", { type: "answer", n: 1 }],
    ["pehla wala", { type: "answer", n: 1 }],
    ["Doosra.", { type: "answer", n: 2 }],
    ["दूसरा वाला", { type: "answer", n: 2 }],
    ["दूसरा बाला", { type: "answer", n: 2 }],
    ["teesra", { type: "answer", n: 3 }],
    ["तीसरा वाला।", { type: "answer", n: 3 }],
    ["doosri wali", { type: "answer", n: 2 }],
    ["पहली वाली", { type: "answer", n: 1 }],
    ["first", { type: "answer", n: 1 }],
    ["Second wala", { type: "answer", n: 2 }],
    ["सेकंड", { type: "answer", n: 2 }],
    ["थर्ड वाला", { type: "answer", n: 3 }],
    ["Hata do", { type: "remove" }],
    ["हटा दो।", { type: "remove" }],
    ["hatao", { type: "remove" }],
    ["mita do", { type: "remove" }],
    ["मिटा दो", { type: "remove" }],
    ["Delete.", { type: "remove" }],
    ["डिलीट", { type: "remove" }],
    ["Nahi, do sau", { type: "qty", qty: 200 }],
    ["नहीं, दो सौ।", { type: "qty", qty: 200 }],
    ["Galat, dhai sau", { type: "qty", qty: 250 }],
    ["गलत दो सौ पचास", { type: "qty", qty: 250 }],
    ["Nahi nahi bhaiya, 1,200.", { type: "qty", qty: 1200 }],
    ["nahi 2", { type: "qty", qty: 2 }],
    ["Rate teen rupaye", { type: "rate", unit_price: 3 }],
    ["रेट तीन रुपये।", { type: "rate", unit_price: 3 }],
    ["Rate 2.50.", { type: "rate", unit_price: 2.5 }],
    ["rate do rupaye pachaas paise", { type: "rate", unit_price: 2.5 }],
    ["रेट ₹40", { type: "rate", unit_price: 40 }],
    ["रेट ₹तीन।", { type: "rate", unit_price: 3 }],
    ["रेट ₹दो", { type: "rate", unit_price: 2 }],
    ["रेट ₹एक सौ बीस", { type: "rate", unit_price: 120 }],
    ["रेट ₹दो पचास पैसे।", { type: "rate", unit_price: 2.5 }],
    ["Party Verma Book Depot", { type: "customer", name: "Verma Book Depot" }],
    ["पार्टी वर्मा बुक डिपो", { type: "customer", name: "वर्मा बुक डिपो" }],
    ["Achha, customer: Verma & Sons.", { type: "customer", name: "Verma & Sons" }],
    ["कस्टमर, वर्मा बुक डिपो।", { type: "customer", name: "वर्मा बुक डिपो" }],
    ["Party Gupta 99 Store", { type: "customer", name: "Gupta 99 Store" }],
    ["Party Shri Ram aur Sons", { type: "customer", name: "Shri Ram aur Sons" }],
    ["Party M/s. 4 Star Pencil Traders", { type: "customer", name: "M/s. 4 Star Pencil Traders" }],
    ["पार्टी तीन मूर्ति स्टोर, नं. 2 बाज़ार", { type: "customer", name: "तीन मूर्ति स्टोर, नं. 2 बाज़ार" }],
  ])("%s", (text, action) => {
    expect(read(text)).toEqual([{ ...action, text }]);
  });
});

describe("two lines in one breath", () => {
  test.each([
    ["Sau rubber Doms paanch wala, do sau Nataraj pencil", [[100, "rubber Doms", 5], [200, "Nataraj pencil", null]]],
    ["सौ रबर डोम्स पांच वाला, दो सौ नटराज पेंसिल।", [[100, "रबर डोम्स", 5], [200, "नटराज पेंसिल", null]]],
    ["सौ रबर डोम्स पांच वाला। दो सौ नटराज पेंसिल।", [[100, "रबर डोम्स", 5], [200, "नटराज पेंसिल", null]]],
    ["Sau rubber Doms aur do sau Nataraj pencil", [[100, "rubber Doms", null], [200, "Nataraj pencil", null]]],
    ["सौ रबर और दो सौ पेंसिल और पचास पेन लिख दो।", [[100, "रबर", null], [200, "पेंसिल", null], [50, "पेन", null]]],
    ["Haan sau rubber likh do, phir do sau, Nataraj, pencil", [[100, "rubber", null], [200, "Nataraj pencil", null]]],
    ["Sau rubber, paanch wala Doms, do sau pencil", [[100, "rubber Doms", 5], [200, "pencil", null]]],
    // The same item twice, where the second quantity is also a number in the first item's name.
    ["10 doms pencil 12 shades, 12 doms pencil", [[10, "doms pencil 12 shades", null], [12, "doms pencil", null]]],
  ])("%s", (text, expected) => {
    expect(lines(text)).toEqual(expected.map(([qty, name, printed]) => ["line", qty, name, printed, null]));
  });

  test.each([
    ["sau rubber aur pencil", 100, "rubber aur pencil"],
    ["10 DRAWING BOOK (WHITE), 16 Pages 503", 10, "DRAWING BOOK (WHITE) 16 Pages 503"],
    ["10 KAVYA ALEKHAN KALA 11, 12", 10, "KAVYA ALEKHAN KALA 11 12"],
    ["दस DRAWING BOOK (WHITE), सोलह Pages पांच सौ तीन", 10, "DRAWING BOOK (WHITE) सोलह Pages पांच सौ तीन"],
    ["Nataraj pencil, do darjan", 24, "Nataraj pencil"],
    ["sau paper weight No. 150 bada", 100, "paper weight No 150 bada"],
    ["सौ पेपर वेट नं. 150 बड़ा", 100, "पेपर वेट नं 150 बड़ा"],
    ["sau rubber Rs. 5 Doms", 100, "rubber Doms", 5],
  ])("stays one line: %s", (text, qty, name, rate = null) => {
    expect(lines(text)).toEqual([["line", qty, name, null, rate]]);
  });

  test("a customer and then a line", () => {
    expect(read("पार्टी वर्मा बुक डिपो, सौ रबर डोम्स।")).toEqual([
      { type: "customer", name: "वर्मा बुक डिपो", text: "पार्टी वर्मा बुक डिपो" },
      { type: "line", text: "सौ रबर डोम्स" },
    ]);
  });
});

// What each action would put on the bill: the customer's name, or the item, quantity, rate and status of a row.
const rowsOf = (text, context) => read(text, context).map((action) => {
  if (action.type !== "line") return action.type === "customer" ? ["customer", action.name] : [action.type];
  const { qty, name, unit_price, status } = draftLine(index, action.text);
  return [status, qty, name, unit_price];
});

describe("a pause between two parts wins over reading the clip as one", () => {
  const recit = ["sure", 10, "Doms Recit 5 Eraser", 6.12];
  const pencil = ["sure", null, "Natraj Pencil 621", 2.76];
  test.each([
    // "पाँच" is not the 5 of "Doms Recit 5 Eraser", and its rate is not the first line's.
    ["दस डोम्स रेसिट। पाँच पीस रबर रेट तीन रुपये।", [recit, ["ask", 5, "रबर", 3]]],
    ["दस डोम्स रेसिट, पाँच रबर रेट तीन रुपये", [recit, ["ask", 5, "रबर", 3]]],
    ["दस डोम्स रेसिट।पाँच पीस रबर", [recit, ["ask", 5, "रबर", null]]],
    ["सौ doms fusion pencil. नटराज पेंसिल छः सौ इक्कीस", [["sure", 100, "DOMS FUSION PENCIL 12%", 4.09], pencil]],
    ["नटराज पेंसिल छः सौ इक्कीस, सौ doms fusion pencil", [pencil, ["sure", 100, "DOMS FUSION PENCIL 12%", 4.09]]],
    ["sau rubber Doms paanch wala. bill poora", [["ask", 100, "rubber Doms 5/-", null], ["finish"]]],
    ["सौ रबर, बिल पूरा हो गया।", [["ask", 100, "रबर", null], ["finish"]]],
    ["sau rubber. party Verma Book Depot", [["ask", 100, "rubber", null], ["customer", "Verma Book Depot"]]],
    ["party Verma Book Depot. bill poora", [["customer", "Verma Book Depot"], ["finish"]]],
    ["hata do, sau rubber", [["remove"], ["ask", 100, "rubber", null]]],
    // A strong match is a line, also without a quantity.
    ["पार्टी वर्मा बुक डिपो, नटराज पेंसिल छः सौ इक्कीस", [["customer", "वर्मा बुक डिपो"], pencil]],
    ["party Verma Book Depot, rubber Doms rate teen rupaye", [["customer", "Verma Book Depot"], ["ask", null, "rubber Doms", 3]]],
    ["party Verma Book Depot, do sau, paanch wala, rubber", [["customer", "Verma Book Depot"], ["ask", 200, "rubber 5/-", null]]],
    // The rate stays with the words it was said with.
    ["das notebook। Shivalal long notebook ₹चालीस", [["ask", 10, "notebook", null], ["ask", null, "Shivalal long notebook", 40]]],
    ["sau rubber, sau 25 natraj pencil rate 3", [["ask", 100, "rubber", null], ["ask", null, "sau 25 natraj pencil", 3]]],
    ["do sau Chawla Ladger 7 No. do darjan DORI rate 3", [["sure", 200, "Chawla Ladger Laderbinding  7 No", 250.01], ["sure", 24, "DORI", 3]]],
    // The comma is the item's own.
    ["party Teen Murti Store bees PRACTICAL PHYSICS, 144 Pages 622 rate 40", [["customer", "Teen Murti Store"], ["sure", 20, "PRACTICAL PHYSICS, 144 Pages  622", 40]]],
    // Surnames and other names that are also numbers.
    ["party Mohan Das, sau natraj pencil chhe sau ikkis", [["customer", "Mohan Das"], ["sure", 100, "Natraj Pencil 621", 2.76]]],
    ["party Hira Lakh, do sau natraj pencil 621", [["customer", "Hira Lakh"], ["sure", 200, "Natraj Pencil 621", 2.76]]],
    ["party Ram Sau. das natraj pencil 621", [["customer", "Ram Sau"], ["sure", 10, "Natraj Pencil 621", 2.76]]],
    ["party Mohan Das, natraj pencil 621", [["customer", "Mohan Das"], pencil]],
    ["party Mohan Das Stationers sau natraj pencil 621", [["customer", "Mohan Das Stationers"], ["sure", 100, "Natraj Pencil 621", 2.76]]],
  ])("%s", (text, expected) => {
    expect(rowsOf(text)).toEqual(expected);
  });

  test("a clip that could be cut in two places, or not at all, is only heard", () => {
    for (const text of [
      "party Mohan Das sau natraj pencil 621", "sau rubber bees PRACTICAL PHYSICS, 144 Pages 622 rate 40", "paanch DAYTONA BLK/GLD. BALLPEN 200 (PARI) rate 3 sau rubber",
      // Is this the rate of what came before it, or after?
      "sau rubber, rate teen rupaye doms fusion pencil", "सौ रबर, ₹तीन doms fusion pencil", "sau rubber, teen rupaye doms fusion pencil",
      // A size with no name.
      "10 13x16 No 5 rate 3. doms fusion pencil",
      "party Kishan Nau bees PRACTICAL PHYSICS, 144 Pages 622 rate 40", "party Verma sau rubber Doms", "party Ram Lakh do rubber", "party Verma Nau Chandi", "पार्टी मोहन दस रबर",
      // One item with a pause in its name, or two lines.
      "10 doms, fusion pencil", "दस डोम्स रेसिट। रबर रेट तीन रुपये", "दस डोम्स रेसिट, पाँच पीस", "दस डोम्स रेसिट, पाँच",
    ]) expect(read(text)).toEqual([{ type: "unsure", text }]);
  });

  test("a correction after something else in the clip can't tell which line it is about", () => {
    for (const [text, rest] of [["sau rubber, hata do", "hata do"], ["hata do, hata do", "hata do"], ["sau rubber. pehla", "pehla"], ["party Verma Book Depot, rate teen rupaye", "rate teen rupaye"]]) {
      const actions = read(text);
      expect([text, actions.length, actions[1]]).toEqual([text, 2, { type: "unsure", text: rest }]);
    }
  });

  test("a name with a comma of its own stays whole", () => {
    for (const [text, id] of [["10 DRAWING BOOK (WHITE), 16 Pages 503", 1799], ["10 KAVYA ALEKHAN KALA 11, 12", 344], ["10 ROYAL E/B SINGLE LINE, 116 Pages 204", 1982], ["10 PRACTICAL PHYSICS, 144 Pages 622", 1969]]) {
      expect(read(text)).toEqual([{ type: "line", text }]);
      expect(draftLine(index, text)).toMatchObject({ item_id: id, qty: 10 });
    }
  });
});

// Every pair is compared with its two parts read alone. A clip may give the same, or ask, but never puts
// anything on the bill that neither part would.
describe("two parts in one clip read as they do alone, or ask", () => {
  const LINES = [
    "sau rubber Doms", "दस डोम्स रेसिट", "पाँच पीस रबर रेट तीन रुपये", "do sau natraj pencil chhe sau ikkis", "नटराज पेंसिल छः सौ इक्कीस", "10 8628 sketch book @2 पचास",
    "do darjan DORI rate do pachaas", "Shivalal long notebook 5 rupaye", "das Lac Stick chapda", "सौ बहत्तर DUSTER JOHNY", "bees PRACTICAL PHYSICS, 144 Pages 622 rate 40", "kainchi 10 pcs",
  ];
  const NAMES = ["Mohan", "Mohan Das", "Ram Sau", "Hira Lakh", "Kishan Nau", "Do Bhai Stores", "Gupta 99 Store", "Sector 14 Book Depot", "24 Seven Stationers", "मोहन दस", "वर्मा बुक डिपो"];
  const customers = NAMES.map((name, i) => ({ id: i + 1, name }));
  const party = (name) => `${/[a-z]/i.test(name) ? "party" : "पार्टी"} ${name}`;
  const PAUSES = [", ", "। ", ". ", "।"];

  const outcome = (text) => readSpoken(text, { index }).map((action) => {
    if (action.type === "line") {
      const { status, qty, unit, item_id, choices, unit_price } = draftLine(index, action.text);
      return { type: "line", status, qty, unit, item: item_id ?? choices.map((c) => c.id).join(), unit_price };
    }
    return action.type === "customer" ? { type: "customer", customer: matchCustomer(customers, action.name).customer?.name ?? null } : { type: action.type };
  });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const isOpen = (r) => r.type === "unsure" || r.customer === null || (r.type === "line" && (r.status !== "sure" || r.qty === null || r.unit_price === null));
  const isSaid = (r, alone) => r.type === "unsure" || r.customer === null || alone.some((x) => same(x, r)
    || (isOpen(r) && r.type === "line" && (r.qty === null || x.qty === r.qty) && (r.unit_price === null || x.unit_price === r.unit_price)));

  const pairs = {
    "line and line": LINES.flatMap((a) => LINES.map((b) => [a, b])),
    "customer and line": NAMES.flatMap((name) => LINES.map((b) => [party(name), b])),
    "line and customer": LINES.map((a, i) => [a, party(NAMES[i % NAMES.length])]),
    "anything and bill poora": [...LINES, ...NAMES.map(party)].map((a, i) => [a, i % 2 ? "bill poora" : "बिल पूरा"]),
  };
  test.each(Object.entries(pairs))("%s", (_, list) => {
    const alone = new Map(list.flat().map((text) => [text, outcome(text)]));
    const silent = [];
    list.forEach(([a, b], i) => {
      const text = `${a}${PAUSES[i % PAUSES.length]}${b}`;
      const [clip, parts] = [outcome(text), [...alone.get(a), ...alone.get(b)]];
      if (!same(clip, parts) && !(clip.some(isOpen) && clip.every((r) => isSaid(r, parts)))) silent.push([text, clip, parts]);
    });
    expect(silent).toEqual([]);
  }, 60000);

  test("a customer and a line without a pause", () => {
    const silent = [];
    for (const name of NAMES) for (const line of LINES) {
      const text = `${party(name)} ${line}`;
      const [clip, parts] = [outcome(text), [...outcome(party(name)), ...outcome(line)]];
      if (!same(clip, parts) && !(clip.some(isOpen) && clip.every((r) => isSaid(r, parts)))) silent.push([text, clip, parts]);
    }
    expect(silent).toEqual([]);
  }, 60000);
});

describe("the first line said in one breath with the customer", () => {
  test.each([
    // No item is called kainchi, with or without a pause before it.
    ["पार्टी वर्मा बुक डिपो, दस कैंची", "वर्मा बुक डिपो", "दस कैंची"],
    ["पार्टी वर्मा बुक डिपो दस कैंची", "वर्मा बुक डिपो", "दस कैंची"],
    ["party Verma Book Depot sau rubber Doms", "Verma Book Depot", "sau rubber Doms"],
    ["Haan party Verma Book Depot dhai sau rubber Doms paanch wala likh do", "Verma Book Depot", "dhai sau rubber Doms paanch wala"],
    ["party Verma aur das kainchi", "Verma", "das kainchi"],
    ["party Verma, Rampur, das kainchi", "Verma, Rampur", "das kainchi"],
    ["party Verma Book Depot, kainchi 10 pcs", "Verma Book Depot", "kainchi 10 pcs"],
    ["party Verma Book Depot paanch wala rubber Doms", "Verma Book Depot", "paanch wala rubber Doms"],
    ["party Verma Book Depot das school register", "Verma Book Depot", "das school register"],
    ["party Gupta 99 Store sau rubber Doms", "Gupta 99 Store", "sau rubber Doms"],
    ["पार्टी सेक्टर 14 बुक डिपो सौ रबर डोम्स", "सेक्टर 14 बुक डिपो", "सौ रबर डोम्स"],
    ["Party Do Bhai Stores sau rubber Doms", "Do Bhai Stores", "sau rubber Doms"],
  ])("%s", (text, name, line) => {
    expect(read(text)).toMatchObject([{ type: "customer", name }, { type: "line", text: line }]);
  });

  test("a quantity that is not clear is still heard", () => {
    for (const [text, rest] of [["party Verma Book Depot sau 25 natraj pencil", "sau 25 natraj pencil"], ["party Verma Book Depot dhai kainchi", "dhai kainchi"]]) {
      expect(read(text)).toMatchObject([{ type: "customer", name: "Verma Book Depot" }, { type: "unsure", text: rest }]);
    }
    // Nothing says where the name ends here.
    const text = "party Verma Book Depot kainchi 10 pcs";
    expect(read(text)).toEqual([{ type: "unsure", text }]);
  });

  test.each([
    "Sector 14 Book Depot", "सेक्टर चौदह बुक डिपो", "24 Seven Stationers", "Do Bhai Stores", "दो भाई स्टोर", "Gupta 99 Store Rampur", "Ram Das Book Depot", "Verma Do Bhai Traders",
    "Sector 14 Gupta", "A 1 Stationery", "Shri 108 Mahavir Traders", "Class One Public School", "Gupta 99 Paper House", "Hotel 24", "Shri Ram aur Do Bhai Stores", "GIC No. 2 Inter College",
  ])("a number in the customer's name: %s", (name) => {
    for (const text of [`Party ${name}`, `Party, ${name}`]) expect(read(text)).toEqual([{ type: "customer", name, text }]);
  });
});

describe("a command word inside a line is part of the line", () => {
  test.each([
    ["10 first aid box", 10, "first aid box"],
    ["das Doms Second Pencil", 10, "Doms Second Pencil"],
    ["sau party popper", 100, "party popper"],
    ["पचास बिल बुक", 50, "बिल बुक"],
    ["do rubber", 2, "rubber"],
  ])("%s", (text, qty, name) => {
    expect(lines(text)).toEqual([["line", qty, name, null, null]]);
  });
});

describe("a line without a quantity", () => {
  test.each(["natraj 621 pencil", "rubber Doms paanch wala", "रबर डोम्स रेट तीन रुपये"])("%s", (text) => {
    expect(read(text)).toEqual([{ type: "line", text }]);
  });
});

describe("unsure", () => {
  test.each([
    "Haan bolo bhaiya kya chahiye", "हाँ बोलो भैया क्या चाहिए?",
    "Haan achha.", "और", "likh do",
    "Party.", "पार्टी", "customer bhaiya",
    // "do" is also "give", and a number with no name is not an item.
    "do", "दो", "ek", "teen", "haan do", "sau", "paanch wala", "nahi do", "नहीं दो।", "rate do", "रेट दो",
    // "Nahi" and something else corrects a line in a way only a person can apply.
    "nahi chahiye", "Nahi, sau rubber Doms", "नहीं, सौ रबर डोम्स", "nahi rate teen rupaye", "nahi do packet",
    "nahi do darjan", "nahi 1,5", "नहीं, 1,5", "rate 2,50", "रेट ₹2,50", "नहीं सौ रेट शून्य", "nahi 100 rate 2.555", "nahi 100 rate", "nahi sau zero wala", "nahi 100 ₹0", "nahi das, sau", "nahi das sau", "nahi paanch wala", "nahi, sau sath", "nahi, dhai", "sau nahi do sau rubber", "सौ रबर, नहीं, दो सौ रबर",
    "rate", "teen rupaye rate", "rate teen rupaye kar do", "rate teen rupaye, sau rubber", "rate teen wala", "rate zero", "rate 3 50", "bill", "bill do", "pehla sau", "hata do rubber",
    // Two quantities for one name.
    "Sau, do sau rubber", "सौ, पचास रबर", "sau aur pachaas rubber", "sau rubber, do sau", "sau do sau rubber",
    "rubber Doms", "ਸੌ rubber", "ਸੌ hata do",
  ])("%s", (text) => {
    expect(read(text)).toEqual([{ type: "unsure", text }]);
  });

  test.each([
    ["pehla", { hasQuestion: false }], ["दूसरा वाला", { hasQuestion: false }],
    ["hata do", { hasLastRow: false }], ["Nahi, do sau", { hasLastRow: false }], ["Rate teen rupaye", { hasLastRow: false }],
  ])("nothing to act on: %s", (text, context) => {
    expect(read(text, context)).toEqual([{ type: "unsure", text }]);
  });

  test("silence is nothing at all", () => {
    for (const text of ["", "  ", "।", " . ", null, undefined]) expect(read(text)).toEqual([]);
  });
});
