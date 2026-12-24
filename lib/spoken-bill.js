// Does what one spoken clip says to the bill being written, and can take a spoken change back.
import { activeQuestion, addLineRow, editRowQty, editRowRate, heardWith, pickRowItem, removeRow, settleCustomer } from "./draft.js";
import { matchCustomer, wordsAfter } from "./customer-match.js";
import { readSpoken } from "./spoken.js";

// Whom a name can mean. One who clearly fits is asked about too when someone else was chosen by hand.
export function customersFor(customers, name) {
  const { customer, choices } = matchCustomer(customers, name);
  return customer ? [customer] : choices;
}

// The one question that "pehla" by voice, or a 1 typed on its own, answers: the newest, or once the bill
// has ended (guideKey) the first from the top and then the customer. A line whose item is being searched
// by hand is left alone.
export function activeAsk({ rows, heard_customer }, { customers = [], guideKey = null, pickerKey = null } = {}) {
  const row = activeQuestion(rows, { guideKey, pickerKey });
  const choices = heard_customer ? customersFor(customers, heard_customer.name) : [];
  if (choices.length && (!row || (guideKey === null && heard_customer.after.includes(row.key)))) return { customer: heard_customer, choices };
  return row?.choices.length && row.key !== pickerKey ? { row, choices: row.choices } : null;
}

// Words can come back late. They may change a line, the customer or a question only if it is still the very
// same as when their speaker began, or as the words spoken before theirs have left it. Every change by hand
// makes a new row or a new customer mark, so nothing has to be known about what the change was.
//
// This is what the speaker saw: `about` of a clip. `ask` is the question on the screen, or null. `unsure` holds
// what may have come after the last line: words that were not clear, and lines typed by hand.
export const lookAt = ({ rows, customer_mark }, ask) => ({ rows, customer_mark, ask, unsure: [] });

// Does to a later clip's `about` what an earlier clip, with `ahead` as its own, did to the bill.
function follow(about, change, ahead) {
  const { type, row, before, after } = change;
  const { rows, unsure } = about;
  if (type === "heard") return { ...about, unsure: [...unsure, change] };
  if (type === "line") {
    // What was unsure for the earlier clip came before this line. Lines after its last one were typed since.
    const at = rows.findIndex(({ key }) => key === ahead.rows.at(-1)?.key) + 1;
    return { ...about, rows: [...rows.slice(0, at), row, ...rows.slice(at)], unsure: [...unsure.filter((it) => !ahead.unsure.includes(it)), ...rows.slice(at)] };
  }
  if (type === "remove") return { ...about, rows: rows.filter((seen) => seen !== row) };
  return after ? { ...about, rows: rows.map((seen) => (seen === before ? after : seen)) } : about;
}

const replaceRow = (draft, after) => ({ ...draft, rows: draft.rows.map((row) => (row.key === after.key ? after : row)) });

const setCustomer = (draft, customer) => ({
  draft: settleCustomer(draft, customer),
  change: { type: "customer", customer },
});

// `answers` is what the open question on the screen offers, for `row` or else the customer, and `target` the
// line a correction is about.
function apply(draft, action, { answers, row, target, customer_mark }, { index, customers, makeKey }) {
  const { rows } = draft;
  if (action.type === "finish") return { change: { type: "finish" } };
  if (action.type === "line") {
    const next = addLineRow(index, rows, action.text, makeKey());
    return { draft: { ...draft, rows: next }, change: { type: "line", row: next.at(-1) } };
  }
  if (action.type === "customer") {
    const { customer } = matchCustomer(customers, action.name);
    const byHand = draft.customer_mark !== customer_mark;
    if (customer && (!byHand || customer.id === draft.customer_id)) return setCustomer(draft, customer);
    // This question takes the place of an open one, whose words may hold more than a name.
    const { name: open = "" } = draft.heard_customer ?? {};
    const left = customersFor(customers, open).map((offered) => wordsAfter(offered, open)).reduce((least, words) => (words.length < least.length ? words : least), open);
    return { draft: { ...draft, heard: heardWith(draft, left), heard_customer: { name: action.name, after: rows.map(({ key }) => key) } }, change: { type: "ask_customer", name: action.name, byHand } };
  }
  const picked = action.type === "answer" && answers[action.n - 1];
  if (picked && !row) return setCustomer(draft, picked);
  if (picked) {
    const after = pickRowItem(row, picked);
    return { draft: replaceRow(draft, after), change: { type: "answer", n: rows.indexOf(row) + 1, name: picked.name, before: row, after } };
  }
  const at = rows.indexOf(target);
  if (action.type === "remove") {
    return { draft: { ...draft, rows: removeRow(rows, target.key) }, change: { type: "remove", n: at + 1, row: target, above: rows[at - 1]?.key } };
  }
  if (action.type === "qty" || action.type === "rate") {
    const after = action.type === "qty" ? editRowQty(target, action.qty) : editRowRate(target, action.unit_price);
    const { qty, unit_price } = after;
    // Null is a number too big to be a quantity or a rate.
    if ((action.type === "qty" ? qty : unit_price) !== null) {
      return { draft: replaceRow(draft, after), change: { type: action.type, n: at + 1, qty, unit_price, before: target, after } };
    }
  }
  return { draft: { ...draft, heard: [...(draft.heard ?? []), { key: makeKey(), text: action.text }] }, change: { type: "heard" } };
}

// Does what a clip says, or puts its words in the heard list. `behind` is the clips spoken after it, which
// learn what it did. A line that is being typed in, or whose item is being searched, is left alone.
export function hearClip(draft, { about }, text, behind, { isPicking, isTyping, ...context }) {
  const changes = [];
  const { ask } = about;
  const row = ask?.row && draft.rows.find(({ key, choices }) => choices === ask.choices && !isPicking(key));
  const isOpen = ask && (ask.row ? row : draft.heard_customer === ask.customer && draft.customer_mark === about.customer_mark);
  const last = about.unsure.length ? null : about.rows.at(-1);
  const target = draft.rows.includes(last) && !isPicking(last.key) && !isTyping(last.key) ? last : null;
  for (const action of readSpoken(text, { index: context.index, hasQuestion: Boolean(isOpen), hasLastRow: Boolean(target) })) {
    const done = apply(draft, action, { answers: ask?.choices, row, target, customer_mark: about.customer_mark }, context);
    changes.push(done.change);
    if (["customer", "ask_customer"].includes(done.change.type) && done.draft.heard !== draft.heard) changes.push({ type: "heard" });
    draft = done.draft ?? draft;
  }
  for (const change of changes.length ? changes : [{ type: "heard" }]) {
    for (const clip of behind) clip.about = follow(clip.about, change, about);
    about = follow(about, change, about);
  }
  return { draft, changes };
}

// For a clip that was discarded: nobody knows what it said, so a correction after it is about nothing sure.
export function skipClip(behind) {
  const change = { type: "heard" };
  for (const clip of behind) clip.about = follow(clip.about, change);
}

// A rate and where it came from are one thing: a typed 62 is not the saved 62.
const RATE = ["unit_price", "rate_from", "rate_emptied"];
const isSame = (a, b) => (field) => (RATE.includes(field) ? RATE : [field]).every((each) => a[each] === b[each]);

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
  const wasSame = isSame(before, after);
  const changed = Object.keys({ ...before, ...after }).filter((field) => !wasSame(field));
  const now = rows.find((row) => row.key === after.key);
  const stays = now && isSame(now, after);
  // An answer is about the item. A rate typed after it is the person's own, and is kept.
  if (!now || !["item_id", "name", "unit", ...(type === "answer" ? ["status"] : changed)].every(stays)) return null;
  return replaceRow(draft, { ...now, ...Object.fromEntries(changed.filter(stays).map((field) => [field, before[field]])) });
}

// Whether what was said about a spoken change is still true, so it can still be undone.
export const stillStands = (draft, change) => (change.type === "customer" ? draft.customer_id === change.customer.id : undoSpoken(draft, change) !== null);
