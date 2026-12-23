const MAX_INT = 2147483647;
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

export function lineTotal(line) {
  if (!line || typeof line !== "object" || Array.isArray(line)) return null;
  const qty = parsePositiveInt(line.qty);
  const pricePaise = parsePaise(line.unit_price);
  if (qty === null || pricePaise === null) return null;
  const totalPaise = BigInt(qty) * pricePaise;
  return totalPaise <= MAX_TOTAL_PAISE ? Number(totalPaise) / 100 : null;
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
  let billTotalPaise = 0n;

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

    billTotalPaise += lineTotalPaise;
    if (billTotalPaise > MAX_TOTAL_PAISE) {
      return { error: "Bill total is too large." };
    }

    const heard = optionalText(raw.heard);
    if (heard === undefined || (heard && heard.length > 500)) {
      return { error: `Line ${n}: heard text must be 500 characters or fewer.` };
    }

    lines.push({
      item_id,
      name,
      qty,
      unit,
      unit_price: Number(pricePaise) / 100,
      line_total: Number(lineTotalPaise) / 100,
      heard,
    });
  }

  return {
    bill: {
      save_key: saveKey,
      customer_id,
      invoice_no,
      invoice_date,
      total: Number(billTotalPaise) / 100,
      lines,
    },
  };
}
