const MAX_INT = 2147483647;
export const MAX_HEARD = 500; // of a line's words
const MAX_UNIT_PRICE_PAISE = 9999999999n;
const MAX_TOTAL_PAISE = 999999999999n;

function parsePositiveInt(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 && value <= MAX_INT ? value : null;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!/^\d+$/.test(text)) return null;
    const n = Number(text);
    return n >= 1 && n <= MAX_INT ? n : null;
  }
  return null;
}

function parsePaise(value) {
  let text;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    text = String(value);
  } else if (typeof value === "string") {
    text = value.trim();
  } else {
    return null;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  const paise = BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
  return paise <= MAX_UNIT_PRICE_PAISE ? paise : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function optionalText(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text === "" ? null : text;
}

function isRealDate(value) {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

const rupees = (paise) => Number(paise) / 100;

function linePaise(line) {
  if (!line || typeof line !== "object" || Array.isArray(line)) return null;
  const qty = parsePositiveInt(line.qty);
  const pricePaise = parsePaise(line.unit_price);
  if (qty === null || pricePaise === null) return null;
  const totalPaise = BigInt(qty) * pricePaise;
  return totalPaise <= MAX_TOTAL_PAISE ? totalPaise : null;
}

export function lineTotal(line) {
  const totalPaise = linePaise(line);
  return totalPaise === null ? null : rupees(totalPaise);
}

// Lines and charges still being filled in count as nothing, so an unfinished bill can be added up too.
export function billTotals(lines, charges = []) {
  const sum = (amounts) => amounts.reduce((total, paise) => total + (paise ?? 0n), 0n);
  const subtotal = sum(lines.map(linePaise));
  const extra = sum(charges.map((charge) => parsePaise(charge.amount)));
  const over = (subtotal + extra) % 100n;
  const roundOff = over > 50n ? 100n - over : -over; // the shop drops exactly 50 paise
  return { subtotal: rupees(subtotal), charges: rupees(extra), round_off: rupees(roundOff), total: rupees(subtotal + extra + roundOff) };
}

export function validateBill(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { error: "Bill details are missing." };
  }

  const saveKey = typeof payload.save_key === "string" ? payload.save_key.trim().toLowerCase() : "";
  if (!UUID_RE.test(saveKey)) return { error: "Missing save key. Reload and try again." };

  const customer_id = parsePositiveInt(payload.customer_id);
  if (customer_id === null) return { error: "Pick a customer." };

  const invoice_no = optionalText(payload.invoice_no);
  if (invoice_no === undefined || (invoice_no && invoice_no.length > 40)) {
    return { error: "Bill number must be 40 characters or fewer." };
  }

  const invoice_date = optionalText(payload.invoice_date);
  if (invoice_date === undefined || (invoice_date && !isRealDate(invoice_date))) {
    return { error: "Enter a valid bill date." };
  }

  if (!Array.isArray(payload.lines) || payload.lines.length < 1) {
    return { error: "Add at least one item." };
  }
  if (payload.lines.length > 200) {
    return { error: "A bill can have at most 200 items." };
  }

  const lines = [];

  for (let i = 0; i < payload.lines.length; i++) {
    const raw = payload.lines[i];
    const n = i + 1;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { error: `Line ${n}: item details are invalid.` };
    }

    let item_id = null;
    if (raw.item_id !== null && raw.item_id !== undefined && raw.item_id !== "") {
      item_id = parsePositiveInt(raw.item_id);
      if (item_id === null) return { error: `Line ${n}: pick a valid item.` };
    }

    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!name) return { error: `Line ${n}: enter an item name.` };
    if (name.length > 200) return { error: `Line ${n}: item name must be 200 characters or fewer.` };

    const qty = parsePositiveInt(raw.qty);
    if (qty === null) return { error: `Line ${n}: enter a quantity.` };

    const unit = optionalText(raw.unit);
    if (unit === undefined || (unit && unit.length > 30)) {
      return { error: `Line ${n}: unit must be 30 characters or fewer.` };
    }

    const pricePaise = parsePaise(raw.unit_price);
    if (pricePaise === null) return { error: `Line ${n}: enter a valid rate.` };

    const lineTotalPaise = BigInt(qty) * pricePaise;
    if (lineTotalPaise > MAX_TOTAL_PAISE) {
      return { error: `Line ${n}: line total is too large.` };
    }

    const heard = optionalText(raw.heard);
    if (heard === undefined || (heard && heard.length > MAX_HEARD)) {
      return { error: `Line ${n}: heard text must be ${MAX_HEARD} characters or fewer.` };
    }

    lines.push({
      item_id,
      name,
      qty,
      unit,
      unit_price: rupees(pricePaise),
      line_total: rupees(lineTotalPaise),
      heard,
      ...(raw.picked === true && item_id !== null && { picked: true }),
    });
  }

  const rawCharges = payload.charges ?? [];
  if (!Array.isArray(rawCharges)) return { error: "Extra charges are invalid." };
  if (rawCharges.length > 10) return { error: "A bill can have at most 10 extra charges." };

  const charges = [];
  for (const [i, raw] of rawCharges.entries()) {
    const name = typeof raw?.name === "string" ? raw.name.trim() : "";
    if (!name) return { error: `Charge ${i + 1}: enter a name.` };
    if (name.length > 60) return { error: `Charge ${i + 1}: name must be 60 characters or fewer.` };
    const amount = parsePaise(raw.amount);
    if (!amount) return { error: `Charge ${i + 1}: enter a valid amount.` };
    charges.push({ name, amount: rupees(amount) });
  }

  const { round_off, total } = billTotals(lines, charges);
  // Checked last because rounding up can take the total past what fits.
  if (total > rupees(MAX_TOTAL_PAISE)) return { error: "Bill total is too large." };

  return {
    bill: {
      save_key: saveKey,
      customer_id,
      invoice_no,
      invoice_date,
      charges,
      round_off,
      total,
      lines,
    },
  };
}
