import { MAX_HEARD, billTotals, lineTotal } from "./bill.js";
import { wordsAfter } from "./customer-match.js";
import { parseLine } from "./line.js";
import { chooseItem, draftLine, firstName, matchLine, unitCompatible } from "./match.js";
import { stripFillers } from "./spoken.js";

export const DRAFT_KEY = "mnemon:bill-draft:v1";
const DRAFT_VERSION = 1;
const MAX_INT = 2147483647;
const MAX_UNIT_PRICE = 99999999.99;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const VALID_STATUS = new Set(["sure", "ask", "none", "once"]);
const VALID_RATE_FROM = new Set(["said", "saved"]);

function isRealDate(value) {
  if (typeof value !== "string") return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function parseQtyInput(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= MAX_INT ? n : null;
}

function parseRateInput(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n <= MAX_UNIT_PRICE ? n : null;
}

export function parseParamId(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= MAX_INT ? n : null;
}

export function normalizeFromBill(bill) {
  if (!bill || !bill.cancelled_at) return null;
  return {
    id: bill.id,
    label: bill.invoice_no || String(bill.id),
    customer_id: bill.customer_id,
    invoice_date: bill.invoice_date,
    lines: (bill.lines ?? []).map(({ item_id, name, qty, unit, unit_price, heard }) => ({
      item_id: item_id ?? null,
      name,
      qty,
      unit: unit ?? null,
      unit_price,
      heard: heard ?? "",
    })),
    charges: bill.charges,
  };
}

export function createDraft({ defaultDate, customerId = null, saveKey, fromBill = null, makeKey = () => crypto.randomUUID() }) {
  if (fromBill) {
    return {
      save_key: saveKey,
      customer_id: fromBill.customer_id ?? null,
      invoice_no: "",
      invoice_date: fromBill.invoice_date || defaultDate,
      from_bill: { id: fromBill.id, label: fromBill.label },
      rows: fromBill.lines.map((line) => ({
        key: makeKey(),
        heard: line.heard ?? "",
        qty: line.qty ?? null,
        unit: line.unit ?? null,
        item_id: line.item_id ?? null,
        name: line.name ?? "",
        unit_price: line.unit_price ?? null,
        rate_from: line.unit_price != null ? "said" : null,
        status: line.item_id != null ? "sure" : "once",
        choices: [],
        unit_edited: true, // the unit is what the old bill said
      })),
      charges: fromBill.charges?.map(({ name, amount }) => ({ key: makeKey(), name, amount })),
    };
  }
  return {
    save_key: saveKey,
    customer_id: customerId ?? null,
    invoice_no: "",
    invoice_date: defaultDate,
    from_bill: null,
    rows: [],
  };
}

export function addLineRow(index, rows, text, key) {
  const clean = String(text ?? "").trim();
  if (!clean) return rows;
  const row = draftLine(index, clean);
  return [...rows, { key, ...row, heard: row.heard.slice(0, MAX_HEARD) }];
}

export function editRowQty(row, value) {
  return { ...row, qty: parseQtyInput(value) };
}

// A saved rate is for the item's own unit. It is only put aside, because the unit changes on every key: "p" is not yet "pcs".
export function editRowUnit(row, value) {
  const next = { ...row, unit: String(value ?? "").trim() || null, unit_edited: true };
  const saved = row.saved_rate ?? (row.rate_from === "saved" ? { unit: row.unit, unit_price: row.unit_price } : null);
  if (!saved || row.rate_from === "said" || row.rate_emptied) return next;
  const fits = unitCompatible(next.unit, saved.unit);
  return { ...next, saved_rate: saved, unit_price: fits ? saved.unit_price : null, rate_from: fits ? "saved" : null };
}

export function editRowRate(row, value) {
  const unit_price = parseRateInput(value);
  return { ...row, unit_price, rate_from: unit_price === null ? null : "said", rate_emptied: unit_price === null || undefined };
}

// A rate that was cleared, or typed wrong, stays empty and marked until someone gives one or replaces the
// item. The saved rate would look as if it had been accepted.
const fillRow = (row, item) => ({
  key: row.key,
  ...chooseItem(row, item),
  ...(row.rate_emptied && (row.item_id ?? item.id) === item.id && { unit_price: null, rate_from: null, rate_emptied: true }),
});

// Only for an item a person picks: saving the bill then remembers it for the words of this line.
export function pickRowItem(row, item) {
  return { ...fillRow(row, item), picked: true };
}

export function markRowOnce(row, name) {
  const nextName = name !== undefined ? String(name ?? "").trim() : row.name;
  return {
    ...row,
    item_id: null,
    name: nextName,
    status: "once",
    choices: [],
    first_name: firstName(row),
    // A saved rate belongs to the item that was replaced.
    saved_rate: undefined,
    ...(row.rate_from === "saved" && { unit_price: null, rate_from: null }),
  };
}

// A new mark for the customer each time someone chooses or types one by hand, so that a customer who was said
// before that can't take the place of theirs. It is not stored.
export const markCustomer = (draft) => ({ ...draft, customer_mark: {} });

// The heard list with what was said after a customer's name, "kajal white": it may be a line.
export function heardWith({ heard }, said) {
  const text = stripFillers(said);
  return text ? [...(heard ?? []), { key: `after-name-${Date.now().toString(36)}-${heard?.length ?? 0}`, text }] : heard;
}

// Answers the open question about the customer.
export const settleCustomer = (draft, customer) => ({
  ...draft,
  customer_id: customer.id,
  heard_customer: null,
  heard: draft.heard_customer ? heardWith(draft, wordsAfter(customer, draft.heard_customer.name)) : draft.heard,
});

// `asked` is the question about the customer that was open when the person chose. A newer one stays.
export const chooseCustomer = (draft, customer, asked) => markCustomer(
  draft.heard_customer === asked ? settleCustomer(draft, customer) : { ...draft, customer_id: customer.id },
);

export function removeRow(rows, key) {
  return rows.filter((row) => row.key !== key);
}

function rematchChoices(index, row) {
  const query = String(row.heard || row.name || "").trim();
  if (!query) return [];
  const match = matchLine(index, parseLine(query));
  // Never auto-pick a replacement for a deleted or unresolved item; ask the user to confirm.
  return match.item ? [match.item] : match.choices;
}

// Missing in a draft from before 2.1.0. The amount stays as typed, so a half-typed one is not lost.
function restoreCharges(charges, makeKey) {
  if (!Array.isArray(charges)) return undefined;
  return charges.filter((charge) => charge && typeof charge === "object").map(({ key, name, amount }) => ({
    key: typeof key === "string" && key ? key : makeKey(),
    name: typeof name === "string" ? name : "",
    amount: typeof amount === "string" || typeof amount === "number" ? amount : null,
  }));
}

// Words that did not become a line. `lost` counts recordings the page was closed on before they were
// written: the audio is gone, so all that can be kept is that something was said.
function restoreHeard({ heard, unwritten }, makeKey) {
  const list = (Array.isArray(heard) ? heard : []).filter((entry) => entry?.text || entry?.lost > 0).map(({ key, text, lost }) => ({
    key: typeof key === "string" && key ? key : makeKey(),
    ...(lost > 0 ? { lost } : { text: String(text) }),
  }));
  if (unwritten > 0) list.push({ key: makeKey(), lost: unwritten });
  return list.length ? list : undefined;
}

// `after` is the lines that were already there when the customer was said, so it still tells which question
// is newer once lines are removed. Drafts from before kept only how many there were.
function restoreHeardCustomer(asked, rows) {
  if (typeof asked?.name !== "string") return undefined;
  return { name: asked.name, after: Array.isArray(asked.after) ? asked.after : rows.slice(0, Number(asked.at) || 0).map(({ key }) => key) };
}

export function serializeDraft(draft) {
  return JSON.stringify({
    version: DRAFT_VERSION,
    save_key: draft.save_key,
    customer_id: draft.customer_id ?? null,
    invoice_no: draft.invoice_no ?? "",
    invoice_date: draft.invoice_date ?? "",
    from_bill: draft.from_bill ? { id: draft.from_bill.id, label: draft.from_bill.label } : null,
    rows: draft.rows.map((row) => ({
      key: row.key,
      heard: row.heard ?? "",
      qty: row.qty ?? null,
      unit: row.unit ?? null,
      item_id: row.item_id ?? null,
      name: row.name ?? "",
      unit_price: row.unit_price ?? null,
      rate_from: row.rate_from ?? null,
      status: row.status,
      unit_edited: row.unit_edited === true,
      rate_emptied: row.rate_emptied === true,
      first_name: row.first_name,
      picked: row.picked === true,
      choice_ids: (row.choices ?? []).map((c) => c.id),
    })),
    charges: draft.charges,
    heard: draft.heard,
    heard_customer: draft.heard_customer,
    unwritten: draft.unwritten,
  });
}

export function restoreDraft(raw, { itemsById, index, customersById, defaultDate, makeKey = () => crypto.randomUUID() }) {
  if (typeof raw !== "string" || !raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || parsed.version !== DRAFT_VERSION || !Array.isArray(parsed.rows)) {
    return null;
  }

  const rows = [];
  for (let i = 0; i < parsed.rows.length; i++) {
    const r = parsed.rows[i];
    if (!r || typeof r !== "object" || Array.isArray(r)) return null;
    if (typeof r.key !== "string" || !r.key || !VALID_STATUS.has(r.status)) return null;

    const heard = typeof r.heard === "string" ? r.heard : "";
    const name = typeof r.name === "string" ? r.name : "";
    const qty = r.qty == null ? null : parseQtyInput(r.qty);
    const unit = typeof r.unit === "string" && r.unit.trim() ? r.unit.trim() : null;
    let unit_price = r.unit_price == null ? null : parseRateInput(r.unit_price);
    let rate_from = unit_price !== null && VALID_RATE_FROM.has(r.rate_from) ? r.rate_from : null;
    let item_id = typeof r.item_id === "number" && Number.isInteger(r.item_id) && r.item_id >= 1 ? r.item_id : null;
    let status = r.status;
    let choices = [];
    let first_name = typeof r.first_name === "string" ? r.first_name : undefined;

    if (item_id !== null && !itemsById.has(item_id)) {
      first_name = firstName({ item_id, name, first_name });
      item_id = null;
      choices = rematchChoices(index, { heard, name });
      status = choices.length ? "ask" : "none";
      if (rate_from === "saved") {
        unit_price = null;
        rate_from = null;
      }
    } else if (status === "ask") {
      const ids = Array.isArray(r.choice_ids) ? r.choice_ids : [];
      choices = ids.map((id) => itemsById.get(id)).filter(Boolean).slice(0, 3);
      if (!choices.length) {
        choices = rematchChoices(index, { heard, name });
        status = choices.length ? "ask" : "none";
      }
    }

    let row = { key: r.key, heard, qty, unit, item_id, name, unit_price, rate_from, status, choices, ...(r.unit_edited === true && { unit_edited: true }), ...(r.rate_emptied === true && { rate_emptied: true }), ...(first_name && { first_name }) };
    // The item list may have changed since: "saved rate" must stay true, and a said rate stays as it was.
    if (status === "sure" && item_id !== null) {
      const item = itemsById.get(item_id);
      row = { ...fillRow(row, item), ...(r.picked === true && { picked: true }) };
      if (row.unit_edited) {
        // Done again as on the screen, where an empty rate only gives way to a saved one: an amount that was said is not for
        // whatever unit is typed later.
        const own = chooseItem({ heard, first_name }, item);
        const saved_rate = own.rate_from === "saved" ? { unit: own.unit, unit_price: own.unit_price } : undefined;
        row = editRowUnit(rate_from === "said" ? row : { ...row, unit_price: null, rate_from: null, saved_rate }, unit);
      }
    }
    rows.push(row);
  }

  const rawCustomerId = parsed.customer_id;
  const customer_id = typeof rawCustomerId === "number" && customersById.has(rawCustomerId) ? rawCustomerId : null;
  const from_bill = parsed.from_bill
    && typeof parsed.from_bill === "object"
    && typeof parsed.from_bill.id === "number"
    && Number.isInteger(parsed.from_bill.id)
    && typeof parsed.from_bill.label === "string"
    ? { id: parsed.from_bill.id, label: parsed.from_bill.label }
    : null;

  return {
    save_key: typeof parsed.save_key === "string" && UUID_RE.test(parsed.save_key) ? parsed.save_key.toLowerCase() : makeKey(),
    customer_id,
    invoice_no: typeof parsed.invoice_no === "string" ? parsed.invoice_no : "",
    invoice_date: isRealDate(parsed.invoice_date) ? parsed.invoice_date : defaultDate,
    from_bill,
    rows,
    charges: restoreCharges(parsed.charges, makeKey),
    heard: restoreHeard(parsed, makeKey),
    heard_customer: restoreHeardCustomer(parsed.heard_customer, rows),
  };
}

// `subtotal` is the items alone, for while the bill is being written. `total` is what will be saved.
export function computeBillSummary(rows, charges) {
  let unresolvedCount = 0;
  let incompleteCount = 0;

  for (const row of rows) {
    const amount = lineTotal(row);
    if (row.status === "ask" || row.status === "none") {
      unresolvedCount += 1;
    } else if (amount === null || !String(row.name ?? "").trim()) {
      incompleteCount += 1;
    }
  }

  return {
    ...billTotals(rows, charges),
    lineCount: rows.length,
    unresolvedCount,
    incompleteCount,
  };
}

export function buildBillPayload(draft) {
  return {
    save_key: draft.save_key,
    customer_id: draft.customer_id,
    invoice_no: draft.invoice_no,
    invoice_date: draft.invoice_date,
    lines: draft.rows.map((row) => ({
      item_id: row.item_id ?? null,
      name: row.name,
      qty: row.qty,
      unit: row.unit,
      unit_price: row.unit_price,
      heard: row.heard,
      picked: row.picked,
    })),
    charges: draft.charges?.map(({ name, amount }) => ({ name, amount })),
  };
}

export function findErrorRowIndex(message) {
  const m = /^Line (\d+):/.exec(String(message ?? ""));
  if (!m) return null;
  const idx = Number(m[1]) - 1;
  return Number.isInteger(idx) && idx >= 0 ? idx : null;
}

export function isDraftEmpty(draft) {
  if (!draft) return true;
  return !draft.customer_id
    && !draft.from_bill
    && !String(draft.invoice_no ?? "").trim()
    && (!Array.isArray(draft.rows) || draft.rows.length === 0)
    && !draft.charges?.length
    && !draft.heard?.length
    && !draft.heard_customer
    && !draft.unwritten;
}

export function hasDraftConflict(draft, { fromBill = null, initialCustomerId = null } = {}) {
  if (isDraftEmpty(draft)) return null;
  if (fromBill) {
    return draft.from_bill?.id === fromBill.id ? null : "from";
  }
  if (initialCustomerId != null) {
    return draft.customer_id === initialCustomerId ? null : "customer";
  }
  return null;
}

// Lines usually start with a quantity, so only a number typed on its own answers "Did you mean".
export function answerFromText(row, text) {
  const n = /^\s*([1-3])\s*$/.exec(text)?.[1];
  return (n && row?.choices[n - 1]) || null;
}

// The one open question that the highlight, the 1-3 badges, the number keys and Save all mean.
// While lines are being added it is the newest one a number can answer. Once Save has pointed to a
// line (guideKey), it is that line until it is answered, then the first still open from the top.
export function activeQuestion(rows, { guideKey = null, pickerKey = null } = {}) {
  const open = rows.filter((row) => row.status === "ask" || row.status === "none");
  if (guideKey !== null) return open.find((row) => row.key === guideKey) ?? open[0] ?? null;
  return open.findLast((row) => row.choices.length > 0 && row.key !== pickerKey) ?? null;
}

export function nextQuestion(rows, fromKey) {
  const from = rows.findIndex((row) => row.key === fromKey) + 1;
  return [...rows.slice(from), ...rows.slice(0, from)].find((row) => row.status === "ask" || row.status === "none") ?? null;
}
