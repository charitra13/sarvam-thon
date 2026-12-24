// Every way to say an amount of rupees and paise that the app reads, for many amounts: the exact rate or none, never another.
import { expect, test } from "bun:test";
import { buildIndex } from "../lib/catalog.js";
import { addLineRow, pickRowItem, restoreDraft, serializeDraft } from "../lib/draft.js";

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
        check(`10 natraj 621 pencil ${beside}`, null);
        for (const [mine, quantity] of Object.entries(own)) if (mine !== "null") check(`${quantity} natraj 621 pencil ${beside}`, mine === unit ? 30 : null);
      }
      check(`10 natraj 621 pencil ${bare} ka ${word}`, null);
    }
    for (const quantity of ["10", "10 darjan"]) check(`${quantity} natraj 621 pencil 30/${word}`, null); // nothing says it is money
    check(`10 darjan natraj 621 pencil ₹30/${word}`, unit === "pcs" ? 30 : null);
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
