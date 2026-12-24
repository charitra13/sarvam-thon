// What is still open on a bill, in the order it is asked. Only a bill with nothing left has a final total.
import { billTotals, lineTotal } from "./bill.js";

function missingFrom(row) {
  if (row.qty == null) return "qty";
  if (row.unit_price == null) return "rate";
  if (!String(row.name ?? "").trim()) return "name";
  return lineTotal(row) === null ? "total" : null;
}

function missingFromCharge(charge) {
  if (!String(charge.name ?? "").trim()) return "name";
  return billTotals([], [charge]).charges > 0 ? null : "amount";
}

// `searching` has the key of every line whose item search has words in it, and "customer" for the customer's.
export function whatIsLeft({ rows, charges, customer_id, heard, heard_customer }, { clips = [], adding = false, typed = false, searching = [] } = {}) {
  const isQuestion = (row) => row.status === "ask" || row.status === "none";
  const failed = clips.filter(({ status }) => status === "failed");
  const writing = clips.filter((clip) => !failed.includes(clip)); // still being recorded, sent, or behind another one
  // Numbered as on the screen.
  const numbered = (list, read) => (list ?? []).flatMap((entry, i) => {
    const found = read(entry);
    return found ? [{ ...found, key: entry.key, n: i + 1 }] : [];
  });

  const left = [
    ...failed.map(({ id }) => ({ kind: "failed", key: id })),
    ...writing.map(({ id }) => ({ kind: "writing", key: id })),
    ...(heard ?? []).map(({ key }) => ({ kind: "heard", key })),
    ...numbered(rows, (row) => isQuestion(row) && { kind: "question" }),
    ...numbered(rows, (row) => {
      const field = isQuestion(row) ? null : missingFrom(row);
      return field && { kind: "missing", field };
    }),
    ...numbered(rows, (row) => !isQuestion(row) && searching.includes(row.key) && { kind: "search" }),
    ...numbered(charges, (charge) => {
      const field = missingFromCharge(charge);
      return field && { kind: "charge", field };
    }),
    ...(!customer_id || heard_customer ? [{ kind: "customer", key: "customer" }] : searching.includes("customer") ? [{ kind: "search", key: "customer" }] : []),
    ...(adding ? [{ kind: "adding", key: "adding" }] : []),
  ];
  // The line box is also where a question is answered, so words in it count only when nothing else is open.
  return !left.length && typed ? [{ kind: "typed", key: "typed" }] : left;
}

const FIELD_TEXT = {
  qty: "enter the quantity.",
  rate: "enter the rate.",
  name: "enter the item name.",
  total: "the amount is too large. Check the quantity and rate.",
};
const TEXT = {
  writing: () => "Writing what you said…",
  failed: () => "A recording was not written. Retry or discard it.",
  heard: () => "Some words were not clear. Add them as a line or dismiss them.",
  question: ({ n }) => `Line ${n}: pick an item.`,
  missing: ({ n, field }) => `Line ${n}: ${FIELD_TEXT[field]}`,
  charge: ({ n, field }) => `Extra charge ${n}: enter the ${field}, or remove it.`,
  customer: () => "Choose the customer.",
  search: ({ n }) => `${n ? `Line ${n}: pick an item` : "Choose the customer"}, or close the search.`,
  adding: () => "Adding to your list…",
  typed: () => "One line is typed but not added. Add it or clear it.",
};

export const leftText = (thing) => TEXT[thing.kind](thing);
