import { sql } from "./db.js";
import { seedItems, seedCustomers } from "./seed.js";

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
      invoice_date date not null default current_date,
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

export async function listInvoices(limit = 500) {
  await ensureDb();
  return sql`select i.id, i.invoice_no, i.invoice_date, i.total::float8 as total,
      cu.id as customer_id, cu.name as customer
    from invoices i join customers cu on cu.id = i.customer_id
    order by i.created_at desc, i.id desc limit ${limit}`;
}

export async function getInvoice(id) {
  await ensureDb();
  const [invoice] = await sql`select i.id, i.invoice_no, i.invoice_date, i.customer_id, i.total::float8 as total,
      cu.name as customer, cu.phone, cu.address
    from invoices i join customers cu on cu.id = i.customer_id where i.id = ${id}`;
  if (!invoice) return null;
  const lines = await sql`select ii.*, ii.unit_price::float8 as unit_price, ii.line_total::float8 as line_total, it.sku
    from invoice_items ii left join items it on it.id = ii.item_id where ii.invoice_id = ${id} order by ii.id`;
  return { ...invoice, lines };
}

export async function listItems() {
  await ensureDb();
  return sql`select id, sku, name, category, unit, sell_price::float8 as sell_price from items order by category, name`;
}

export async function updateItem({ id, sell_price }) {
  await ensureDb();
  await sql`update items set sell_price = ${sell_price} where id = ${id}`;
}

export async function addItem({ name, category, unit, sell_price }) {
  await ensureDb();
  await sql.begin(async (tx) => {
    const [{ next }] = await tx`select coalesce(max(id), 0) + 101 as next from items`;
    await tx`insert into items (sku, name, category, unit, sell_price)
      values (${"LBD-" + String(next).padStart(6, "0")}, ${name}, ${category}, ${unit}, ${sell_price})`;
  });
}

export async function listCustomers() {
  await ensureDb();
  return sql`select id, name, phone, address from customers order by name`;
}

export async function getCustomer(id) {
  await ensureDb();
  const [customer] = await sql`select id, name, phone, address from customers where id = ${id}`;
  if (!customer) return null;
  const invoices = (await listInvoices()).filter((i) => i.customer_id === customer.id);
  return { ...customer, invoices };
}
