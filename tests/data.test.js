import { afterAll, describe, expect, test } from "bun:test";
import postgres from "postgres";
import { buildIndex } from "../lib/catalog.js";
import { draftLine } from "../lib/match.js";

const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) {
  test.skip("TEST_DATABASE_URL is not set; skipping Postgres data tests", () => {});
} else {
  const parsed = new URL(testUrl);
  if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    throw new Error(`Refusing to run destructive data tests against non-local host: ${parsed.hostname}`);
  }

  process.env.DATABASE_URL = testUrl;
  const admin = postgres(testUrl, { ssl: !testUrl.includes("sslmode=disable"), max: 1 });
  // Test files run at the same time and share this database, so each waits here until the other has closed its connection.
  await admin`select pg_advisory_lock(1)`;

  // Reset to the exact pre-rewrite schema from commit 7ae2247 before importing lib/data.js.
  await admin`drop schema public cascade`;
  await admin`create schema public`;
  await admin`create table items (
    id serial primary key,
    sku text unique not null,
    name text not null,
    category text not null default 'Uncategorized',
    unit text not null default 'pc',
    stock_qty int not null default 0,
    cost_price numeric(10,2) not null default 0,
    sell_price numeric(10,2) not null default 0
  )`;
  await admin`create table customers (
    id serial primary key,
    name text not null,
    phone text,
    address text,
    created_at timestamptz not null default now()
  )`;
  await admin`create table invoices (
    id serial primary key,
    invoice_no text,
    customer_id int not null references customers(id),
    invoice_date date not null default current_date,
    total numeric(12,2) not null default 0,
    ocr_text text,
    dispatched_at timestamptz,
    created_at timestamptz not null default now()
  )`;
  await admin`create table invoice_items (
    id serial primary key,
    invoice_id int not null references invoices(id) on delete cascade,
    item_id int references items(id),
    raw_text text,
    name text not null,
    qty int not null,
    unit_price numeric(10,2) not null,
    line_total numeric(12,2) not null
  )`;
  await admin`create table ledger (
    id serial primary key,
    customer_id int not null references customers(id),
    invoice_id int references invoices(id),
    kind text not null check (kind in ('invoice', 'payment')),
    amount numeric(12,2) not null check (amount > 0),
    note text,
    created_at timestamptz not null default now()
  )`;
  await admin`create table calls (
    id serial primary key,
    invoice_id int not null references invoices(id),
    kind text not null check (kind in ('dispatch', 'payment')),
    script text not null,
    created_at timestamptz not null default now()
  )`;

  const [oldItem] = await admin`insert into items (sku, name, category, unit, stock_qty, cost_price, sell_price)
    values ('LBD-000101', 'OLD PEN BLUE', 'Pens', 'pc', 50, 6.00, 10.00) returning id`;
  const [oldCustomer] = await admin`insert into customers (name, phone, address)
    values ('Legacy Depot', '9811000001', 'Old Bazaar') returning id`;
  const [oldInvoice] = await admin`insert into invoices (invoice_no, customer_id, invoice_date, total, ocr_text, dispatched_at)
    values ('OLD-1', ${oldCustomer.id}, '2025-01-15', 50.00, 'raw ocr', now()) returning id`;
  await admin`insert into invoice_items (invoice_id, item_id, raw_text, name, qty, unit_price, line_total)
    values (${oldInvoice.id}, ${oldItem.id}, '5 neela pen', 'OLD PEN BLUE', 5, 10.00, 50.00)`;
  await admin`insert into ledger (customer_id, invoice_id, kind, amount, note)
    values (${oldCustomer.id}, ${oldInvoice.id}, 'invoice', 50.00, 'legacy')`;
  await admin`insert into calls (invoice_id, kind, script)
    values (${oldInvoice.id}, 'dispatch', 'hello')`;

  const data = await import("../lib/data.js");
  const { sql } = await import("../lib/db.js");

  afterAll(async () => {
    await admin.end();
    await sql.end();
  });

  describe("old database upgrade", () => {
    test("upgrades an old-shaped database without losing the existing bill", async () => {
      const bill = await data.getBill(oldInvoice.id);
      expect(bill).toMatchObject({
        id: oldInvoice.id,
        invoice_no: "OLD-1",
        total: 50,
        cancelled_at: null,
        customer_id: oldCustomer.id,
        customer: "Legacy Depot",
        phone: "9811000001",
        address: "Old Bazaar",
        lines: [
          {
            item_id: oldItem.id,
            sku: "LBD-000101",
            name: "OLD PEN BLUE",
            qty: 5,
            unit: null,
            unit_price: 10,
            line_total: 50,
            heard: "5 neela pen",
          },
        ],
      });
      expect(bill.invoice_date).toBe("2025-01-15");
      expect(bill.created_at).toBeTruthy();
    });
  });

  describe("bills", () => {
    test("saves a bill once under concurrent duplicate save_key and keeps old line names after rename", async () => {
      const save_key = "11111111-1111-4111-8111-111111111111";
      const payload = {
        save_key,
        customer_id: oldCustomer.id,
        invoice_no: "B-200",
        invoice_date: "2026-03-10",
        lines: [
          { item_id: oldItem.id, name: "OLD PEN BLUE", qty: 3, unit: "pc", unit_price: 333.33, heard: "teen pen" },
          { item_id: null, name: "Custom Tape", qty: 2, unit: "roll", unit_price: 15.5, heard: "do tape" },
        ],
      };

      const [first, second] = await Promise.all([data.createBill(payload), data.createBill(payload)]);
      expect(first.id).toBeGreaterThan(0);
      expect(second.id).toBe(first.id);

      const renamed = await data.updateItem({ id: oldItem.id, name: "NEW PEN BLUE", unit: "pc", sell_price: 12 });
      expect(renamed.item.name).toBe("NEW PEN BLUE");

      const bill = await data.getBill(first.id);
      expect(bill).toMatchObject({
        id: first.id,
        invoice_no: "B-200",
        invoice_date: "2026-03-10",
        round_off: 0.01,
        total: 1031,
        cancelled_at: null,
        customer_id: oldCustomer.id,
        customer: "Legacy Depot",
        lines: [
          { item_id: oldItem.id, sku: "LBD-000101", name: "OLD PEN BLUE", qty: 3, unit: "pc", unit_price: 333.33, line_total: 999.99, heard: "teen pen" },
          { item_id: null, sku: null, name: "Custom Tape", qty: 2, unit: "roll", unit_price: 15.5, line_total: 31, heard: "do tape" },
        ],
      });
    });

    test("saving again after a lost reply says so, and says when the content has changed since", async () => {
      const bill = {
        save_key: "88888888-8888-4888-8888-888888888888", customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-03-10",
        lines: [{ item_id: null, name: "Pen", qty: 1, unit: "pc", unit_price: 10, heard: "ek pen" }],
      };
      const [line] = bill.lines;
      const { id, already_saved } = await data.createBill(bill);
      expect(already_saved).toBe(false);
      expect(await data.createBill(bill)).toEqual({ id, already_saved: true, changed: false });

      // Two tabs can share one unfinished bill; the second must not vanish behind the first.
      const { customer } = await data.addCustomer({ name: "Second Tab Stores" });
      for (const other of [
        { ...bill, customer_id: customer.id }, { ...bill, invoice_no: "77" }, { ...bill, invoice_date: "2026-03-11" },
        { ...bill, lines: [{ ...line, qty: 500 }] }, { ...bill, lines: [{ ...line, unit_price: 11 }] }, { ...bill, lines: [line, line] },
      ]) expect(await data.createBill(other)).toEqual({ id, already_saved: true, changed: true });
      expect((await data.getBill(id)).total).toBe(10);
    });

    test("keeps extra charges and the round-off apart from the items, and a repeated save compares the charges", async () => {
      const bill = {
        save_key: "88888888-8888-4888-8888-888888888881", customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-03-10",
        lines: [{ item_id: null, name: "Copy", qty: 1, unit: "pc", unit_price: 6902.5, heard: null }],
        charges: [{ name: "Packing", amount: 80 }],
      };
      const { id } = await data.createBill(bill);
      expect(await data.getBill(id)).toMatchObject({ charges: [{ name: "Packing", amount: 80 }], round_off: -0.5, total: 6982, lines: [{ line_total: 6902.5 }] });
      // A real list in the database, not a piece of text that looks like one.
      expect((await admin`select jsonb_typeof(charges) as type from invoices where id = ${id}`)[0].type).toBe("array");

      expect(await data.createBill({ ...bill, charges: [{ amount: "80.00", name: " Packing " }] })).toEqual({ id, already_saved: true, changed: false });
      for (const charges of [[], [{ name: "Packing", amount: 81 }], [{ name: "Auto", amount: 80 }], [...bill.charges, { name: "Auto", amount: 30 }]]) {
        expect(await data.createBill({ ...bill, charges })).toEqual({ id, already_saved: true, changed: true });
      }
    });

    test("a repeated save says so when the stored total is not what the same lines come to now", async () => {
      const bill = {
        save_key: "88888888-8888-4888-8888-888888888882", customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-03-10",
        lines: [{ item_id: null, name: "Pen", qty: 1, unit: "pc", unit_price: 10.5, heard: null }],
      };
      const { id } = await data.createBill(bill);
      expect(await data.createBill(bill)).toEqual({ id, already_saved: true, changed: false });
      // As the version before round-off stored it.
      await admin`update invoices set round_off = 0, total = 10.50 where id = ${id}`;
      expect(await data.createBill(bill)).toEqual({ id, already_saved: true, changed: true });
      expect((await data.getBill(id)).total).toBe(10.5);
    });

    test("a bill saved before charges existed keeps its own total and shows neither", async () => {
      expect(await data.getBill(oldInvoice.id)).toMatchObject({ charges: [], round_off: 0, total: 50 });
    });

    test("a retry does not leave a gap in the bill numbers", async () => {
      const line = { item_id: null, name: "Pen", qty: 1, unit: "pc", unit_price: 10, heard: null };
      const bill = { save_key: "99999999-9999-4999-8999-999999999991", customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-03-10", lines: [line] };
      const first = await data.createBill(bill);
      await data.createBill(bill);
      await data.createBill(bill);
      const next = await data.createBill({ ...bill, save_key: "99999999-9999-4999-8999-999999999992" });
      expect(next.id - first.id).toBe(1);
    });

    test("rolls back completely when a customer or item does not exist", async () => {
      const before = await data.searchBills({});
      const badCustomerKey = "22222222-2222-4222-8222-222222222222";
      await expect(data.createBill({
        save_key: badCustomerKey,
        customer_id: 999999,
        invoice_no: "NOPE-CUST",
        invoice_date: "2026-03-11",
        lines: [{ item_id: null, name: "Pen", qty: 1, unit: "pc", unit_price: 10, heard: null }],
      })).rejects.toThrow();

      const badItemKey = "33333333-3333-4333-8333-333333333333";
      await expect(data.createBill({
        save_key: badItemKey,
        customer_id: oldCustomer.id,
        invoice_no: "NOPE-ITEM",
        invoice_date: "2026-03-11",
        lines: [
          { item_id: oldItem.id, name: "Valid line", qty: 1, unit: "pc", unit_price: 10, heard: null },
          { item_id: 999999, name: "Missing item", qty: 1, unit: "pc", unit_price: 10, heard: null },
        ],
      })).rejects.toThrow();

      const after = await data.searchBills({});
      expect(after.count).toBe(before.count);
      expect((await data.searchBills({ q: "NOPE-ITEM" })).count).toBe(0);
    });

    test("cancels a bill once and still returns it in search", async () => {
      const { id } = await data.createBill({
        save_key: "44444444-4444-4444-8444-444444444444",
        customer_id: oldCustomer.id,
        invoice_no: "CANCEL-ME",
        invoice_date: "2026-03-12",
        lines: [{ item_id: null, name: "Marker", qty: 1, unit: "pc", unit_price: 25, heard: null }],
      });
      expect(await data.cancelBill(id)).toBe(true);
      expect(await data.cancelBill(id)).toBe(false);
      expect(await data.cancelBill(999999)).toBe(false);
      const bill = await data.getBill(id);
      expect(bill.cancelled_at).toBeTruthy();
      const found = await data.searchBills({ q: "CANCEL-ME" });
      expect(found.count).toBe(1);
      expect(found.bills[0].cancelled_at).toBeTruthy();
    });

    test("a bill without a date gets today's date in India", async () => {
      const todayIST = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const { id } = await data.createBill({
        save_key: "66666666-6666-4666-8666-666666666666",
        customer_id: oldCustomer.id,
        invoice_no: "IST-TODAY",
        invoice_date: null,
        lines: [{ item_id: null, name: "Pencil", qty: 1, unit: "pc", unit_price: 5, heard: null }],
      });
      const bill = await data.getBill(id);
      expect(bill.invoice_date).toBe(todayIST);
    });
  });

  describe("searchBills", () => {
    test("finds a bill by the label the app shows, with or without its own number", async () => {
      const line = { item_id: null, name: "Chalk", qty: 1, unit: "pc", unit_price: 3, heard: null };
      const plain = await data.createBill({ save_key: "77777777-7777-4777-8777-777777777771", customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-05-01", lines: [line] });
      const numbered = await data.createBill({ save_key: "77777777-7777-4777-8777-777777777772", customer_id: oldCustomer.id, invoice_no: "QX-9", invoice_date: "2026-05-01", lines: [line] });
      expect((await data.searchBills({ q: `Bill ${plain.id}`, from: "2026-05-01", to: "2026-05-01" })).bills.map((b) => b.id)).toContain(plain.id);
      expect((await data.searchBills({ q: "bill QX-9" })).bills.map((b) => b.id)).toEqual([numbered.id]);
    });

    test("matches bill number or id, customer, phone, line name, heard text, exact total, multi-word, and literal wildcards", async () => {
      const [gupta] = await admin`insert into customers (name, phone, address)
        values ('Gupta Book House', '9876543210', 'Main Road') returning id`;
      const [sharma] = await admin`insert into customers (name, phone, address)
        values ('Sharma Stationers', '9111222333', 'Civil Lines') returning id`;

      const { id: b1 } = await data.createBill({
        save_key: "55555555-5555-4555-8555-555555555551",
        customer_id: gupta.id,
        invoice_no: null,
        invoice_date: "2026-04-01",
        lines: [
          { item_id: null, name: "Apsara Eraser 50% off", qty: 1, unit: "pc", unit_price: 1250.5, heard: "rabar_one\\two" },
        ],
      });
      const { id: b2 } = await data.createBill({
        save_key: "55555555-5555-4555-8555-555555555552",
        customer_id: sharma.id,
        invoice_no: "SH-500",
        invoice_date: "2026-04-05",
        lines: [
          { item_id: null, name: "Gel Pen 500", qty: 1, unit: "pc", unit_price: 1250, heard: "rabarXoneYtwo" },
        ],
      });

      // Bills from before 2.1.0 can have paise in the total.
      await admin`update invoices set total = 1250.50 where id = ${b1}`;

      expect((await data.searchBills({ q: String(b1) })).bills.map((b) => b.id)).toContain(b1);
      expect((await data.searchBills({ q: "SH-500" })).bills.map((b) => b.id)).toEqual([b2]);
      expect((await data.searchBills({ q: "9876543210" })).bills.map((b) => b.id)).toEqual([b1]);
      expect((await data.searchBills({ q: "gupta eraser" })).bills.map((b) => b.id)).toEqual([b1]);
      expect((await data.searchBills({ q: "50%" })).bills.map((b) => b.id)).toEqual([b1]);
      expect((await data.searchBills({ q: "rabar_one" })).bills.map((b) => b.id)).toEqual([b1]);
      expect((await data.searchBills({ q: "one\\two" })).bills.map((b) => b.id)).toEqual([b1]);
      expect((await data.searchBills({ q: "1250" })).bills.map((b) => b.id)).toEqual([b2]);
      expect((await data.searchBills({ q: "1,250" })).bills.map((b) => b.id)).toEqual([b2]);
      expect((await data.searchBills({ q: "₹1250.50" })).bills.map((b) => b.id)).toEqual([b1]);
      expect((await data.searchBills({ q: "₹ 1,250.50" })).bills.map((b) => b.id)).toEqual([b1]);
      expect((await data.searchBills({ from: "2026-04-01", to: "2026-04-01" })).bills.map((b) => b.id)).toEqual([b1]);
      expect((await data.searchBills({ from: "2026-02-30", to: "bad", customer_id: "oops", page: 999 })).page).toBe(1);
      expect((await data.searchBills({ q: "no-such-match-xyz" }))).toEqual({ bills: [], counts: { bills: 0, cancelled: 0 }, count: 0, page: 1, pages: 1 });
    });

    test("the bill with exactly that number comes first, however many others contain it", async () => {
      const { customer } = await data.addCustomer({ name: "Exact Number Stores" });
      const line = { item_id: null, name: "Tape 77 mm", qty: 1, unit: "pc", unit_price: 5, heard: null };
      const save = (n, invoice_no, invoice_date) => data.createBill({
        save_key: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa0${n}`, customer_id: customer.id, invoice_no, invoice_date, lines: [line],
      });
      const { id: wanted } = await save(1, "77", "2024-01-01");
      await save(2, "1770", "2026-07-01");
      await save(3, "A-77", "2026-07-02");
      const { id: unnumbered } = await save(4, null, "2024-01-02");
      await save(5, `9${unnumbered}`, "2026-07-03");
      for (const q of ["77", "bill 77", "Bill 77"]) expect([q, (await data.searchBills({ q, customer_id: customer.id })).bills[0].id]).toEqual([q, wanted]);
      expect((await data.searchBills({ q: `Bill ${unnumbered}`, customer_id: customer.id })).bills[0].id).toBe(unnumbered);
      // Without a number asked for, newest first as before.
      expect((await data.searchBills({ q: "tape", customer_id: customer.id })).bills.map((b) => b.invoice_date)).toEqual(["2026-07-03", "2026-07-02", "2026-07-01", "2024-01-02", "2024-01-01"]);
    });

    test("finds a phone number however it was typed, and the word bill alone is not a match", async () => {
      const { customer } = await data.addCustomer({ name: "Phone Format Traders", phone: "+91 98110 23456" });
      const { id } = await data.createBill({
        save_key: "77777777-7777-4777-8777-777777777773", customer_id: customer.id, invoice_no: "ZX-1", invoice_date: "2026-06-01",
        lines: [{ item_id: null, name: "Slate", qty: 1, unit: "pc", unit_price: 3, heard: null }],
      });
      for (const q of ["9811023456", "98110 23456", "98110-23456", "+919811023456"]) {
        expect([q, (await data.searchBills({ q })).bills.map((b) => b.id)]).toEqual([q, [id]]);
      }
      expect((await data.searchBills({ q: "ll", customer_id: customer.id })).count).toBe(0);
      expect((await data.searchBills({ q: "bill", customer_id: customer.id })).count).toBe(0);
      expect((await data.searchBills({ q: "bill ZX-1", customer_id: customer.id })).count).toBe(1);
    });

    test("reaches every bill for a customer past 50 and past 500 bills", async () => {
      const [big] = await admin`insert into customers (name, phone, address)
        values ('Big Volume School', '9000000520', 'Ring Road') returning id`;
      await admin`insert into invoices (invoice_no, customer_id, invoice_date, total)
        select 'BV-' || lpad(g::text, 4, '0'), ${big.id}, date '2024-01-01' + (g - 1), g::numeric(12,2)
        from generate_series(1, 520) as g`;

      const p1 = await data.searchBills({ customer_id: big.id, page: 1 });
      expect(p1.count).toBe(520);
      expect(p1.page).toBe(1);
      expect(p1.pages).toBe(11);
      expect(p1.bills).toHaveLength(50);
      expect(p1.bills[0].invoice_no).toBe("BV-0520");
      expect(p1.bills[49].invoice_no).toBe("BV-0471");

      const p11 = await data.searchBills({ customer_id: big.id, page: 11 });
      expect(p11.bills).toHaveLength(20);
      expect(p11.bills[0].invoice_no).toBe("BV-0020");
      expect(p11.bills[19].invoice_no).toBe("BV-0001");

      const clampedHigh = await data.searchBills({ customer_id: big.id, page: 999 });
      expect(clampedHigh.page).toBe(11);
      expect(clampedHigh.bills[19].invoice_no).toBe("BV-0001");
      expect((await data.searchBills({ customer_id: big.id, page: 0 })).page).toBe(1);
    });
  });

  describe("customers", () => {
    test("getCustomer omits bills and addCustomer blocks duplicates ignoring case and spaces", async () => {
      const first = await data.addCustomer({ name: "  Mehta   Books  ", phone: "9898989898", address: "MG Road" });
      expect(first.customer).toMatchObject({ name: "Mehta Books", phone: "9898989898", address: "MG Road" });

      const dup = await data.addCustomer({ name: "mehta books", phone: "111", address: "Elsewhere" });
      expect(dup.error).toMatch(/existing|area/i);

      const distinct = await data.addCustomer({ name: "Mehta  Books", phone: "222", address: "Other" });
      expect(distinct.error).toBeTruthy();

      // Names differing in 's' vs 'ss' must NOT be treated as duplicates.
      const press = await data.addCustomer({ name: "Brass Press", phone: null, address: null });
      const bras = await data.addCustomer({ name: "Bras Pres", phone: null, address: null });
      expect(press.customer.id).not.toBe(bras.customer.id);

      const fetched = await data.getCustomer(first.customer.id);
      expect(fetched).toEqual({
        id: first.customer.id,
        name: "Mehta Books",
        phone: "9898989898",
        address: "MG Road",
      });
      expect("invoices" in fetched).toBe(false);
      expect(await data.getCustomer(999999)).toBeNull();

      const names = (await data.listCustomers()).map((c) => c.name);
      expect(names).toContain("Mehta Books");
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

      const [r1, r2] = await Promise.all([
        data.addCustomer({ name: "Race Stationers", phone: null, address: null }),
        data.addCustomer({ name: "race  stationers", phone: null, address: null }),
      ]);
      expect([Boolean(r1.customer), Boolean(r2.customer)].sort()).toEqual([false, true]);
      expect([Boolean(r1.error), Boolean(r2.error)].sort()).toEqual([false, true]);
    });
  });

  describe("items and aliases", () => {
    test("addItem returns item with unique LBD SKU, rejects duplicate name+unit, and updateItem rejects duplicate or 1.005", async () => {
      const a = await data.addItem({ name: "Doms Pencil", category: "Pens", unit: "box", sell_price: 55 });
      expect(a.item).toMatchObject({ name: "Doms Pencil", category: "Pens", unit: "box", sell_price: 55 });
      expect(a.item.sku).toMatch(/^LBD-\d{6}$/);

      const dup = await data.addItem({ name: "doms  pencil", category: "Other", unit: "BOX", sell_price: 60 });
      expect(dup.error).toBeTruthy();

      const otherUnit = await data.addItem({ name: "Doms Pencil", category: "Pens", unit: "pc", sell_price: 6 });
      expect(otherUnit.item.sku).not.toBe(a.item.sku);
      expect(otherUnit.item.sku).toMatch(/^LBD-\d{6}$/);

      const [p1, p2] = await Promise.all([
        data.addItem({ name: "Scale 15cm", category: "Tools", unit: "pc", sell_price: 5 }),
        data.addItem({ name: "Scale 30cm", category: "Tools", unit: "pc", sell_price: 10 }),
      ]);
      expect(p1.item.sku).toMatch(/^LBD-\d{6}$/);
      expect(p2.item.sku).toMatch(/^LBD-\d{6}$/);
      expect(p1.item.sku).not.toBe(p2.item.sku);

      const badUpdate = await data.updateItem({ id: otherUnit.item.id, name: "Doms Pencil", unit: "box", sell_price: 7 });
      expect(badUpdate.error).toBeTruthy();
      const badPrice = await data.updateItem({ id: otherUnit.item.id, name: "Doms Pencil", unit: "pc", sell_price: 1.005 });
      expect(badPrice.error).toBeTruthy();
    });

    test("the rate of an item can change even when an old duplicate of it exists", async () => {
      const [twin] = await admin`insert into items (sku, name, unit, sell_price) values ('OLD-A', 'TWIN PEN', 'pc', 5), ('OLD-B', 'TWIN PEN', 'pc', 5) returning id`;
      expect((await data.updateItem({ id: twin.id, name: "TWIN PEN", unit: "pc", sell_price: 6 })).item.sell_price).toBe(6);
    });

    test("an item picked once is filled in without a question on the next bill, and a different pick asks again", async () => {
      const recit = (await data.addItem({ name: "Doms Recit 5 Eraser", category: "Erasers", unit: "pc", sell_price: 6 })).item;
      const cubo = (await data.addItem({ name: "Doms Cubo Eraser", category: "Erasers", unit: "pc", sell_price: 4 })).item;
      const next = async (phrase) => draftLine(buildIndex(await data.listItems(), await data.listAliases()), phrase);
      const save = (n, lines) => data.createBill({
        save_key: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb0${n}`, customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-03-10", lines,
      });
      const line = (item, heard, picked) => ({ item_id: item.id, name: item.name, qty: 100, unit: "pc", unit_price: 6, heard, picked });
      expect(await data.listAliases()).toEqual([]);
      expect((await next("sau rubber Doms paanch wala")).status).toBe("ask");

      // Only a person's pick counts, not what the app matched by itself or a one-off item.
      await save(1, [line(recit, "sau rubber Doms paanch wala"), { ...line(recit, "sau rubber Doms paanch wala", true), item_id: null }]);
      expect(await data.listAliases()).toEqual([]);

      const bill = await save(2, [line(recit, "sau rubber Doms paanch wala", true), line(recit, "do sau rubber doms paanch wala", true)]);
      expect(await data.listAliases()).toEqual([{ alias: "ruber doms 5/-", item_id: recit.id }]);
      expect((await admin`select invoice_id from item_aliases`)[0].invoice_id).toBe(bill.id);
      for (const phrase of ["sau rubber Doms paanch wala", "सौ रबर डोम्स पांच वाला"]) {
        expect(await next(phrase)).toMatchObject({ status: "sure", item_id: recit.id });
      }

      await save(3, [line(recit, "sau rubber Doms paanch wala", true), line(cubo, "सौ रबर डोम्स पांच वाला", true)]);
      const { status, choices } = await next("sau rubber Doms paanch wala");
      expect(status).toBe("ask");
      // The latest pick is offered first.
      expect(choices.map((c) => c.id)).toEqual([cubo.id, recit.id]);
    });

    test("a pick is remembered when the app only asked because two items have different rates", async () => {
      const zed = (await data.addItem({ name: "Zebrano Marker", category: "Markers", unit: "pc", sell_price: 20 })).item;
      const jumbo = (await data.addItem({ name: "Zebrano Marker Jumbo", category: "Markers", unit: "pc", sell_price: 45 })).item;
      const heard = "10 zebrano marker";
      const next = async () => draftLine(buildIndex(await data.listItems(), await data.listAliases()), heard);
      expect(await next()).toMatchObject({ status: "ask", choices: [{ id: zed.id }, { id: jumbo.id }] });
      await data.createBill({
        save_key: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb91", customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-03-10",
        lines: [{ item_id: jumbo.id, name: jumbo.name, qty: 10, unit: "pc", unit_price: 45, heard, picked: true }],
      });
      expect(await next()).toMatchObject({ status: "sure", item_id: jumbo.id });
    });

    test("a pick is not remembered for words that carry another item's number", async () => {
      const picture = (await data.addItem({ name: "NATRAJ PICTURE PENCIL", category: "Pencils", unit: "pc", sell_price: 1.77 })).item;
      const coded = (await data.addItem({ name: "Natraj Pencil 621", category: "Pencils", unit: "pc", sell_price: 2.76 })).item;
      const before = await data.listAliases();
      const line = (item, heard) => ({ item_id: item.id, name: item.name, qty: 10, unit: "pc", unit_price: 2, heard, picked: true });
      const save = (n, lines) => data.createBill({
        save_key: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb1${n}`, customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-03-10", lines,
      });
      await save(1, [line(picture, "10 natraj 621 pencil"), line(picture, "सौ नटराज 621 पेंसिल")]);
      expect(await data.listAliases()).toEqual(before);
      await save(2, [line(coded, "10 natraj 621 pencil"), line(picture, "10 natraj 777 pencil")]);
      // 777 is in no name, so it says nothing about this one either.
      expect((await data.listAliases()).slice(before.length).map(({ item_id }) => item_id)).toEqual([coded.id]);
    });

    test("words too general to mean one item are not remembered", async () => {
      const before = await data.listAliases();
      const line = (heard) => ({ item_id: oldItem.id, name: "PEN", qty: 1, unit: "pc", unit_price: 6, heard, picked: true });
      await data.createBill({
        save_key: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb09", customer_id: oldCustomer.id, invoice_no: null, invoice_date: "2026-03-10",
        lines: ["10 Doms pencil", "das Fevicol", "5 A4 rim", "100 5 wala", null].map(line),
      });
      expect(await data.listAliases()).toEqual(before);
    });
  });
}
