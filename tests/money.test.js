// Every way to say an amount of rupees and paise that the app reads, for many amounts: the exact rate or none, never another.
import { expect, test } from "bun:test";
import { buildIndex } from "../lib/catalog.js";
import { addLineRow, pickRowItem, restoreDraft, serializeDraft } from "../lib/draft.js";
import { parseLine } from "../lib/line.js";
import { unitCompatible } from "../lib/match.js";
import rows from "./fixtures/catalog.json";

const pencil = { id: 1, name: "Natraj Pencil 621", unit: "pc", sell_price: 2.76 };
const index = buildIndex([pencil, { id: 2, name: "Natraj Picture Pencil", unit: "pc", sell_price: 1.77 }]);
const RUPEES = [..."ek do teen char paanch chhah saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees".split(" ").map((word, i) => [i + 1, word]), [100, "sau"]];
const HINDI = Object.fromEntries("एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस".split(" ").map((word, i) => [i + 1, word]));
HINDI[100] = "सौ";
// The paise as a number and as it is said after "point".
const PAISE = [[5, "paanch", "पाँच", "zero paanch", "शून्य पाँच", "05"], [25, "pachees", "पच्चीस", "pachees", "पच्चीस", "25"], [50, "pachaas", "पचास", "paanch", "पाँच", "5"], [75, "pachattar", "पचहत्तर", "pachattar", "पचहत्तर", "75"]];

const said = ([n, word], [p, pWord, pHindi, point, pointHindi, digits]) => [
  `${n} rs ${p} paise`, `${n} rs ${p}p`, `${n} rs ${p} p`, `${n}rs ${p}ps`, `${n}rs${p}p`, `${n}rs${p}paise`, `${n} rs. ${p} ps`, `rs ${n} ${p} paise`, `rs.${n} ${p}p`, `rs${n} ${p} paise`, `₹${n} ${p} paise`, `₹${n} ${p}p`,
  `₹${n}.${String(p).padStart(2, "0")}`, `${n}.${String(p).padStart(2, "0")} rs`, `${n}.${String(p).padStart(2, "0")}rs`, `रु ${n}.${String(p).padStart(2, "0")}`, `रु.${n}.${String(p).padStart(2, "0")}`,
  `${n} rupaye ${p} paise`, `${n}rupaye${p}paise`, `${n} rupiya ${p} paisa`, `${n} rupees ${p} paisa`, `${n} rupay ${p} paise`, `${n} रु ${p} पैसे`, `${n} रु. ${p} पैसे`, `${n} रुपये ${p} पैसे`, `${n} रूपए ${p} पैसा`, `रु ${n} ${p} पैसे`,
  `${word} rupaye ${pWord} paise`, `${word} rupiye ${pWord} paisa`, `${word} rs ${pWord} paise`, `${HINDI[n]} रुपये ${pHindi} पैसे`, `${HINDI[n]} रु ${pHindi} पैसे`, `₹${HINDI[n]} ${pHindi} पैसे`,
  `${n} point ${digits}`, `${n} point ${digits} rupaye`, `${word} point ${point}`, `${word} point ${point} rupaye`, `${HINDI[n]} पॉइंट ${pointHindi}`, `${HINDI[n]} पॉइंट ${pointHindi} रुपये`, `${n} पॉइंट ${digits} रु`,
];

test("the exact amount, or no rate at all", () => {
  const wrong = [];
  let [all, exact] = [0, 0];
  for (const rupees of RUPEES) {
    for (const paise of PAISE) {
      const want = rupees[0] + paise[0] / 100;
      for (const amount of said(rupees, paise)) {
        for (const heard of [`100 natraj 621 pencil ${amount}`, `100 natraj 621 pencil rate ${amount}`, `100 natraj 621 pencil @${amount}`, `rate ${amount} 100 pcs natraj 621 pencil`]) {
          const [row] = addLineRow(index, [], heard, "k");
          const picked = pickRowItem(row, pencil);
          all += 1;
          if (row.unit_price === want && picked.unit_price === want) exact += 1;
          // Before the pick a row may still ask, but its rate is already the bill's.
          if (![want, null].includes(row.unit_price) || ![want, null].includes(picked.unit_price)) wrong.push([heard, want, row.unit_price, picked.unit_price]);
        }
      }
    }
  }
  expect(wrong).toEqual([]);
  expect(all).toBeGreaterThan(13000);
  expect(exact / all).toBeGreaterThan(0.9);
}, 60000);

// Every unit the app knows, and every word for the whole line, beside an amount: only the price of one of the line's own unit is
// its rate. Read before the pick, after it, and when the page is opened again.
const UNITS = { pcs: "pcs piece pieces पीस नग", packet: "pkt packet packets pack पैकेट", box: "box dabba डिब्बा बॉक्स", jar: "jar जार", set: "set सेट", roll: "roll रोल", bundle: "bundle gaddi बंडल गड्डी" };
const NEVER_OWN = "darjan dozen दर्जन gross ग्रॉस kilo kg किलो meter मीटर litre लीटर saikda सैकड़ा carton peti पेटी jodi जोड़ी dasta दस्ता rim रिम".split(" ");
const WHOLE = ["total", "kul", "total ka", "sab ka", "sabka", "sab milake", "sab mila ke", "sab milakar", "टोटल", "कुल", "सब का", "सबका", "सब मिलाके", "सब मिला कर", "टोटल का"];
const reads = (heard) => {
  const [row] = addLineRow(index, [], heard, "k");
  const picked = pickRowItem(row, pencil);
  const draft = { save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: null, invoice_no: "", invoice_date: "2026-12-24", from_bill: null, rows: [picked] };
  const [again] = restoreDraft(serializeDraft(draft), { itemsById: new Map([[1, pencil]]), index, customersById: new Map(), defaultDate: "2026-12-24" }).rows;
  return [row, picked, again].map(({ unit_price }) => unit_price);
};

test("the price of another unit, or of the whole line, is never the rate", () => {
  const wrong = [];
  let all = 0;
  const check = (heard, want) => {
    const prices = reads(heard);
    all += 1;
    if (!prices.every((price) => price === want)) wrong.push([heard, want, ...prices]);
  };
  const named = Object.entries(UNITS).flatMap(([unit, words]) => words.split(" ").map((word) => [unit, word]));
  const amounts = [["30 rupaye", "30"], ["rs 30", "₹30"], ["तीस रुपये", "तीस"], ["rate 30 rupaye", "30"]];
  for (const [k, [unit, word]] of [...named, ...NEVER_OWN.map((word) => [null, word])].entries()) {
    const own = { packet: "10 packet", box: "10 dabba", pcs: "10 darjan", [unit]: `10 ${word}` };
    for (const [marked, bare] of amounts.filter((_, i) => (i + k) % 2)) {
      for (const beside of [`${marked} ${word}`, `${marked} ka ${word}`, `${marked} per ${word}`, `${marked} ek ${word}`, `${word} ka ${marked}`]) {
        check(`10 natraj 621 pencil ${beside}`, unit === "pcs" ? 30 : null); // it is sold in pieces
        for (const [mine, quantity] of Object.entries(own)) if (mine !== "null") check(`${quantity} natraj 621 pencil ${beside}`, mine === unit ? 30 : null);
      }
      check(`10 natraj 621 pencil ${bare} ka ${word}`, unit === "pcs" && bare === "₹30" ? 30 : null); // else nothing says it is money
    }
    for (const quantity of ["10", "10 darjan"]) check(`${quantity} natraj 621 pencil 30/${word}`, null); // nothing says it is money
    for (const quantity of ["10", "10 darjan"]) check(`${quantity} natraj 621 pencil ₹30/${word}`, unit === "pcs" ? 30 : null);
  }
  for (const word of WHOLE) {
    for (const [marked, bare] of amounts) {
      for (const beside of [`${word} ${marked}`, `${marked} ${word}`, `${word} ${bare}`]) for (const quantity of ["10", "10 packet", "10 darjan", "दस"]) check(`${quantity} natraj 621 pencil ${beside}`, null);
      check(`${word} ${marked} 10 pcs natraj 621 pencil`, null);
    }
  }
  expect(wrong).toEqual([]);
  expect(all).toBeGreaterThan(2500);
}, 60000);

// Once a line has its item, an amount is the rate only when everything beside it is accounted for. None of these words is listed
// in the code: they are not in the item's name, and that is all it knows.
const items = rows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name: name.replace(/\s+/g, " ").trim(), category, unit, sell_price }));
const OTHER = "poore pure overall mein kam zyada chhoot discount advance udhaar baaki jama paid due extra bhada kiraya dibbi dibiya thaila bori lot ganda bill hisab kharcha majdoori पूरे में कम छूट उधार बाकी एडवांस डिब्बी थैला".split(" ");
const LEFT = ["2.50", "chaar aane", "चार आने", "10 percent discount", "7 percent", "sau ka 250 rupaye", "rate 3 aur 7 percent", "7 free", "@3 7 percent"];
// The row as it is while its item is asked about, and the rate after the pick.
const rateAfterPick = (heard, item) => {
  const { qty, unit, rate, name } = parseLine(heard);
  return pickRowItem({ key: "k", heard, qty, unit, item_id: null, name, unit_price: rate, rate_from: rate === null ? null : "said", status: "ask", choices: [] }, item).unit_price;
};
const wordsOf = (name) => new Set(name.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u));

test("an amount beside a word that is not the item's is never the rate, and no saved one takes its place", () => {
  const wrong = [];
  let all = 0;
  items.forEach((item, i) => {
    const words = wordsOf(item.name);
    for (const k of [0, 1]) {
      const other = OTHER[(i * 3 + k * 11) % OTHER.length];
      if (words.has(other)) continue;
      const heard = `10 ${item.name} ${[`30 rupaye ${other}`, `${other} 30 rupaye`, `${other} rate 30`, `30 rupaye ka ${other}`][(i + k) % 4]}`;
      all += 1;
      if (rateAfterPick(heard, item) !== null) wrong.push([heard, rateAfterPick(heard, item)]);
    }
  });
  expect(wrong).toEqual([]);
  expect(all).toBeGreaterThan(7500);
}, 60000);

test("a number that nothing accounts for leaves the rate empty", () => {
  const wrong = [];
  let all = 0;
  items.forEach((item, i) => {
    if (/(?<!\d)0*(?:2\.50?|4|7|10|100)(?!\d)|four|seven|ten|@/i.test(item.name)) return;
    for (const k of [0, 1]) {
      const heard = `12 ${item.name} ${LEFT[(i + k * 4) % LEFT.length]}`;
      all += 1;
      if (rateAfterPick(heard, item) !== null) wrong.push([heard, rateAfterPick(heard, item)]);
    }
  });
  expect(wrong).toEqual([]);
  expect(all).toBeGreaterThan(6000);
}, 60000);

test("a rate said clearly stays, for nearly every item", () => {
  const wrong = [];
  let [all, exact] = [0, 0];
  items.forEach((item, i) => {
    for (const said of [`10 ${item.name} ${i % 2 ? "rate 40" : "40 rupaye"}`, `10 ${item.name.split(" ").slice(0, 3).join(" ")} ${["", "lal", "badi wali", "नीला"][i % 4]} rate 40`]) {
      const rate = rateAfterPick(said, item);
      all += 1;
      if (rate === 40) exact += 1;
      else if (rate !== null) wrong.push([said, rate]);
    }
  });
  expect(wrong).toEqual([]);
  expect(exact / all).toBeGreaterThan(0.97);
}, 60000);

const EVERY = 7; // 1 takes half a minute
test("what an item's name accounts for stays so when the line gets another item, and a stray number still leaves the rate empty", () => {
  const byId = new Map(items.map((item) => [item.id, item]));
  const context = { itemsById: byId, index, customersById: new Map(), defaultDate: "2026-12-24" };
  const reopen = (row) => restoreDraft(serializeDraft({ save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: null, invoice_no: "", invoice_date: "2026-12-24", from_bill: null, rows: [row] }), context).rows[0];
  const wrong = [];
  const counts = { said: 0, saved: 0, stray: 0 };
  let empty = 0;
  items.forEach((item, i) => {
    if (i % EVERY) return;
    const others = [items[(i * 7 + 13) % items.length], items[(i * 11 + 29) % items.length], item];
    const lines = { said: `10 ${item.name} ${i % 2 ? "rate 40" : "40 rupaye"}`, saved: `10 ${item.name}`, stray: `12 ${item.name} ${LEFT[i % LEFT.length]}` };
    for (const [kind, heard] of Object.entries(lines)) {
      const { qty, unit, rate, name } = parseLine(heard);
      let live = pickRowItem({ key: "k", heard, qty, unit, item_id: null, name, unit_price: rate, rate_from: rate === null ? null : "said", status: "ask", choices: [] }, item);
      let saved = reopen(live);
      // Not the few names that hold a price or that extra number themselves.
      if ({ said: live.unit_price !== 40, saved: live.rate_from !== "saved", stray: live.unit_price !== null }[kind]) continue;
      for (const next of others) {
        [live, saved] = [pickRowItem(live, next), reopen(pickRowItem(saved, next))];
        const own = unitCompatible(unit, next.unit) && next.sell_price > 0 ? next.sell_price : null;
        // What the first item didn't account for is as unclear as if the line never had one.
        const want = { said: 40, saved: own }[kind] ?? (kind === "stray" ? rateAfterPick(heard, next) : null);
        counts[kind] += 1;
        if (want === null) empty += kind === "stray";
        if (live.unit_price !== want || saved.unit_price !== want) wrong.push([heard, next.name, want, live.unit_price, saved.unit_price]);
      }
    }
  });
  expect(wrong).toEqual([]);
  for (const count of Object.values(counts)) expect(count).toBeGreaterThan(10000 / EVERY);
  expect(empty / counts.stray).toBeGreaterThan(0.95);
}, 60000);

test("a unit after the amount is never the item's own word", () => {
  const wrong = [];
  let all = 0;
  const CONTAINERS = { jar: "jar", box: "box", set: "set", roll: "roll", pcs: "pcs", pkt: "packet", packet: "packet", pack: "packet", tube: "tube", card: "card", tin: "tin", bottle: "bottle" };
  for (const item of items) {
    for (const word of wordsOf(item.name)) {
      const unit = CONTAINERS[word];
      if (!unit) continue;
      const other = unit === "pcs" ? "packet" : "piece";
      for (const heard of [`10 ${other} ${item.name} 100 rupaye ${word}`, `10 ${other} ${item.name} ${word} ka 100 rupaye`, `दस ${other} ${item.name} सौ रुपये ${word}`, `10 ${item.name} 100 rupaye per ${word}`]) {
        // A line without a unit counts pieces, and "10 Pkt Notebook" ten packets.
        const mine = parseLine(heard).unit ?? "pcs";
        if (mine === unit) continue;
        all += 1;
        if (rateAfterPick(heard, item) !== null) wrong.push([heard, rateAfterPick(heard, item)]);
      }
    }
  }
  expect(wrong).toEqual([]);
  expect(all).toBeGreaterThan(1200);
}, 60000);
