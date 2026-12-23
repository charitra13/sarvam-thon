import { sql } from "./db.js";
import { validateBill } from "./bill.js";
import { seedItems, seedCustomers } from "./seed.js";

const PAGE_SIZE = 50;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CUSTOMERS_LOCK = 4243;
const ITEMS_LOCK = 4244;

function normalizeKey(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function isRealDate(value) {
  if (typeof value !== "string") return false;
  const m = DATE_RE.exec(value.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

const MONEY_TOKEN_RE = /^₹?(?:\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;

function parseMoneyNumber(value) {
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
  return Number(text);
}

function parsePage(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 ? value : 1;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isFinite(n) && n >= 1 ? n : 1;
  }
  return 1;
}

let ready;
// Creates tables and seeds demo items and customers once per server instance.
export function ensureDb() {
  ready ??= init().catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

async function init() {
  await sql.begin(async (tx) => {
    // Serialises cold starts so two instances never seed twice.
    await tx`select pg_advisory_xact_lock(4242)`;
    await tx`create table if not exists items (
      id serial primary key,
      sku text unique not null,
      name text not null,
      category text not null default 'Uncategorized',
      unit text not null default 'pc',
      sell_price numeric(10,2) not null default 0
    )`;
    await tx`create table if not exists customers (
      id serial primary key,
      name text not null,
      phone text,
      address text,
      created_at timestamptz not null default now()
    )`;
    await tx`create table if not exists invoices (
      id serial primary key,
      invoice_no text,
      customer_id int not null references customers(id),
      invoice_date date not null default (now() at time zone 'Asia/Kolkata')::date,
      total numeric(12,2) not null default 0,
      created_at timestamptz not null default now()
    )`;
    await tx`create table if not exists invoice_items (
      id serial primary key,
      invoice_id int not null references invoices(id) on delete cascade,
      item_id int references items(id),
      raw_text text,
      name text not null,
      qty int not null,
      unit_price numeric(10,2) not null,
      line_total numeric(12,2) not null
    )`;

    await tx`alter table invoices add column if not exists cancelled_at timestamptz`;
    await tx`alter table invoices add column if not exists save_key uuid`;
    await tx`create unique index if not exists invoices_save_key_idx on invoices (save_key)`;
    await tx`alter table invoice_items add column if not exists unit text`;
    await tx`create index if not exists invoice_items_invoice_id_idx on invoice_items (invoice_id)`;
    await tx`create index if not exists invoices_customer_id_idx on invoices (customer_id)`;

    const [{ n }] = await tx`select count(*)::int as n from items`;
    if (n > 0) return;

    for (const i of seedItems) {
      await tx`insert into items (sku, name, category, unit, sell_price)
        values (${i.sku}, ${i.name}, ${i.category}, ${i.unit}, ${i.sell_price})`;
    }
    for (const c of seedCustomers) {
      await tx`insert into customers (name, phone, address) values (${c.name}, ${c.phone}, ${c.address})`;
    }
  });
}

function parseId(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 && value <= 2147483647 ? value : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return n >= 1 && n <= 2147483647 ? n : null;
  }
  return null;
}

// The bill is already stored. Says whether what is being saved now differs from it, so changes made
// after a lost reply, or in a second tab, are never dropped without telling the person.
async function repeatSave(tx, id, bill) {
  const [saved] = await tx`select customer_id, invoice_no, invoice_date::text as invoice_date from invoices where id = ${id}`;
  const lines = await tx`select item_id, name, qty, unit, unit_price::float8 as unit_price, raw_text as heard
    from invoice_items where invoice_id = ${id} order by id`;
  const content = (b, date) => JSON.stringify([b.customer_id, b.invoice_no, date,
    b.lines.map((l) => [l.item_id, l.name, l.qty, l.unit, l.unit_price, l.heard])]);
  const changed = content(bill, bill.invoice_date) !== content({ ...saved, lines }, bill.invoice_date && saved.invoice_date);
  return { id, already_saved: true, changed };
}

export async function createBill(input) {
  const { bill, error } = validateBill(input);
  if (error) throw new Error(error);
  await ensureDb();
  return sql.begin(async (tx) => {
    // Checked first because a conflicting insert would use up a bill number.
    const [saved] = await tx`select id from invoices where save_key = ${bill.save_key}`;
    if (saved) return repeatSave(tx, saved.id, bill);

    const inserted = await tx`insert into invoices (save_key, invoice_no, customer_id, invoice_date, total)
      values (
        ${bill.save_key},
        ${bill.invoice_no},
        ${bill.customer_id},
        coalesce(${bill.invoice_date}::date, (now() at time zone 'Asia/Kolkata')::date),
        ${bill.total.toFixed(2)}::numeric(12,2)
      )
      on conflict (save_key) do nothing
      returning id`;

    if (!inserted.length) {
      const [existing] = await tx`select id from invoices where save_key = ${bill.save_key}`;
      return repeatSave(tx, existing.id, bill);
    }

    const invoiceId = inserted[0].id;
    const rows = bill.lines.map((line) => ({
      invoice_id: invoiceId,
      item_id: line.item_id,
      raw_text: line.heard,
      name: line.name,
      qty: line.qty,
      unit: line.unit,
      unit_price: line.unit_price.toFixed(2),
      line_total: line.line_total.toFixed(2),
    }));
    await tx`insert into invoice_items ${tx(rows, "invoice_id", "item_id", "raw_text", "name", "qty", "unit", "unit_price", "line_total")}`;
    return { id: invoiceId, already_saved: false };
  });
}

export async function searchBills(filters = {}) {
  await ensureDb();
  const params = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};
  const conditions = [];

  const customerId = parseId(params.customer_id);
  if (customerId !== null) conditions.push(sql`i.customer_id = ${customerId}`);

  const from = typeof params.from === "string" && isRealDate(params.from) ? params.from.trim() : null;
  if (from) conditions.push(sql`i.invoice_date >= ${from}::date`);

  const to = typeof params.to === "string" && isRealDate(params.to) ? params.to.trim() : null;
  if (to) conditions.push(sql`i.invoice_date <= ${to}::date`);

  const q = typeof params.q === "string" ? params.q.trim() : "";
  if (q) {
    // Bills without a number are shown as "Bill 12", so the word itself is not something to look for.
    const words = q.replace(/₹\s+/g, "₹").split(/\s+/).filter(Boolean);
    const tokens = words.length > 1 ? words.filter((word) => word.toLowerCase() !== "bill") : words;
    for (const token of tokens) {
      const pat = `%${token.replace(/[\\%_]/g, "\\$&")}%`;
      const branches = [
        sql`coalesce(nullif(btrim(i.invoice_no), ''), i.id::text) ilike ${pat} escape '\\'`,
        sql`cu.name ilike ${pat} escape '\\'`,
        sql`cu.phone ilike ${pat} escape '\\'`,
        sql`exists (select 1 from invoice_items ii where ii.invoice_id = i.id and (ii.name ilike ${pat} escape '\\' or ii.raw_text ilike ${pat} escape '\\'))`,
      ];
      const digits = token.replace(/\D/g, "");
      if (digits.length >= 4 && /^\+?[\d()-]+$/.test(token)) {
        branches.push(sql`regexp_replace(cu.phone, '\\D', '', 'g') like ${`%${digits}%`}`);
      }
      if (MONEY_TOKEN_RE.test(token)) {
        const cleaned = token.replace(/^₹/, "").replace(/,/g, "");
        if (Number(cleaned) <= 9999999999.99) {
          branches.push(sql`i.total = ${cleaned}::numeric(12,2)`);
        }
      }
      conditions.push(sql`(${branches.reduce((acc, part) => sql`${acc} or ${part}`)})`);
    }
  }

  const where = conditions.length
    ? sql`where ${conditions.reduce((acc, part) => sql`${acc} and ${part}`)}`
    : sql``;

  const [{ count }] = await sql`select count(*)::int as count
    from invoices i join customers cu on cu.id = i.customer_id
    ${where}`;

  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const rawPage = parsePage(params.page);
  const page = Math.min(Math.max(1, rawPage), pages);
  const offset = (page - 1) * PAGE_SIZE;

  const rows = await sql`select i.id, i.invoice_no, i.invoice_date::text as invoice_date,
      i.total::float8 as total, i.cancelled_at, i.customer_id, cu.name as customer
    from invoices i join customers cu on cu.id = i.customer_id
    ${where}
    order by i.invoice_date desc, i.id desc
    limit ${PAGE_SIZE} offset ${offset}`;

  return { bills: rows.map((row) => ({ ...row })), count, page, pages };
}

export async function cancelBill(id) {
  const billId = parseId(id);
  if (billId === null) return false;
  await ensureDb();
  const rows = await sql`update invoices set cancelled_at = now()
    where id = ${billId} and cancelled_at is null returning id`;
  return rows.length > 0;
}

export async function getBill(id) {
  const billId = parseId(id);
  if (billId === null) return null;
  await ensureDb();
  const [bill] = await sql`select i.id, i.invoice_no, i.invoice_date::text as invoice_date,
      i.total::float8 as total, i.created_at, i.cancelled_at, i.customer_id,
      cu.name as customer, cu.phone, cu.address
    from invoices i join customers cu on cu.id = i.customer_id where i.id = ${billId}`;
  if (!bill) return null;
  const lines = await sql`select ii.id, ii.item_id, it.sku, ii.name, ii.qty, ii.unit,
      ii.unit_price::float8 as unit_price, ii.line_total::float8 as line_total,
      ii.raw_text as heard
    from invoice_items ii left join items it on it.id = ii.item_id
    where ii.invoice_id = ${billId} order by ii.id`;
  return { ...bill, lines: lines.map((line) => ({ ...line })) };
}

export async function listItems() {
  await ensureDb();
  const rows = await sql`select id, sku, name, category, unit, sell_price::float8 as sell_price from items order by category, name`;
  return rows.map((row) => ({ ...row }));
}

export async function updateItem({ id, name, unit, sell_price } = {}) {
  const itemId = parseId(id);
  if (itemId === null) return { error: "Item not found." };
  await ensureDb();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${ITEMS_LOCK})`;
    const [existing] = await tx`select id, name, unit, sell_price::float8 as sell_price from items where id = ${itemId}`;
    if (!existing) return { error: "Item not found." };

    const nextName = name !== undefined ? String(name ?? "").trim() : existing.name;
    const nextUnit = unit !== undefined ? String(unit ?? "").trim() : existing.unit;
    const nextPrice = sell_price !== undefined ? parseMoneyNumber(sell_price) : existing.sell_price;

    if (!nextName || nextName.length > 200) return { error: "Enter a valid item name." };
    if (!nextUnit || nextUnit.length > 30) return { error: "Enter a valid unit." };
    if (nextPrice === null || nextPrice > 99999999.99) return { error: "Enter a valid rate." };

    // Older data may hold duplicates; they must not block a plain rate change.
    const renamed = normalizeKey(nextName) !== normalizeKey(existing.name) || normalizeKey(nextUnit) !== normalizeKey(existing.unit);
    const [dup] = !renamed ? [] : await tx`select id from items
      where id <> ${itemId}
        and lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = ${normalizeKey(nextName)}
        and lower(regexp_replace(btrim(unit), '\\s+', ' ', 'g')) = ${normalizeKey(nextUnit)}
      limit 1`;
    if (dup) return { error: "An item with this name and unit already exists." };

    const [item] = await tx`update items
      set name = ${nextName}, unit = ${nextUnit}, sell_price = ${nextPrice.toFixed(2)}::numeric(10,2)
      where id = ${itemId}
      returning id, sku, name, category, unit, sell_price::float8 as sell_price`;
    return { item: { ...item } };
  });
}

export async function addItem({ name, category, unit, sell_price } = {}) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanCategory = typeof category === "string" && category.trim() ? category.trim() : "Uncategorized";
  const cleanUnit = typeof unit === "string" && unit.trim() ? unit.trim() : "pc";
  const price = parseMoneyNumber(sell_price);

  if (!cleanName || cleanName.length > 200) return { error: "Add the item name." };
  if (cleanUnit.length > 30) return { error: "Enter a valid unit." };
  if (price === null || price > 99999999.99) return { error: "Enter a valid rate." };

  await ensureDb();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${ITEMS_LOCK})`;
    const [dup] = await tx`select id from items
      where lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = ${normalizeKey(cleanName)}
        and lower(regexp_replace(btrim(unit), '\\s+', ' ', 'g')) = ${normalizeKey(cleanUnit)}
      limit 1`;
    if (dup) return { error: "An item with this name and unit already exists." };

    const [{ next }] = await tx`select greatest(
        coalesce(max(id), 0) + 101,
        coalesce(max(case when sku ~ '^LBD-[0-9]{1,12}$' then substring(sku from 5)::bigint end), 100) + 1
      )::bigint as next from items`;
    const sku = "LBD-" + String(next).padStart(6, "0");
    const [item] = await tx`insert into items (sku, name, category, unit, sell_price)
      values (${sku}, ${cleanName}, ${cleanCategory}, ${cleanUnit}, ${price.toFixed(2)}::numeric(10,2))
      returning id, sku, name, category, unit, sell_price::float8 as sell_price`;
    return { item: { ...item } };
  });
}

export async function listAliases() {
  await ensureDb();
  const [{ reg }] = await sql`select to_regclass('item_aliases') as reg`;
  if (!reg) return [];
  const rows = await sql`select alias, item_id from item_aliases`;
  return rows.map((row) => ({ ...row }));
}

export async function listCustomers() {
  await ensureDb();
  const rows = await sql`select id, name, phone, address from customers order by lower(name), name, id`;
  return rows.map((row) => ({ ...row }));
}

export async function getCustomer(id) {
  const customerId = parseId(id);
  if (customerId === null) return null;
  await ensureDb();
  const [customer] = await sql`select id, name, phone, address from customers where id = ${customerId}`;
  return customer ? { ...customer } : null;
}

export async function addCustomer({ name, phone, address } = {}) {
  const cleanName = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (!cleanName) return { error: "Enter the customer name." };
  const cleanPhone = typeof phone === "string" && phone.trim() ? phone.trim() : null;
  const cleanAddress = typeof address === "string" && address.trim() ? address.trim() : null;

  await ensureDb();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${CUSTOMERS_LOCK})`;
    const [existing] = await tx`select id from customers
      where lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = ${normalizeKey(cleanName)}
      limit 1`;
    if (existing) {
      return {
        error: "A customer with this name already exists. Pick the existing one, or add something like the area to tell them apart.",
      };
    }
    const [customer] = await tx`insert into customers (name, phone, address)
      values (${cleanName}, ${cleanPhone}, ${cleanAddress})
      returning id, name, phone, address`;
    return { customer: { ...customer } };
  });
}
