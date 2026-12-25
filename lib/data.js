import { sql } from "./db.js";
import { validateBill } from "./bill.js";
import { buildIndex } from "./catalog.js";
import { rememberedName } from "./match.js";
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
    await tx`alter table invoices add column if not exists charges jsonb not null default '[]'`;
    await tx`alter table invoices add column if not exists round_off numeric(4,2) not null default 0`;
    await tx`alter table invoice_items add column if not exists unit text`;
    await tx`create table if not exists item_aliases (
      id serial primary key,
      alias text not null check (length(alias) between 3 and 200),
      item_id int not null references items(id) on delete cascade,
      invoice_id int references invoices(id) on delete set null,
      created_at timestamptz not null default now(),
      unique (alias, item_id)
    )`;
    await tx`create index if not exists invoice_items_invoice_id_idx on invoice_items (invoice_id)`;
    await tx`create index if not exists invoices_customer_id_idx on invoices (customer_id)`;
    await tx`create index if not exists invoices_invoice_date_idx on invoices (invoice_date)`;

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
  const [saved] = await tx`select customer_id, invoice_no, invoice_date::text as invoice_date, charges, total::float8 as total from invoices where id = ${id}`;
  const lines = await tx`select item_id, name, qty, unit, unit_price::float8 as unit_price, raw_text as heard
    from invoice_items where invoice_id = ${id} order by id`;
  const content = (b, date) => JSON.stringify([b.customer_id, b.invoice_no, date, b.total, b.charges.map((c) => [c.name, c.amount]),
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

    const inserted = await tx`insert into invoices (save_key, invoice_no, customer_id, invoice_date, charges, round_off, total)
      values (
        ${bill.save_key},
        ${bill.invoice_no},
        ${bill.customer_id},
        coalesce(${bill.invoice_date}::date, (now() at time zone 'Asia/Kolkata')::date),
        ${tx.json(bill.charges)},
        ${bill.round_off.toFixed(2)}::numeric(4,2),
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

    const picked = bill.lines.filter((line) => line.picked);
    const index = picked.length ? buildIndex(await tx`select id, name, unit, sell_price from items`) : null;
    const picks = picked.map((line) => ({ alias: rememberedName(index, line), item_id: line.item_id, invoice_id: invoiceId }))
      .filter((pick) => pick.alias);
    if (picks.length) await tx`insert into item_aliases ${tx(picks, "alias", "item_id", "invoice_id")} on conflict do nothing`;
    return { id: invoiceId, already_saved: false };
  });
}

// Bills without a number are shown as "Bill 12", so the word itself is not something to look for.
function searchWords(q) {
  const words = q.replace(/₹\s+/g, "₹").split(/\s+/).filter(Boolean);
  return words.length > 1 ? words.filter((word) => word.toLowerCase() !== "bill") : words;
}

// Shared by the list and its counts, so the two cannot disagree.
function billFilter(filters) {
  const params = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};
  const conditions = [];

  const customerId = parseId(params.customer_id);
  if (customerId !== null) conditions.push(sql`i.customer_id = ${customerId}`);

  const from = typeof params.from === "string" && isRealDate(params.from) ? params.from.trim() : null;
  if (from) conditions.push(sql`i.invoice_date >= ${from}::date`);

  const to = typeof params.to === "string" && isRealDate(params.to) ? params.to.trim() : null;
  if (to) conditions.push(sql`i.invoice_date <= ${to}::date`);

  const itemId = parseId(params.item);
  if (itemId !== null) conditions.push(sql`exists (select 1 from invoice_items ii where ii.invoice_id = i.id and ii.item_id = ${itemId})`);

  const oneOff = normalizeKey(typeof params.one_off === "string" ? params.one_off : "");
  if (oneOff) {
    conditions.push(sql`exists (select 1 from invoice_items ii where ii.invoice_id = i.id and ii.item_id is null
      and lower(regexp_replace(btrim(ii.name), '\\s+', ' ', 'g')) = ${oneOff})`);
  }

  const q = typeof params.q === "string" ? params.q.trim() : "";
  if (q) {
    const tokens = searchWords(q);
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

  return conditions.length
    ? sql`where ${conditions.reduce((acc, part) => sql`${acc} and ${part}`)}`
    : sql``;
}

export async function countBills(filters = {}) {
  await ensureDb();
  const [counts] = await sql`select count(*) filter (where i.cancelled_at is null)::int as bills,
      count(*) filter (where i.cancelled_at is not null)::int as cancelled
    from invoices i join customers cu on cu.id = i.customer_id
    ${billFilter(filters)}`;
  return { ...counts };
}

export async function searchBills(filters = {}) {
  await ensureDb();
  const params = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};

  const counts = await countBills(filters);
  const count = counts.bills + counts.cancelled;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const rawPage = parsePage(params.page);
  const page = Math.min(Math.max(1, rawPage), pages);
  return { bills: await listBills(params, PAGE_SIZE, (page - 1) * PAGE_SIZE), counts, count, page, pages };
}

async function listBills(filters, limit, offset = 0) {
  // The bill with exactly the number asked for goes above all that merely contain it.
  const number = searchWords(typeof filters.q === "string" ? filters.q : "").join(" ").toLowerCase();
  const exact = number ? sql`lower(coalesce(nullif(btrim(i.invoice_no), ''), i.id::text)) = ${number} desc,` : sql``;
  const rows = await sql`select i.id, i.invoice_no, i.invoice_date::text as invoice_date,
      i.total::float8 as total, i.cancelled_at, i.customer_id, cu.name as customer
    from invoices i join customers cu on cu.id = i.customer_id
    ${billFilter(filters)}
    order by ${exact} i.invoice_date desc, i.id desc
    limit ${limit} offset ${offset}`;
  return rows.map((row) => ({ ...row }));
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
      i.charges, i.round_off::float8 as round_off, i.total::float8 as total,
      i.created_at, i.cancelled_at, i.customer_id, cu.name as customer, cu.phone, cu.address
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

export async function getItemName(id) {
  const itemId = parseId(id);
  if (itemId === null) return null;
  await ensureDb();
  const [item] = await sql`select name from items where id = ${itemId}`;
  return item?.name ?? null;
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
  const rows = await sql`select alias, item_id from item_aliases order by id`;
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

const PERIODS = { "7d": [7, "day"], "30d": [30, "day"], "12m": [12, "month"] };

const TOP_CATEGORIES = 5;
const paise = (rupees) => Math.round(rupees * 100);

// Parts of a period's total, added up in paise so they match it exactly. Bills from before 2.0.0 could
// have a total rounded by hand, so what nothing else explains is shown as its own part.
function splitByCategory(rows, { charges, round_off }, billed) {
  const sum = (list) => list.reduce((total, row) => total + paise(row.total), 0);
  const named = rows.filter((row) => row.name !== null);
  const rest = named.slice(TOP_CATEGORIES);
  return [
    ...named.slice(0, TOP_CATEGORIES).map((row) => ({ kind: "category", name: row.name, total: paise(row.total) })),
    { kind: "other", name: rest.length === 1 ? rest[0].name : "Other", total: sum(rest) },
    { kind: "one-off", name: "One-off items", total: sum(rows.filter((row) => row.name === null)) },
    { kind: "charges", name: "Extra charges", total: paise(charges) },
    { kind: "round-off", name: "Round off", total: paise(round_off) },
    { kind: "rounding", name: "Rounding on old bills", total: paise(billed) - sum(rows) - paise(charges) - paise(round_off) },
  ].filter((part) => part.total !== 0).map((part) => ({ ...part, total: part.total / 100 }));
}

// Figures for the home page. Cancelled bills never count, and days are the bills' own dates in India.
// A period is compared with the one just before it. Twelve months end part-way through a month, so
// they are compared up to the same day a year earlier.
export async function getDashboard({ period, now = new Date() } = {}) {
  await ensureDb();
  const key = typeof period === "string" && Object.hasOwn(PERIODS, period) ? period : "30d";
  const [count, unit] = PERIODS[key];
  const step = `1 ${unit}`;
  const [day] = await sql`select today::text, month_from::text, last_month_from::text,
      least(last_month_from + (today - month_from), month_from - 1)::text as last_month_to,
      from_day::text as from, (from_day - ${count}::int * ${step}::interval)::date::text as last_from,
      (today - ${count}::int * ${step}::interval)::date::text as last_to
    from (select (${now}::timestamptz at time zone 'Asia/Kolkata')::date as today) as d,
      lateral (select date_trunc('month', today)::date as month_from) as m,
      lateral (select (month_from - interval '1 month')::date as last_month_from) as l,
      lateral (select (date_trunc(${unit}, today) - (${count}::int - 1) * ${step}::interval)::date as from_day) as p`;

  const sums = (from, to) => sql`select coalesce(sum(total), 0)::float8 as total, count(*)::int as bills,
      coalesce(round(avg(total), 2), 0)::float8 as average
    from invoices where cancelled_at is null and invoice_date between ${from}::date and ${to}::date`;
  // Cancelled bills are only ever counted apart, so a figure can say why its list is longer.
  const counted = sql`count(distinct i.id) filter (where i.cancelled_at is null)::int as bills,
      count(distinct i.id) filter (where i.cancelled_at is not null)::int as cancelled`;
  const [[today], [month], [lastMonth], [chosen], [before], points, categories, [extras], recent, customers, items] = await Promise.all([
    sums(day.today, day.today),
    sums(day.month_from, day.today),
    sums(day.last_month_from, day.last_month_to),
    sums(day.from, day.today),
    sums(day.last_from, day.last_to),

    sql`with days as (
        select invoice_date as day, sum(total) as total, count(*) as bills from invoices
        where cancelled_at is null and invoice_date between ${day.last_from}::date and ${day.today}::date group by 1
      )
      select b."from"::text, b."to"::text, now.*, b.last_from::text, b.last_to::text, before.*
      from generate_series(0, ${count}::int - 1) as n,
        lateral (select (${day.from}::date + n * ${step}::interval)::date as "from",
          least((${day.from}::date + (n + 1) * ${step}::interval)::date - 1, ${day.today}::date) as "to",
          (${day.last_from}::date + n * ${step}::interval)::date as last_from,
          least((${day.last_from}::date + (n + 1) * ${step}::interval)::date - 1, ${day.last_to}::date) as last_to) as b,
        lateral (select coalesce(sum(total), 0)::float8 as total, coalesce(sum(bills), 0)::int as bills
          from days where day between b."from" and b."to") as now,
        lateral (select coalesce(sum(total), 0)::float8 as last_total, coalesce(sum(bills), 0)::int as last_bills
          from days where day between b.last_from and b.last_to) as before
      order by n`,

    sql`select it.category as name, sum(ii.line_total)::float8 as total
      from invoices i join invoice_items ii on ii.invoice_id = i.id left join items it on it.id = ii.item_id
      where i.cancelled_at is null and i.invoice_date between ${day.from}::date and ${day.today}::date
      group by it.category
      order by sum(ii.line_total) desc, it.category`,

    sql`select coalesce(sum(round_off), 0)::float8 as round_off, coalesce(sum(
        (select sum((charge->>'amount')::numeric) from jsonb_array_elements(charges) as charge)), 0)::float8 as charges
      from invoices where cancelled_at is null and invoice_date between ${day.from}::date and ${day.today}::date`,

    sql`select i.id, i.invoice_no, i.invoice_date::text as invoice_date, i.total::float8 as total,
        i.cancelled_at is not null as cancelled, i.customer_id, cu.name as customer
      from invoices i join customers cu on cu.id = i.customer_id
      order by i.invoice_date desc, i.id desc limit 8`,

    sql`select cu.id, cu.name, ${counted}, sum(i.total) filter (where i.cancelled_at is null)::float8 as total
      from invoices i join customers cu on cu.id = i.customer_id
      where i.invoice_date between ${day.from}::date and ${day.today}::date
      group by cu.id
      having count(*) filter (where i.cancelled_at is null) > 0
      order by sum(i.total) filter (where i.cancelled_at is null) desc, cu.name, cu.id limit 5`,

    // A one-off line has no item to group by, so its name stands in for one.
    sql`select ii.item_id, it.unit, ${counted},
        (array_agg(ii.name order by i.invoice_date desc, i.id desc) filter (where i.cancelled_at is null))[1] as name,
        sum(ii.line_total) filter (where i.cancelled_at is null)::float8 as total
      from invoices i join invoice_items ii on ii.invoice_id = i.id left join items it on it.id = ii.item_id
      where i.invoice_date between ${day.from}::date and ${day.today}::date
      group by ii.item_id, it.id, case when ii.item_id is null then lower(regexp_replace(btrim(ii.name), '\\s+', ' ', 'g')) end
      having count(*) filter (where i.cancelled_at is null) > 0
      order by sum(ii.line_total) filter (where i.cancelled_at is null) desc, name, ii.item_id limit 5`,
  ]);

  return {
    today: { date: day.today, total: today.total, bills: today.bills },
    month: { from: day.month_from, to: day.today, ...month, last: { from: day.last_month_from, to: day.last_month_to, ...lastMonth } },
    period: {
      key, from: day.from, to: day.today, total: chosen.total, bills: chosen.bills,
      last: { from: day.last_from, to: day.last_to, total: before.total, bills: before.bills },
      points: points.map(({ last_from, last_to, last_total, last_bills, ...point }) => ({
        ...point, last: { from: last_from, to: last_to, total: last_total, bills: last_bills },
      })),
    },
    categories: splitByCategory(categories, extras, chosen.total),
    recent: recent.map((row) => ({ ...row })),
    customers: customers.map((row) => ({ ...row })),
    items: items.map((row) => ({ ...row })),
  };
}

// Every day of one month with its bills. Without a real past month it shows the current one.
export async function getBillCalendar({ month, now = new Date() } = {}) {
  await ensureDb();
  const asked = typeof month === "string" && isRealDate(`${month}-01`) ? `${month}-01` : null;
  const [shown] = await sql`select today::text, "from"::text, to_char("from", 'YYYY-MM') as month,
      to_char("from" - interval '1 month', 'YYYY-MM') as previous,
      case when "from" < current then to_char("from" + interval '1 month', 'YYYY-MM') end as next
    from (select (${now}::timestamptz at time zone 'Asia/Kolkata')::date as today) as d,
      lateral (select date_trunc('month', today)::date as current) as c,
      lateral (select least(${asked}::date, current) as "from") as f`;
  const days = await sql`select d::date::text as date, count(i.id) filter (where i.cancelled_at is null)::int as bills,
      count(i.id) filter (where i.cancelled_at is not null)::int as cancelled,
      coalesce(sum(i.total) filter (where i.cancelled_at is null), 0)::float8 as total
    from generate_series(${shown.from}::date, ${shown.from}::date + interval '1 month' - interval '1 day', interval '1 day') as d
      left join invoices i on i.invoice_date = d::date
    group by d order by d`;
  return {
    month: shown.month, previous: shown.previous, next: shown.next, today: shown.today,
    bills: days.reduce((sum, row) => sum + row.bills, 0),
    cancelled: days.reduce((sum, row) => sum + row.cancelled, 0),
    days: days.map((row) => ({ ...row })),
  };
}

// Everything the search box can jump to.
export async function searchAll(query) {
  const q = typeof query === "string" ? query.trim().slice(0, 200) : "";
  if (!q) return { bills: [], customers: [], items: [] };
  await ensureDb();
  const like = (text) => text.replace(/[\\%_]/g, "\\$&");
  const words = q.split(/\s+/).map((word) => `%${like(word)}%`);
  const starts = `${like(q)}%`;
  const digits = /^[+\d() -]+$/.test(q) ? q.replace(/\D/g, "") : "";

  const [bills, customers, items] = await Promise.all([
    listBills({ q }, 5),
    sql`select id, name, phone from customers
      where name ilike all(${words}::text[]) or (${digits.length >= 4} and regexp_replace(phone, '\\D', '', 'g') like ${`%${digits}%`})
      order by name ilike ${starts} desc, lower(name), id limit 5`,
    sql`select id, name, unit, sell_price::float8 as sell_price from items
      where name ilike all(${words}::text[]) or sku ilike ${starts}
      order by name ilike ${starts} desc, lower(name), id limit 5`,
  ]);
  return {
    bills: bills.map(({ id, invoice_no, invoice_date, total, cancelled_at, customer }) => (
      { id, invoice_no, invoice_date, total, cancelled: cancelled_at !== null, customer }
    )),
    customers: customers.map((row) => ({ ...row })),
    items: items.map((row) => ({ ...row })),
  };
}

export async function countCustomersAndItems() {
  await ensureDb();
  const [counts] = await sql`select (select count(*) from customers)::int as customers, (select count(*) from items)::int as items`;
  return { ...counts };
}
