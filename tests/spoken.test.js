import { describe, expect, spyOn, test } from "bun:test";
import { buildIndex, isHeardRate } from "../lib/catalog.js";
import { matchCustomer } from "../lib/customer-match.js";
import { parseLine, toAsciiDigits } from "../lib/line.js";
import { chooseItem, draftLine, rememberedName } from "../lib/match.js";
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
    expect(parseLine("nabbe hazaar teen sau rubber").qty).toBe(90300);
    expect(parseLine("do lakh pachaas hazaar teen sau rubber").qty).toBeNull();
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
    ["पार्टी तीन मूर्ति स्टोर नं. 2 बाज़ार", { type: "customer", name: "तीन मूर्ति स्टोर नं. 2 बाज़ार" }],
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

// Two parts said 300 to 850 ms apart, as the voice service wrote them. It usually leaves out the pause.
describe("two things in one clip without a pause mark", () => {
  const ask = (qty, name, rate = null) => ["ask", qty, name, rate];
  test.each([
    ["दस डोम्स रेसेट पाँच पीस रबर रेब तीन रुपये।", [["sure", 10, "Doms Recit 5 Eraser", 6.12], ask(5, "रबर", 3)]],
    ["दस डोम्स रेसेट पाँच पीस रबर रेब तीन रुपये", [["sure", 10, "Doms Recit 5 Eraser", 6.12], ask(5, "रबर", 3)]],
    ["बीस नटराज पेंसिल, दस सेलोपेन।", [ask(20, "नटराज पेंसिल"), ask(10, "सेलोपेन")]],
    ["सो क्लासमेट कॉपी पचास हेवेकोल।", [["unsure"]]],
    ["दो दर्जन कैमलिन स्केच पेन तीन पैकेट डोम्स पेंसिल", [ask(24, "कैमलिन स्केच पेन"), ask(3, "डोम्स पेंसिल")]],
    ["पार्टी वर्मा बुथ डिपो सो नटराज पेंसिल", [["customer", "वर्मा बुथ डिपो"], ["unsure"]]],
    ["पार्टी वर्मा बुथ डिपो। सो नटराज पेंसिल।", [["customer", "वर्मा बुथ डिपो"], ["unsure"]]],
    // 20 rupees and ten rubbers, or 20.10.
    ["पच्चीस लक्सर मार्कर रेट बीस रुपये दस अप्सरा रबर", [["unsure"]]],
    ["पच्चीस लक्सर मार्कर रेट बीस रुपये। दस अप्सरा रबर।", [ask(25, "लक्सर मार्कर", 20), ask(10, "अप्सरा रबर")]],
  ])("%s", (text, expected) => {
    expect(rowsOf(text)).toEqual(expected);
  });

  test("signs of a second thing are never one question", () => {
    for (const text of [
      "das natraj pencil bees cello pen", "sau classmate copy pachaas hevekol", "sau classmate copy pachaas pcs", "do darjan camlin sketch pen kainchi 10 pcs", "kainchi 10 pcs kainchi 10 pcs", // a second quantity
      "das natraj pencil rate teen rupaye doms rubber", "das natraj pencil ₹3 doms rubber", "sau rubber Doms paanch wala natraj pencil", // a rate or price between two names
      "das natraj pencil doms rubber", "sau rubber natraj pencil", "sau rubber aur pencil", "natraj pencil 621 doms fusion pencil", // two items
      "bees packet Half Cashbook No Premier white board", "do darjan Cashbook Premier white board", "paanch pcs Camlin Premium Sketch Iberry Sheet 5 rupaye", // the same, sharing words
      "Four Flap File 100 pcs paanch pcs doms rubber", "sau Hard Bond Register No 2 Pkt Notebook 15+", "sau Gagan Register No - 10 Pkt Notebook 18+", "do sau Flair Play 0.7mm Hexa Ballpen 20 pcs box rate 3", // numbers of the names
      "paanch natraj pencil rate zero 20409 Single Rules B5-300", "premier synthetic glue 100ml tape teen sau wala", "tape teen sau wala aman colour strokes 100 pcs", // a rate or price in between
      "sau Kool Fusion nau sau do darjan doms rubber", "dhai sau B B Sasya Easy Notes English 80/- rate 3", // 902 dozen, or 900 and 2
      "dhai sau Khavru Copy No Notebook No 400 pg", "sau doms coloured chalk rate 3। (210 No) 10x14 @2.50", "do sau 72 duster johny (210 No) 10x14 @2.50",
      "party Sharma sau Lucent Navodaya Vidyalaya", "पार्टी मोहन दास tape 12mm 90mtr", "party Verma natraj pencil", "party Mohan Das rubber", "पार्टी मोहन नटराज पेंसिल", // an item in the customer's name
    ]) expect(read(text)).toEqual([{ type: "unsure", text }]);
    // The second number is a pack inside the second item's name, so the cut is not there.
    expect(read("sau Camlin Office Hilighter paanch Click Tron Rt Ballpen (30 Pcs Display) rate 3")).toMatchObject([{ type: "unsure" }]);
    // A name doesn't end in "No", have a brand and a number or a long code in it, or go on after "School" as a book does.
    for (const text of ["party Ram H.B Nanda No", "party Ram Secondary School Mathematics - 10th", "party Sharma Houser Q -10", "पार्टी मोहन दास Nd12079 Maths 12th"]) expect(read(text)).toEqual([{ type: "unsure", text }]);
    expect(read("party Verma Book Depot Nd12079 Maths 12th")).toMatchObject([{ type: "customer", name: "Verma Book Depot" }, { type: "line", text: "Nd12079 Maths 12th" }]);
    expect(rowsOf("party Verma Book Depot natraj pencil 621")).toEqual([["customer", "Verma Book Depot"], ["sure", null, "Natraj Pencil 621", 2.76]]);
    expect(rowsOf("sau rubber Doms paanch wala do packet natraj pencil")).toEqual([ask(100, "rubber Doms 5/-"), ask(2, "natraj pencil")]);
    expect(rowsOf("sau natraj pencil rate 3 rupaye do sau rubber Doms")).toEqual([ask(100, "natraj pencil", 3), ask(200, "rubber Doms")]);
  });

  const unsure = (...texts) => { for (const text of texts) expect(read(text)).toEqual([{ type: "unsure", text }]); };

  test("a command is looked for before any item, wherever it is said", () => {
    unsure(
      "10 pen delete", "10 pen डिलीट", "10 ballpen delete", "100 doms fusion pencil hata do", "10 natraj 621 pencil pehla", "10 pen first", "10 pen party Gupta Traders", "दस नटराज 621 पेंसिल पार्टी वर्मा बुक डिपो",
      "hatao kainchi 10 pcs", "pehla kainchi 10 pcs", "पहला दस नटराज 621 पेंसिल", "bill poora sau rubber",
      "party Verma Book Depot hata do", "party Verma Book Depot pehla", "party Verma Book Depot party Gupta Traders", "party Mohan Das party Gupta Traders", "party Verma Book Depot nahi do sau",
    );
    // Finishing saves nothing, so it may be cut off at the end.
    expect(rowsOf("sau rubber Doms paanch wala bill poora")).toEqual([ask(100, "rubber Doms 5/-"), ["finish"]]);
    expect(rowsOf("सौ नटराज 621 पेंसिल बिल पूरा हो गया")).toEqual([["sure", 100, "Natraj Pencil 621", 2.76], ["finish"]]);
    expect(rowsOf("party Verma Book Depot bill poora")).toEqual([["customer", "Verma Book Depot"], ["finish"]]);
    expect(rowsOf("10 natraj 621 pencil 20 cello pen bill poora")).toEqual([["unsure"], ["finish"]]);
  });

  test("a second number that no one item explains is a second thing", () => {
    unsure(
      "दस डोम्स पेंसिल सौ मार्कर", "10 doms pencil 100 marker rate 5", "10 cello pen 5 marker rate 20", "10 doms pencil 100 stapler 45 rupaye", "पचास हेवेकोल 10 natraj pencil rate 2.50", "बीस नटराज पेंसिल दस सेलोपेन",
      "100 doms fusion pencil 12 file", "10 A4 20 pencil", "10 rubber 100", "sau rubber Doms paanch wala 200", "10 doms pencil 10 wala, paanch wala", "10 natraj pencil rate 5,100 pcs pen", "do darjan Max Addond 500g x 48pcs rate do pachaas natraj sharpner 621",
    );
    expect(rowsOf("party Verma Book Depot 10 party popper")).toEqual([["customer", "Verma Book Depot"], ask(10, "party popper")]);
    for (const text of ["10 kainchi", "kainchi 10 pcs rate ₹40", "20 Reynolds 045 pen", "sau A4 rim", "10 Max Addond 500g x 48pcs"]) expect([text, read(text)]).toEqual([text, [{ type: "line", text }]]);
    expect(rowsOf("paanch Drum COMP,FOR 2612A/88a")).toEqual([["sure", 5, "Drum COMP,FOR 2612A/88a", 50.85]]);
  });

  test("a comma or a full stop next to a number needs no space after it", () => {
    expect(rowsOf("10 pen,20 pencil")).toEqual([ask(10, "pen"), ask(20, "pencil")]);
    expect(rowsOf("10 pen.20 pencil")).toEqual([ask(10, "pen"), ask(20, "pencil")]);
    expect(rowsOf("10 pen,10 natraj pencil rate 2.50")).toEqual([ask(10, "pen"), ask(10, "natraj pencil", 2.5)]);
    expect(rowsOf("रबर 10 पीस,पेंसिल 2 दर्जन")).toEqual([ask(10, "रबर"), ask(24, "पेंसिल")]);
    expect(rowsOf("party Verma Book Depot,bill poora")).toEqual([["customer", "Verma Book Depot"], ["finish"]]);
    expect(rowsOf("1,200 natraj 621 pencil Rs.5")).toEqual([["sure", 1200, "Natraj Pencil 621", 5]]);
    expect(read("10 natraj 621 pencil rate 2,50")).toEqual([{ type: "line", text: "10 natraj 621 pencil rate 2,50" }]);
  });

  test("aur before a rate or a price is not a second thing", () => {
    expect(rowsOf("kainchi 10 pcs aur rate ₹40")).toEqual([["none", 10, "kainchi", 40]]);
    expect(rowsOf("sau rubber Doms aur 5 wala")).toEqual([ask(100, "rubber Doms 5/-")]);
  });

  test("a number after the end of a shop's name is not part of it", () => {
    expect(rowsOf("party Verma Book Depot aur 10 copy stall")).toEqual([["customer", "Verma Book Depot"], ask(10, "copy stall")]);
    expect(rowsOf("party Verma Book Depot do sau")).toEqual([["customer", "Verma Book Depot"], ["unsure"]]);
    // No shop is called "Verma and 10 Paper Mart". "Gupta 99 Store" and "Shri Ram aur Do Bhai Stores" are names.
    unsure("party Gupta do sau", "party Verma aur 10 paper mart", "पार्टी मोहन दास और 10 book depot");
    for (const name of ["14 Book Depot", "Sector 24 Book Shop", "Verma Book Depot"]) expect(rowsOf(`party ${name}`)).toEqual([["customer", name]]);
  });

  test("what follows a pause after the customer is never part of the name", () => {
    for (const [text, name, rest] of [
      ["party Verma Book Depot, hevekol", "Verma Book Depot", "hevekol"], ["party Verma, do sau", "Verma", "do sau"], ["पार्टी वर्मा बुक डिपो। नटराज पेंसिल", "वर्मा बुक डिपो", "नटराज पेंसिल"],
    ]) expect(read(text)).toEqual([{ type: "customer", name, text: text.split(/[,।]/)[0] }, { type: "unsure", text: rest }]);
    expect(rowsOf("party Verma, Rampur, das kainchi")).toEqual([["customer", "Verma"], ["unsure"], ["none", 10, "kainchi", null]]);
    // Not even when it goes on as a shop's or a school's name does.
    expect(rowsOf("party Verma, Book Depot")).toEqual([["customer", "Verma"], ["unsure"]]);
    expect(rowsOf("party Mohan। sau Lucent Navodaya Vidyalaya")).toEqual([["customer", "Mohan"], ["sure", 100, "Lucent Navidaya Vidyalaya", 274.05]]);
  });

  test("one item with a number, or a word nobody knows, stays one line", () => {
    for (const text of [
      // The voice service heard "rate" as these.
      "तीन दर्जन क्लासमेट कॉपी रेप चालीस रुपये", "Teen darjan classmate copy rep chaalis rupaye", "3 दर्जन classmate copy rep ₹40", "पाँच पीस रबर रेब तीन रुपये",
      "150 Camlin sketch pen", "Dedh sau Camlin sketch pen", "das natraj 621 pencil", "दस नटराज छः सौ इक्कीस पेंसिल", "10 doms pencil 12 shades", "sau paper weight No. 150 bada", "das doms eraser purple", "pachaas Cello pen", "50 classmate notebook",
      "10 kangaro white glue", "10 Premier 3 yard tape bada", "das natraj pencil do rupaye pachaas", "das natraj pencil rate 2,50", "10 chirag slate pencil blue", "दस कैमलिन स्केच पेन", "das Paras EVR Ballpen pachaas pcs jar", "10 natraj rate 3 pencil", "sau rubber paanch wala Doms", "दस Subodh All in One छह", "das rubber eraser doms",
    ]) expect(read(text)).toEqual([{ type: "line", text }]);
    for (const name of ["Star Pencil Traders", "Natraj Book Depot", "Sharma Paper House", "Gupta Book Depot Belwa Bazar", "Camlin Pen Corner"]) {
      expect(read(`party ${name}`)).toEqual([{ type: "customer", name, text: `party ${name}` }]);
    }
  });
});

// Every pair is compared with its two parts read alone. A clip may give the same, or be heard and not used. It
// never puts anything on the bill that neither part would, and never makes one question out of two parts.
describe("two parts in one clip read as they do alone, or ask", () => {
  const LINES = [
    "sau rubber Doms", "दस डोम्स रेसिट", "पाँच पीस रबर रेट तीन रुपये", "do sau natraj pencil chhe sau ikkis", "नटराज पेंसिल छः सौ इक्कीस", "10 8628 sketch book @2 पचास",
    "do darjan DORI rate do pachaas", "Shivalal long notebook 5 rupaye", "das Lac Stick chapda", "सौ बहत्तर DUSTER JOHNY", "bees PRACTICAL PHYSICS, 144 Pages 622 rate 40", "kainchi 10 pcs",
    "दस डोम्स रेसेट", "दो दर्जन कैमलिन स्केच पेन", "तीन पैकेट डोम्स पेंसिल", "पच्चीस लक्सर मार्कर रेट बीस रुपये", "दस अप्सरा रबर",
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
  const isLost = (clip, parts) => !same(clip, parts) && !(clip.some(isOpen) && clip.every((r) => isSaid(r, parts)) && (clip.length >= parts.length || clip.some((r) => r.type === "unsure")));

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
      if (isLost(clip, parts)) silent.push([text, clip, parts]);
    });
    expect(silent).toEqual([]);
  }, 60000);

  test.each([["two lines", LINES], ["a customer and a line", NAMES.map(party)]])("%s without a pause mark", (_, firsts) => {
    const silent = [];
    // Kainchi is in no item's name. With one quantity for both, it could as well be a misheard word of the first.
    for (const first of firsts) for (const line of LINES.filter((line) => line !== "kainchi 10 pcs")) {
      const text = `${first} ${line}`;
      const [clip, parts] = [outcome(text), [...outcome(first), ...outcome(line)]];
      if (isLost(clip, parts)) silent.push([text, clip, parts]);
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

describe("words at the end that only address somebody", () => {
  const plain = lines("10 natraj 621 pencil");
  test.each(["bhaiya", "भैया", "bhai", "भाई", "ji", "जी", "sahab", "साहब", "de do", "दे दो", "dena", "देना", "chahiye", "चाहिए", "de do bhaiya", "chahiye bhai sahab"])("10 natraj 621 pencil %s", (end) => {
    expect(lines(`10 natraj 621 pencil ${end}`)).toEqual(plain);
    expect(lines(`10 natraj 621 pencil, ${end}.`)).toEqual(plain);
  });
  test("after a command", () => {
    for (const [text, action] of [["bill poora bhaiya", { type: "finish" }], ["hata do bhai", { type: "remove" }], ["pehla wala de do", { type: "answer", n: 1 }], ["nahi, do sau bhaiya", { type: "qty", qty: 200 }], ["rate 40 ji", { type: "rate", unit_price: 40 }]]) {
      expect(read(text)).toEqual([{ ...action, text }]);
    }
  });
  test("a customer's name keeps them", () => {
    for (const name of ["Ramesh ji", "Mohan bhai", "Bhai Bhai", "Bhai Bhai Stationers", "Guruji Book Depot", "रमेश जी"]) {
      expect(read(`party ${name}`)).toEqual([{ type: "customer", name, text: `party ${name}` }]);
      expect(read(`10 doms pencil bhaiya, party ${name}`).map(({ type, text, name }) => name ?? [type, text])).toEqual([["line", "10 doms pencil"], name]);
    }
    expect(read("party Verma Book Depot 10 doms pencil bhaiya").map(({ name, text }) => name ?? text)).toEqual(["Verma Book Depot", "10 doms pencil"]);
  });
  test("with nothing else said", () => {
    for (const text of ["bhaiya", "de do", "10 bhaiya", "nahi de do"]) expect(read(text)).toEqual([{ type: "unsure", text }]);
  });
});

describe("words at the end that only describe the item", () => {
  test.each([
    "20 A4 rim 75 gsm", "बीस ए4 रिम 75 जीएसएम", "बीस ए4 रिम पचहत्तर जीएसएम", "10 A4 paper 75 gsm rate 250", "10 fevicol 100 gm", "10 fevicol 100 gram wali", "5 classmate copy 200 page", "पाँच क्लासमेट कॉपी दो सौ पेज", "10 tape 2 inch", "10 tape 2.5 inch", "10 register 5 quire",
    "10 Tape 25/- blue", "10 pen rate 5 lal", "10 CARAVAN 5 bada", "10 Sangam Crown Register 4 No bada", "10 Shivalal Copy 40/- 75 gsm", "10 natraj 621 pencil lal", "दस नटराज 621 पेंसिल नीला", "10 natraj 621 pencil chhoti wali", "10 A4 rim 75 gsm safed", "10 fevicol bada 100 gm",
  ])("%s: one row, which asks", (text) => {
    expect(read(text)).toEqual([{ type: "line", text }]);
    expect(draftLine(index, text)).toMatchObject({ qty: parseLine(text).qty, item_id: null });
  });
  test("after a pause", () => {
    for (const text of ["10 A4 rim, 75 gsm", "10 fevicol, badi wali"]) expect(read(text)).toEqual([{ type: "line", text }]);
    expect(read("10 pen lal, neela").map(({ type, text }) => [type, text])).toEqual([["line", "10 pen lal"], ["unsure", "neela"]]);
  });
  // The number counts a second thing.
  test.each([
    "10 doms pen lal 5 neela", "10 linc pen blue 5 black", "10 fevicol chhota 5 bada", "10 fevicol 5 badi wali", "10 Stationary Tape 12 badi wali", "10 doms pencil 5 bada", "10 doms pencil paanch bada", "10 linc pen 5 pcs blue", "10 Natraj Snappy ballpen 5 lal", "10 Camlin Fragrant Glue Dispenser 40pcs 5/- 5 bada", "10 Chawla Register 5 bada", "10 Sangam Crown Register 4 No 5 bada", "10 A4 rim 80 gsm 5 75 gsm", "10 A4 rim 80 gsm 75 gsm", "10 natraj 621 pencil 5 bada rubber",
    "10 pariksha vani natraj sharpner 621 3A", "10 doms pencil 12 kainchi", "10 pen 200 page copy", "10 doms pencil 200 page diary", "10 pencil 5 kg kainchi", "10 doms pencil rate 5 rupaye 200 page copy",
  ])("%s: not one row", (text) => {
    expect(read(text)).toEqual([{ type: "unsure", text }]);
  });
});

describe("a size said before the product", () => {
  const rowsOf = (text) => read(text).map((action) => (action.type === "line" ? (({ status, qty, name }) => [status, qty, name])(draftLine(index, action.text)) : [action.type]));
  test.each(["200 page copy", "200 पेज कॉपी", "100 gm fevicol", "75 gsm A4 paper", "1 kg fevicol"])("%s: no quantity", (text) => {
    expect(rowsOf(text)).toEqual([["ask", null, text]]);
    expect(rowsOf(`10 doms pencil, ${text}`)).toEqual([["ask", 10, "doms pencil"], ["ask", null, text]]);
  });
  test("with number words, a rate or a quantity", () => {
    expect(rowsOf("दो सौ ग्राम फेविकोल")).toEqual([["ask", null, "दो सौ ग्राम फेविकोल"]]);
    expect(lines("200 page copy rate 40")).toEqual([["line", null, "200 page copy", null, 40]]);
    expect(lines("200 page copy 10 pcs")).toEqual([["line", 10, "200 page copy", null, null]]);
    expect(lines("10 200 page copy")).toEqual([["line", 10, "200 page copy", null, null]]);
    expect(lines("दस दो सौ पेज कॉपी")).toEqual([["line", 10, "दो सौ पेज कॉपी", null, null]]);
    expect(lines("10 packet 75 gsm A4 paper")).toEqual([["line", 10, "75 gsm A4 paper", null, null]]);
    expect(lines("10 2 inch tape")).toEqual([["line", 10, "2 inch tape", null, null]]);
  });
  test("an inch tape and a page marker are things", () => {
    for (const [text, qty, name] of [["2 inch tape", 2, "inch tape"], ["10 inch tape", 10, "inch tape"], ["10 page marker", 10, "page marker"], ["दस इंच टेप", 10, "इंच टेप"], ["10 पेज मार्कर", 10, "पेज मार्कर"]]) {
      expect(lines(text)).toEqual([["line", qty, name, null, null]]);
    }
  });
  test("with nothing named", () => {
    for (const text of ["75 gsm", "दो सौ पेज"]) expect(read(text)).toEqual([{ type: "unsure", text }]);
  });
  test.each([
    ["20 A4 75 gsm rim", 20], ["बीस ए4 75 जीएसएम रिम", 20], ["बीस ए4 पचहत्तर जीएसएम रिम", 20], ["5 classmate 200 page copy", 5], ["पाँच क्लासमेट 200 पेज कॉपी", 5], ["पाँच क्लासमेट दो सौ पेज कॉपी", 5], ["10 natraj 200 page copy", 10], ["5 classmate 200 page copy rate 40", 5],
  ])("%s: one row, which asks", (text, qty) => {
    expect(read(text)).toEqual([{ type: "line", text }]);
    expect(draftLine(index, text)).toMatchObject({ qty, item_id: null });
  });
  // Something to count is named before the size, or two kinds of product.
  test.each(["10 pen 200 page copy", "दस पेन दो सौ पेज कॉपी", "10 cover 200 page copy", "10 A4 rim 200 page copy", "10 A4 5 75 gsm rim", "10 classmate 200 page copy pencil", "10 doms 5 kg fevicol", "10 kainchi 5 kg gond", "10 classmate 5 inch tape"])("%s: not one row", (text) => {
    expect(read(text)).toEqual([{ type: "unsure", text }]);
  });
});

describe("a clip that can't be read never stops the bill", () => {
  test("with an item whose name has no words", () => {
    for (const name of ["M.S.", "...", "&", "a"]) {
      const odd = buildIndex([{ id: 1, name, unit: "pc", sell_price: 10 }, ...rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price }))]);
      for (const text of ["10 doms pencil 12 kainchi", "20 natraj 621 pencil", "10 pencil rate 5 rupaye 5 pcs rubber", "party Verma Book Depot 10 doms pencil", `10 ${name}`]) {
        const same = (at) => { const [first, ...others] = readSpoken(text, { index: at }); return [first.type, others.map(({ type }) => type)]; };
        expect([name, text, same(odd)]).toEqual([name, text, same(index)]);
      }
    }
  });
  test("when reading it fails, its words go to the heard list", () => {
    const logged = spyOn(console, "error").mockImplementation(() => {});
    const broken = { ...index, entries: null };
    expect(readSpoken(" 10 doms pencil ", { index: broken })).toEqual([{ type: "unsure", text: "10 doms pencil" }]);
    expect(readSpoken("party Verma, 10 doms pencil", { index: broken })).toEqual([{ type: "unsure", text: "party Verma, 10 doms pencil" }]);
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("a second count in English words, or joined to its product", () => {
  const kinds = (text) => read(text).map(({ type, text: part }) => (type === "line" ? [draftLine(index, part).qty, parseLine(part).name] : type));
  test.each([
    ["ten pen twenty pieces pencil rate three", [[10, "pen"], [20, "pencil"]]], ["10 pen, 20pencil rate 3", [[10, "pen"], [20, "pencil"]]], ["10 pen, 20पेंसिल", [[10, "pen"], [20, "पेंसिल"]]], ["20pencil rate 3", [[20, "pencil"]]],
    ["ten pen twenty marker rate three", ["unsure"]], ["10 pen 20pencil", ["unsure"]], ["10 pen 20ballpen rate 3", ["unsure"]], ["ten natraj pencil five apsara", ["unsure"]], ["10 pen lal five neela", ["unsure"]], ["10 doms pencil one kainchi", ["unsure"]],
  ])("%s", (text, wanted) => {
    expect(kinds(text)).toEqual(wanted);
  });
  test("a number word of the item's own name stays in it", () => {
    for (const text of ["10 Four Flap File", "10 Four Flap File Delux", "दस Subodh All in One छह", "10 ONE PLUS", "10 Refill All in One Lowfine Black bada", "ten natraj 621 pencil", "10 Premier 3 yard tape", "10 Doms 48pcs jar"]) expect([text, read(text).map(({ type }) => type)]).toEqual([text, ["line"]]);
  });
});

describe("a count right before a product, when one was named already", () => {
  test.each([
    "10 pen 25 marker rate 3", "दस पेन पच्चीस मार्कर रेट तीन", "10 pen twenty-five marker rate three", "10 pen twenty five marker", "10 pen 20marker rate 3", "10 pen 20pcs marker rate 3", "10 pencil 20scale rate 3", "10 pen 20file rate 3", "10 मार्कर 25 पेन",
    "10 cello 25 marker", "10 pen 25 cello", "10 cello pachees marker", "दस सेलो पच्चीस मार्कर", "10 doms 20 marker", "10 natraj 20 apsara", "10 shivalal 90 book", "10 cello 100 marker",
    "10 cello marker 25 pen", "10 pen 5 wala 25 marker", "10 pen lal 25 marker neela", "10 rubber 25 eraser", "10 glue 5 stick",
  ])("%s: not one row", (text) => {
    expect(read(text)).toEqual([{ type: "unsure", text }]);
  });
  test("starts a line after a pause", () => {
    expect(read("10 pen, 20marker rate 3").map(({ type, text }) => [type, draftLine(index, text).qty])).toEqual([["line", 10], ["line", 20]]);
  });
  test("is the item's own when its name has the two next to each other", () => {
    const own = buildIndex([...rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price })), { id: 90001, name: "Doms Eraser 2 Pencil Combo", unit: "pc", sell_price: 20 }]);
    for (const text of ["10 doms eraser 2 pencil combo", "10 doms eraser do pencil combo"]) expect([text, readSpoken(text, { index: own })]).toEqual([text, [{ type: "line", text }]]);
    for (const text of ["10 cello wb marker pen 25/-", "10 cello wb marker pen 25 wala", "10 cello wb marker pen", "10 FLAIR SWITCH ERASER 1PCS POUCH", "10 FLAIR SWITCH ERASER 1PCS POUCH bada", "10 natraj 621 pencil", "10 doms pencil 12 shades", "10 pen 100 wala marker"]) expect([text, read(text).map(({ type }) => type)]).toEqual([text, ["line"]]);
  });
});

describe("rate, as the voice service hears it", () => {
  const eraser = rows.find(([, , name]) => name === "DOMS E RACER ERASER");
  const item = { id: eraser[0], name: eraser[2], unit: eraser[4], sell_price: eraser[5] };
  test.each(["पाँच पीस रबर रेब तीन रुपये", "paanch pcs rubber reb teen rupaye", "5 pcs rubber rep ₹3", "5 pcs रबर रेप 3 रु", "5 pcs rubber reb rs 3", "5 pcs rubber rek rs.3"])("%s", (text) => {
    expect(read(text)).toEqual([{ type: "line", text }]); // the words stay as they were heard
    const row = draftLine(index, text);
    expect(row).toMatchObject({ heard: text, qty: 5, unit: "pcs", unit_price: 3, rate_from: "said" });
    expect(row.name).toMatch(/^(?:rubber|रबर)$/);
    expect(chooseItem(row, item)).toMatchObject({ qty: 5, unit: "pcs", item_id: item.id, unit_price: 3, rate_from: "said" });
  });
  test("also as a correction", () => {
    for (const text of ["रेब तीन रुपये", "rep ₹3"]) expect(read(text)).toEqual([{ type: "rate", unit_price: 3, text }]);
  });
  test("only before rupees, and never a colour or another word", () => {
    for (const [text, name] of [["10 pencil reb 3", "pencil reb 3"], ["10 pencil reb 50 paise", "pencil reb"], ["10 pencil red 3 rupaye", "pencil red"], ["10 पेंसिल रेड तीन रुपये", "पेंसिल रेड"], ["10 chawla stock reg 40 rupaye", "chawla stock reg"], ["10 pencil kam 3 rupaye", "pencil kam"], ["10 pencil roll 3 rupaye", "pencil roll"]]) {
      expect([text, parseLine(text).name]).toEqual([text, name]);
    }
  });
  test("no word of the catalogue, nor a colour, a size, a unit or a total", () => {
    const words = new Set(rows.flatMap(([, , name]) => name.split(/[^\p{L}\p{M}]+/u)).filter(Boolean));
    expect(words.size).toBeGreaterThan(3000);
    const others = "red रेड lal blue neela bada badi chhota mota patla rim ream रिम roll रोल ras rs रु रुपये rupaye total kul sab saikda reel".split(" ");
    expect([...words, ...others].filter(isHeardRate)).toEqual([]);
    // An item added later keeps its word too, however it is said, but only while it has that name.
    const all = rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price }));
    const heard = () => ["rake", "रेक", "reb", "रेब", "race"].map(isHeardRate);
    expect(heard()).toEqual([true, true, true, true, false]);
    buildIndex([...all, { id: 1, name: "Rake Marker", unit: "pc", sell_price: 5 }, { id: 2, name: "REB Notebook", unit: "pc", sell_price: 5 }]);
    expect(heard()).toEqual([false, false, false, false, false]);
    buildIndex(all);
    expect(heard()).toEqual([true, true, true, true, false]);
  });
});

test("Hindi digits read as the ordinary ones do", () => {
  const inHindi = (text) => text.replace(/\d/g, (digit) => String.fromCharCode(0x966 + Number(digit)));
  const reading = (text) => {
    const { heard, ...row } = draftLine(index, text);
    const actions = read(text).map(({ text: words, ...action }) => ({ ...action, words: toAsciiDigits(words) })); // a Heard entry keeps them as said
    return [actions, row, rememberedName(index, { heard: text, item_id: 1896 }), chooseItem({ heard, ...row }, { id: 1, name: "Natraj Pencil 621", unit: "pc", sell_price: 2.76 }).unit_price];
  };
  for (const text of [
    "10 पेन 25 मार्कर", "10 पेन 25 मार्कर रेट 3", "10 pen 20pcs marker", "10 pen 20marker rate 3", "10 natraj 621 pencil muft", "10 natraj pencil 621HB", "10 register 2 stick", "10 100 gm fevicol", "10 2 inch tape", "sau A4 rim", "10 doms pencil, 5 pcs rubber",
    "10 pcs natraj 621 pencil rs 2 50p", "10 natraj 621 pencil 2.50", "10 natraj 621 pencil 30/pkt", "party Verma Book Depot 10 natraj 621 pencil", "party 14 Book Depot", "nahi, 200", "rate 2.50", "10 kainchi 5 rs 10 pcs pen",
  ]) expect([text, reading(inHindi(text))]).toEqual([text, reading(text)]);
});

test("a clip longer than a bill can hold is only heard", () => {
  const long = (n) => `10 natraj pencil ${"bada ".repeat(100)}`.slice(0, n - 7) + " rate 0";
  expect(read(long(500)).map(({ type }) => type)).toEqual(["line"]);
  for (const text of [long(501), `10 doms pencil, ${"das natraj 621 pencil, ".repeat(30)}5 rubber`]) expect(read(text)).toEqual([{ type: "unsure", text }]);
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
