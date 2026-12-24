// Every way to say an amount of rupees and paise that the app reads, for many amounts: the exact rate or none, never another.
import { expect, test } from "bun:test";
import { buildIndex } from "../lib/catalog.js";
import { addLineRow, pickRowItem } from "../lib/draft.js";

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
