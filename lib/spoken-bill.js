// Does what one spoken clip says to the bill being written, and can take a spoken change back.
import { activeQuestion, addLineRow, editRowQty, editRowRate, pickRowItem, removeRow } from "./draft.js";
import { matchCustomer } from "./customer-match.js";
import { readSpoken } from "./spoken.js";

// The one question that "pehla" by voice, or a 1 typed on its own, answers: the newest, or once the bill
// has ended (guideKey) the first from the top and then the customer. A line whose item is being searched
// by hand is left alone.
export function activeAsk({ rows, heard_customer }, { customers = [], guideKey = null, pickerKey = null } = {}) {
  const row = activeQuestion(rows, { guideKey, pickerKey });
  const choices = heard_customer ? matchCustomer(customers, heard_customer.name).choices : [];
  if (choices.length && (guideKey === null ? rows.indexOf(row) < heard_customer.at : !row)) return { choices };
  return row?.choices.length && row.key !== pickerKey ? { row, choices: row.choices } : null;
}

const replaceRow = (draft, after) => ({ ...draft, rows: draft.rows.map((row) => (row.key === after.key ? after : row)) });

const setCustomer = (draft, customer) => ({
  draft: { ...draft, customer_id: customer.id, heard_customer: null },
  change: { type: "customer", customer },
});

function apply(draft, action, ask, { index, customers, makeKey }) {
  const { rows } = draft;
  const last = rows.at(-1);
  if (action.type === "finish") return { change: { type: "finish" } };
  if (action.type === "line") {
    const next = addLineRow(index, rows, action.text, makeKey());
    return { draft: { ...draft, rows: next }, change: { type: "line", row: next.at(-1) } };
  }
  if (action.type === "customer") {
    const { customer } = matchCustomer(customers, action.name);
    if (customer) return setCustomer(draft, customer);
    return { draft: { ...draft, heard_customer: { name: action.name, at: rows.length } }, change: { type: "ask_customer", name: action.name } };
  }
  const picked = action.type === "answer" && ask.choices[action.n - 1];
  if (picked && !ask.row) return setCustomer(draft, picked);
  if (picked) {
    const after = pickRowItem(ask.row, picked);
    return { draft: replaceRow(draft, after), change: { type: "answer", n: rows.indexOf(ask.row) + 1, name: picked.name, before: ask.row, after } };
  }
  if (action.type === "remove") {
    return { draft: { ...draft, rows: removeRow(rows, last.key) }, change: { type: "remove", n: rows.length, row: last, above: rows.at(-2)?.key } };
  }
  if (action.type === "qty" || action.type === "rate") {
    const after = action.type === "qty" ? editRowQty(last, action.qty) : editRowRate(last, action.unit_price);
    const { qty, unit_price } = after;
    // Null is a number too big to be a quantity or a rate.
    if ((action.type === "qty" ? qty : unit_price) !== null) {
      return { draft: replaceRow(draft, after), change: { type: action.type, n: rows.length, qty, unit_price, before: last, after } };
    }
  }
  return { draft: { ...draft, heard: [...(draft.heard ?? []), { key: makeKey(), text: action.text }] }, change: { type: "heard" } };
}

export function hearClip(draft, text, context) {
  const changes = [];
  const ask = activeAsk(draft, context);
  for (const action of readSpoken(text, { index: context.index, hasQuestion: Boolean(ask), hasLastRow: draft.rows.length > 0 })) {
    const done = apply(draft, action, ask, context);
    draft = done.draft ?? draft;
    changes.push(done.change);
  }
  return { draft, changes };
}

// Gives back the bill without one spoken change, or null when that is no longer possible: the line is
// gone, or someone changed the same thing again. Everything done to the bill since then stays.
export function undoSpoken(draft, { type, row: removed, above, before, after }) {
  const { rows } = draft;
  if (type === "remove") {
    if (rows.some((row) => row.key === removed.key)) return null;
    const at = rows.findIndex((row) => row.key === above) + 1;
    return { ...draft, rows: [...rows.slice(0, at), removed, ...rows.slice(at)] };
  }
  const changed = Object.keys({ ...before, ...after }).filter((field) => before[field] !== after[field]);
  const now = rows.find((row) => row.key === after.key);
  const stays = (field) => now[field] === after[field];
  // An answer is about the item. A rate typed after it is the person's own, and is kept.
  if (!now || !(type === "answer" ? ["item_id", "status"] : changed).every(stays)) return null;
  return replaceRow(draft, { ...now, ...Object.fromEntries(changed.filter(stays).map((field) => [field, before[field]])) });
}
