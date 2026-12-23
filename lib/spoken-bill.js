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
  if (choices.length && (!row || (guideKey === null && heard_customer.after.includes(row.key)))) return { customer: heard_customer, choices };
  return row?.choices.length && row.key !== pickerKey ? { row, choices: row.choices } : null;
}

const replaceRow = (draft, after) => ({ ...draft, rows: draft.rows.map((row) => (row.key === after.key ? after : row)) });

const setCustomer = (draft, customer) => ({
  draft: { ...draft, customer_id: customer.id, heard_customer: null },
  change: { type: "customer", customer },
});

// `answers` is what the question on the screen offered, and `target` the line a correction is about.
function apply(draft, action, { answers, row, target }, { index, customers, makeKey }) {
  const { rows } = draft;
  if (action.type === "finish") return { change: { type: "finish" } };
  if (action.type === "line") {
    const next = addLineRow(index, rows, action.text, makeKey());
    return { draft: { ...draft, rows: next }, change: { type: "line", row: next.at(-1) }, last: next.at(-1) };
  }
  if (action.type === "customer") {
    const { customer } = matchCustomer(customers, action.name);
    if (customer) return setCustomer(draft, customer);
    return { draft: { ...draft, heard_customer: { name: action.name, after: rows.map(({ key }) => key) } }, change: { type: "ask_customer", name: action.name } };
  }
  const picked = action.type === "answer" && answers[action.n - 1];
  if (picked && !row) return setCustomer(draft, picked);
  if (picked) {
    const after = pickRowItem(row, picked);
    return { draft: replaceRow(draft, after), change: { type: "answer", n: rows.indexOf(row) + 1, name: picked.name, before: row, after }, ...(row === target && { last: after }) };
  }
  const at = rows.indexOf(target);
  if (action.type === "remove") {
    const above = rows[at - 1] ?? null;
    return { draft: { ...draft, rows: removeRow(rows, target.key) }, change: { type: "remove", n: at + 1, row: target, above: above?.key }, last: above };
  }
  if (action.type === "qty" || action.type === "rate") {
    const after = action.type === "qty" ? editRowQty(target, action.qty) : editRowRate(target, action.unit_price);
    const { qty, unit_price } = after;
    // Null is a number too big to be a quantity or a rate.
    if ((action.type === "qty" ? qty : unit_price) !== null) {
      return { draft: replaceRow(draft, after), change: { type: action.type, n: at + 1, qty, unit_price, before: target, after }, last: after };
    }
  }
  return { draft: { ...draft, heard: [...(draft.heard ?? []), { key: makeKey(), text: action.text }] }, change: { type: "heard" }, last: null };
}

// `about` is what the person saw when they began to speak: `ask`, the question on the screen, and `last`, the
// last line. If that question is closed by now, or that line was changed by hand or is being typed in, an
// answer or a correction is only heard. `last` comes back as the line the next correction is about, or null.
export function hearClip(draft, text, { about: { ask, last }, typingKey, pickerKey, ...context }) {
  const changes = [];
  const row = ask?.row && draft.rows.find(({ key, choices }) => choices === ask.choices && key !== pickerKey);
  const isOpen = ask && (ask.row ? row : draft.heard_customer === ask.customer);
  const target = draft.rows.includes(last) && last.key !== typingKey ? last : null;
  const actions = readSpoken(text, { index: context.index, hasQuestion: Boolean(isOpen), hasLastRow: Boolean(target) });
  for (const action of actions) {
    const done = apply(draft, action, { answers: ask?.choices, row, target }, context);
    draft = done.draft ?? draft;
    if (done.last !== undefined) last = done.last;
    changes.push(done.change);
  }
  return { draft, changes, last: actions.length ? last : null };
}

// What a later recording is about, once the one ahead of it has moved the last line from `before` to `now`.
// Null when it can't be told, because a line was typed between the two.
export const lastFor = (later, before, now) => (now === before ? later : later?.key === before?.key ? now : null);

// Gives back the bill without one spoken change, or null when that is no longer possible: the line is
// gone, someone changed the same thing again, or it is another item or unit now, which the old quantity
// or rate was never meant for. Everything else done to the bill since then stays.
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
  if (!now || !["item_id", "name", "unit", ...(type === "answer" ? ["status"] : changed)].every(stays)) return null;
  return replaceRow(draft, { ...now, ...Object.fromEntries(changed.filter(stays).map((field) => [field, before[field]])) });
}

// Whether what was said about a spoken change is still true, so it can still be undone.
export const stillStands = (draft, change) => (change.type === "customer" ? draft.customer_id === change.customer.id : undoSpoken(draft, change) !== null);
