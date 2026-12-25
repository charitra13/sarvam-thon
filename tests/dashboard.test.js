import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import postgres from "postgres";

const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) {
  test.skip("TEST_DATABASE_URL is not set; skipping Postgres dashboard tests", () => {});
} else {
  const parsed = new URL(testUrl);
  if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    throw new Error(`Refusing to run destructive data tests against non-local host: ${parsed.hostname}`);
  }

  process.env.DATABASE_URL = testUrl;
  const admin = postgres(testUrl, { ssl: !testUrl.includes("sslmode=disable"), max: 1 });
  // Test files run at the same time and share this database, so each waits here until the other has closed its connection.
  await admin`select pg_advisory_lock(1)`;
  await admin`drop schema public cascade`;
  await admin`create schema public`;

  // Bun runs every test file in one process, and these modules remember the connection and that the
  // tables exist. Each file resets the database, so it needs them fresh.
  function forgetDatabase() {
    delete globalThis.__mnemonSql;
    for (const path of ["../lib/db.js", "../lib/data.js"]) delete require.cache[require.resolve(path)];
  }
  forgetDatabase();

  const data = await import("../lib/data.js");
  const { sql } = await import("../lib/db.js");
  await data.ensureDb();

  beforeEach(async () => {
    await admin`truncate invoice_items, invoices, items, customers restart identity cascade`;
  });

  afterAll(async () => {
    await admin.end();
    await sql.end();
    forgetDatabase();
  });

  async function addCustomer(name) {
    return (await data.addCustomer({ name })).customer.id;
  }

  // One line unless lines are given; `amount` is then the bill total.
  async function addBill(customer_id, invoice_date, amount, lines = [{ item_id: null, name: "Pen", unit_price: amount }], charges = []) {
    const { id } = await data.createBill({
      save_key: crypto.randomUUID(), customer_id, invoice_date, invoice_no: null, charges,
      lines: lines.map((line) => ({ qty: 1, unit: "pc", heard: null, ...line })),
    });
    return id;
  }

  describe("getDashboard", () => {
    test("a shop with no bills gets zeros and empty lists, not gaps", async () => {
      const board = await data.getDashboard({ now: new Date("2026-06-15T06:00:00Z") });
      expect(board).toMatchObject({
        today: { date: "2026-06-15", total: 0, bills: 0 },
        month: { total: 0, bills: 0, average: 0 },
        recent: [],
        customers: [],
        items: [],
      });
    });

    test("adds up today and this month exactly, and cancelled bills never count", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2026-06-15", 100.1);
      await addBill(shop, "2026-06-15", 200.2);
      await addBill(shop, "2026-06-02", 50.05);
      await data.cancelBill(await addBill(shop, "2026-06-15", 7000));
      await data.cancelBill(await addBill(shop, "2026-06-03", 9000));

      const { today, month } = await data.getDashboard({ now: new Date("2026-06-15T06:00:00Z") });
      expect(today).toEqual({ date: "2026-06-15", total: 300, bills: 2 });
      expect(month).toMatchObject({ total: 350, bills: 3, average: 116.67 });
    });

    test("the day changes at midnight in India, not in UTC", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2026-06-30", 10);
      await addBill(shop, "2026-07-01", 25);

      const before = await data.getDashboard({ now: new Date("2026-06-30T18:29:59Z") });
      expect(before.today).toEqual({ date: "2026-06-30", total: 10, bills: 1 });
      expect(before.month).toMatchObject({ total: 10, bills: 1 });

      const after = await data.getDashboard({ now: new Date("2026-06-30T18:30:00Z") });
      expect(after.today).toEqual({ date: "2026-07-01", total: 25, bills: 1 });
      expect(after.month).toMatchObject({ total: 25, bills: 1 });
    });

    test("compares this month with the same days of last month", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2026-06-15", 150);
      await addBill(shop, "2026-05-01", 40);
      await addBill(shop, "2026-05-15", 80);
      await addBill(shop, "2026-05-16", 5000);
      await addBill(shop, "2026-04-30", 5000);
      await data.cancelBill(await addBill(shop, "2026-05-10", 5000));

      const { month } = await data.getDashboard({ now: new Date("2026-06-15T06:00:00Z") });
      expect(month).toEqual({
        from: "2026-06-01", to: "2026-06-15", total: 150, bills: 1, average: 150,
        last: { from: "2026-05-01", to: "2026-05-15", total: 120, bills: 2, average: 60 },
      });
    });

    test("on the 31st the comparison stops at the end of a shorter last month", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2026-05-31", 50);
      await addBill(shop, "2026-05-01", 50);
      await addBill(shop, "2026-04-30", 200);

      const { month } = await data.getDashboard({ now: new Date("2026-05-31T06:00:00Z") });
      expect(month).toMatchObject({ total: 100, bills: 2, last: { from: "2026-04-01", to: "2026-04-30", total: 200, bills: 1 } });

      const march = await data.getDashboard({ now: new Date("2026-03-31T06:00:00Z") });
      expect(march.month.last).toEqual({ from: "2026-02-01", to: "2026-02-28", total: 0, bills: 0, average: 0 });
    });

    test("January compares with December of the year before", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2027-01-05", 300);
      await addBill(shop, "2026-12-04", 90);
      await addBill(shop, "2026-12-06", 5000);

      const { month } = await data.getDashboard({ now: new Date("2027-01-05T06:00:00Z") });
      expect(month).toMatchObject({ from: "2027-01-01", total: 300, last: { from: "2026-12-01", to: "2026-12-05", total: 90, bills: 1 } });
    });

    test("the last 30 days are listed in order beside the 30 days before them, with zero for days without bills", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2026-03-10", 12.5);
      await addBill(shop, "2026-03-10", 7.5);
      await addBill(shop, "2026-02-09", 40);
      await addBill(shop, "2026-02-08", 15);
      await addBill(shop, "2026-01-10", 5);
      await addBill(shop, "2026-01-09", 5000);
      await addBill(shop, "2026-03-11", 5000);
      await data.cancelBill(await addBill(shop, "2026-03-01", 5000));

      const { period } = await data.getDashboard({ now: new Date("2026-03-10T06:00:00Z") });
      expect(period).toMatchObject({
        key: "30d", from: "2026-02-09", to: "2026-03-10", total: 59, bills: 3,
        last: { from: "2026-01-10", to: "2026-02-08", total: 20, bills: 2 },
      });
      expect(period.points).toHaveLength(30);
      expect(period.points[0]).toEqual({
        from: "2026-02-09", to: "2026-02-09", total: 40, bills: 1,
        last: { from: "2026-01-10", to: "2026-01-10", total: 5, bills: 1 },
      });
      expect(period.points[19]).toMatchObject({ from: "2026-02-28", total: 0, bills: 0 });
      expect(period.points[20]).toMatchObject({ from: "2026-03-01", total: 0, bills: 0 });
      expect(period.points[29]).toEqual({
        from: "2026-03-10", to: "2026-03-10", total: 19, bills: 2,
        last: { from: "2026-02-08", to: "2026-02-08", total: 15, bills: 1 },
      });
    });

    test("the last 7 days are compared with the 7 days before them", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2026-01-03", 70);
      await addBill(shop, "2025-12-28", 30);
      await addBill(shop, "2025-12-27", 8);
      await addBill(shop, "2025-12-21", 12);
      await addBill(shop, "2025-12-20", 5000);

      const { period } = await data.getDashboard({ period: "7d", now: new Date("2026-01-03T06:00:00Z") });
      expect(period).toMatchObject({
        key: "7d", from: "2025-12-28", to: "2026-01-03", total: 100, bills: 2,
        last: { from: "2025-12-21", to: "2025-12-27", total: 20, bills: 2 },
      });
      expect(period.points).toHaveLength(7);
      expect(period.points[6]).toEqual({
        from: "2026-01-03", to: "2026-01-03", total: 70, bills: 1,
        last: { from: "2025-12-27", to: "2025-12-27", total: 8, bills: 1 },
      });
    });

    test("the last 12 months are compared with the same months a year before, up to the same day", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2026-12-23", 10.1);
      await addBill(shop, "2026-12-01", 20.2);
      await addBill(shop, "2026-02-28", 40);
      await addBill(shop, "2026-01-01", 5);
      await addBill(shop, "2025-12-31", 5000);
      await addBill(shop, "2025-12-24", 5000);
      await addBill(shop, "2025-12-23", 7);
      await addBill(shop, "2025-01-31", 3);
      await addBill(shop, "2024-12-31", 5000);

      const { period } = await data.getDashboard({ period: "12m", now: new Date("2026-12-23T06:00:00Z") });
      expect(period).toMatchObject({
        key: "12m", from: "2026-01-01", to: "2026-12-23", total: 75, bills: 4,
        last: { from: "2025-01-01", to: "2025-12-23", total: 10, bills: 2 },
      });
      expect(period.points).toHaveLength(12);
      expect(period.points[0]).toEqual({
        from: "2026-01-01", to: "2026-01-31", total: 5, bills: 1,
        last: { from: "2025-01-01", to: "2025-01-31", total: 3, bills: 1 },
      });
      expect(period.points[1]).toMatchObject({ from: "2026-02-01", to: "2026-02-28", total: 40 });
      expect(period.points[11]).toEqual({
        from: "2026-12-01", to: "2026-12-23", total: 30, bills: 2,
        last: { from: "2025-12-01", to: "2025-12-23", total: 7, bills: 1 },
      });
    });

    test("29 February is compared with 28 February, and an unknown period means 30 days", async () => {
      const leap = await data.getDashboard({ period: "12m", now: new Date("2028-02-29T06:00:00Z") });
      expect(leap.period).toMatchObject({ from: "2027-03-01", to: "2028-02-29", last: { from: "2026-03-01", to: "2027-02-28" } });
      expect(leap.period.points[11]).toMatchObject({ from: "2028-02-01", to: "2028-02-29", last: { from: "2027-02-01", to: "2027-02-28" } });

      for (const period of ["90d", "constructor", "", null, ["7d", "30d"]]) {
        expect((await data.getDashboard({ period })).period.key).toBe("30d");
      }
    });

    test("recent bills are the newest eight by bill date, and cancelled ones say so", async () => {
      const gupta = await addCustomer("Gupta Book House");
      const mehta = await addCustomer("Mehta Books");
      const ids = [];
      for (const day of ["01", "02", "03", "04", "05", "14", "15", "15"]) ids.push(await addBill(gupta, `2026-06-${day}`, 1));
      const back = await addBill(mehta, "2026-06-10", 3.5);
      await data.cancelBill(ids[6]);

      const { recent } = await data.getDashboard({ now: new Date("2026-06-15T06:00:00Z") });
      expect(recent.map((bill) => bill.id)).toEqual([ids[7], ids[6], ids[5], back, ids[4], ids[3], ids[2], ids[1]]);
      expect(recent.map((bill) => bill.cancelled)).toEqual([false, true, false, false, false, false, false, false]);
      expect(recent[3]).toEqual({ id: back, invoice_no: null, invoice_date: "2026-06-10", total: 3, cancelled: false, customer_id: mehta, customer: "Mehta Books" });
    });

    test("top customers of the period go by amount, ties by name, five at most", async () => {
      const ids = {};
      for (const name of ["Zed", "Amar", "Bharat", "Chawla", "Dev", "Esha"]) ids[name] = await addCustomer(name);
      await addBill(ids.Zed, "2026-06-09", 60);
      await addBill(ids.Zed, "2026-06-15", 40.5);
      await addBill(ids.Esha, "2026-06-10", 70);
      await addBill(ids.Bharat, "2026-06-11", 50);
      await addBill(ids.Amar, "2026-06-12", 50);
      await addBill(ids.Dev, "2026-06-13", 20);
      await addBill(ids.Chawla, "2026-06-13", 10);
      await addBill(ids.Chawla, "2026-06-08", 5000);
      await addBill(ids.Chawla, "2026-06-16", 5000);
      await data.cancelBill(await addBill(ids.Chawla, "2026-06-14", 5000));
      await data.cancelBill(await addBill(ids.Zed, "2026-06-14", 5000));

      const { customers } = await data.getDashboard({ period: "7d", now: new Date("2026-06-15T06:00:00Z") });
      expect(customers).toEqual([
        { id: ids.Zed, name: "Zed", bills: 2, cancelled: 1, total: 100 },
        { id: ids.Esha, name: "Esha", bills: 1, cancelled: 0, total: 70 },
        { id: ids.Amar, name: "Amar", bills: 1, cancelled: 0, total: 50 },
        { id: ids.Bharat, name: "Bharat", bills: 1, cancelled: 0, total: 50 },
        { id: ids.Dev, name: "Dev", bills: 1, cancelled: 0, total: 20 },
      ]);
    });

    test("top items of the period include one-off items, keep same-named items apart and break ties by name", async () => {
      const shop = await addCustomer("Gupta Book House");
      const jar = (await data.addItem({ name: "Triangle Eraser", unit: "jar", sell_price: 150 })).item.id;
      const pcs = (await data.addItem({ name: "Triangle Eraser", unit: "pcs", sell_price: 3 })).item.id;
      const pencil = (await data.addItem({ name: "Pencil", unit: "box", sell_price: 50 })).item.id;
      const line = (item_id, name, unit_price, qty = 1) => ({ item_id, name, unit_price, qty });

      await addBill(shop, "2026-06-09", 0, [line(jar, "Triangle Eraser", 150, 2), line(jar, "Triangle Eraser", 100.5), line(pcs, "Triangle Eraser", 3, 10)]);
      await addBill(shop, "2026-06-15", 0, [line(null, "Gift Wrap", 45), line(null, "Pencil", 90), line(pencil, "Pencil", 50)]);
      await addBill(shop, "2026-06-14", 0, [line(null, " gift  WRAP ", 45), line(null, "Chart Paper", 5)]);
      await addBill(shop, "2026-06-08", 0, [line(null, "Chart Paper", 5000)]);
      await data.cancelBill(await addBill(shop, "2026-06-15", 0, [line(null, "Chart Paper", 5000), line(null, "gift wrap", 9), line(null, "Gift Wrap", 9)]));

      const { items } = await data.getDashboard({ period: "7d", now: new Date("2026-06-15T06:00:00Z") });
      expect(items).toEqual([
        { item_id: jar, name: "Triangle Eraser", unit: "jar", bills: 1, cancelled: 0, total: 400.5 },
        { item_id: null, name: "Gift Wrap", unit: null, bills: 2, cancelled: 1, total: 90 },
        { item_id: null, name: "Pencil", unit: null, bills: 1, cancelled: 0, total: 90 },
        { item_id: pencil, name: "Pencil", unit: "box", bills: 1, cancelled: 0, total: 50 },
        { item_id: pcs, name: "Triangle Eraser", unit: "pcs", bills: 1, cancelled: 0, total: 30 },
      ]);
    });

    test("categories are the five largest, the rest as Other, then one-off items, and add up to the period total", async () => {
      const shop = await addCustomer("Gupta Book House");
      const ids = {};
      for (const category of ["Pens", "Paper", "Glue", "Files", "Art", "Books", "Chalk"]) {
        ids[category] = (await data.addItem({ name: `${category} item`, category, unit: "pc", sell_price: 1 })).item.id;
      }
      const line = (category, unit_price) => ({ item_id: ids[category] ?? null, name: `${category} item`, unit_price });
      await addBill(shop, "2026-06-15", 0, [line("Pens", 300.1), line("Paper", 200.2), line("Glue", 100.33), line("one-off", 900.07)]);
      await addBill(shop, "2026-06-10", 0, [line("Files", 50), line("Art", 40), line("Books", 30.05), line("Chalk", 0.02), line("Glue", 0.34)]);
      await addBill(shop, "2026-06-01", 0, [line("Books", 5000)]);
      await data.cancelBill(await addBill(shop, "2026-06-15", 0, [line("Chalk", 5000)]));

      const { period, categories } = await data.getDashboard({ period: "7d", now: new Date("2026-06-15T06:00:00Z") });
      expect(period.total).toBe(1621);
      expect(categories).toEqual([
        { kind: "category", name: "Pens", total: 300.1 },
        { kind: "category", name: "Paper", total: 200.2 },
        { kind: "category", name: "Glue", total: 100.67 },
        { kind: "category", name: "Files", total: 50 },
        { kind: "category", name: "Art", total: 40 },
        { kind: "other", name: "Other", total: 30.07 },
        { kind: "one-off", name: "One-off items", total: 900.07 },
        { kind: "round-off", name: "Round off", total: -0.11 },
      ]);
    });

    test("empty parts are left out, a lone sixth category keeps its name, and a hand-rounded old bill still adds up", async () => {
      const shop = await addCustomer("Gupta Book House");
      const now = new Date("2026-06-15T06:00:00Z");
      expect((await data.getDashboard({ now })).categories).toEqual([]);

      const lines = [];
      for (const [category, unit_price] of [["A", 60.2], ["B", 50.2], ["C", 40.2], ["D", 30.2], ["E", 20.2], ["F", 10.2]]) {
        const { item } = await data.addItem({ name: `${category} item`, category, unit: "pc", sell_price: 1 });
        lines.push({ item_id: item.id, name: item.name, unit_price });
      }
      const id = await addBill(shop, "2026-06-15", 0, lines);
      // Bills from before 2.0.0 kept the total written on paper, which could be rounded.
      await admin`update invoices set total = 211, round_off = 0 where id = ${id}`;

      const { period, categories } = await data.getDashboard({ now });
      expect(period.total).toBe(211);
      expect(categories.map(({ kind, name, total }) => [kind, name, total])).toEqual([
        ["category", "A", 60.2], ["category", "B", 50.2], ["category", "C", 40.2],
        ["category", "D", 30.2], ["category", "E", 20.2], ["other", "F", 10.2],
        ["rounding", "Rounding on old bills", -0.2],
      ]);
    });

    test("extra charges and round-off are their own parts, not rounding on old bills", async () => {
      const shop = await addCustomer("Gupta Book House");
      const copy = (await data.addItem({ name: "Copy", category: "Copies", unit: "pc", sell_price: 1 })).item.id;
      const items = [{ item_id: copy, name: "Copy", unit_price: 6902.5 }];
      await addBill(shop, "2026-06-15", 0, items, [{ name: "Packing", amount: 80 }]);
      await addBill(shop, "2026-06-15", 0, items, [{ name: "Packing", amount: 10.25 }, { name: "Auto", amount: 30 }]);
      await addBill(shop, "2026-05-01", 0, items, [{ name: "Packing", amount: 5000 }]);
      await data.cancelBill(await addBill(shop, "2026-06-15", 0, items, [{ name: "Packing", amount: 5000 }]));

      // 6,902.50 + 80 is 6,982 and 6,902.50 + 40.25 is 6,943.
      const { period, categories } = await data.getDashboard({ now: new Date("2026-06-15T06:00:00Z") });
      expect(period.total).toBe(13925);
      expect(categories).toEqual([
        { kind: "category", name: "Copies", total: 13805 },
        { kind: "charges", name: "Extra charges", total: 120.25 },
        { kind: "round-off", name: "Round off", total: -0.25 },
      ]);
    });

    test("a renamed item is listed under the name on its latest bill, which bill search can find", async () => {
      const shop = await addCustomer("Gupta Book House");
      const { id } = (await data.addItem({ name: "Old Pen", unit: "pc", sell_price: 10 })).item;
      await addBill(shop, "2026-06-14", 0, [{ item_id: id, name: "Blue Pen", unit_price: 10 }]);
      await addBill(shop, "2026-06-01", 0, [{ item_id: id, name: "Old Pen", unit_price: 10 }]);
      await data.updateItem({ id, name: "Best Pen", unit: "pc", sell_price: 10 });

      const { items } = await data.getDashboard({ now: new Date("2026-06-15T06:00:00Z") });
      expect(items).toEqual([{ item_id: id, name: "Blue Pen", unit: "pc", bills: 2, cancelled: 0, total: 20 }]);
    });
  });

  describe("bills behind a figure", () => {
    test("a day, a customer and an item each list exactly the bills that were counted, cancelled ones apart", async () => {
      const gupta = await addCustomer("Gupta Book House");
      const mehta = await addCustomer("Mehta Books");
      const pen = (await data.addItem({ name: "Gel Pen", unit: "pc", sell_price: 10 })).item.id;
      const line = (item_id, name) => ({ item_id, name, unit_price: 10 });
      const a = await addBill(gupta, "2026-06-15", 0, [line(pen, "Gel Pen"), line(pen, "Gel Pen")]);
      const b = await addBill(mehta, "2026-06-14", 0, [line(null, "Gift  Wrap")]);
      const c = await addBill(gupta, "2026-06-15", 0, [line(null, "gift wrap"), line(null, "Gel Pen")]);
      const old = await addBill(gupta, "2026-01-01", 0, [line(pen, "Gel Pen")]);
      await data.cancelBill(c);
      const found = async (filters) => {
        const [{ bills }, counts] = [await data.searchBills(filters), await data.countBills(filters)];
        return [bills.map((bill) => bill.id), counts];
      };

      expect(await found({ from: "2026-06-15", to: "2026-06-15" })).toEqual([[c, a], { bills: 1, cancelled: 1 }]);
      expect(await found({ customer_id: gupta, from: "2026-06-09", to: "2026-06-15" })).toEqual([[c, a], { bills: 1, cancelled: 1 }]);
      expect(await found({ customer_id: gupta })).toEqual([[c, a, old], { bills: 2, cancelled: 1 }]);
      // By item, not by word: the one-off line that is also called Gel Pen is a different thing.
      expect(await found({ item: pen, from: "2026-06-09" })).toEqual([[a], { bills: 1, cancelled: 0 }]);
      expect(await found({ item: String(pen) })).toEqual([[a, old], { bills: 2, cancelled: 0 }]);
      expect(await found({ one_off: " GIFT wrap" })).toEqual([[c, b], { bills: 1, cancelled: 1 }]);
      expect(await found({ one_off: "gift" })).toEqual([[], { bills: 0, cancelled: 0 }]);
      expect(await found({ q: "mehta" })).toEqual([[b], { bills: 1, cancelled: 0 }]);
      expect(await data.getItemName(pen)).toBe("Gel Pen");
      expect(await data.getItemName("999999")).toBeNull();
      expect(await data.getItemName("x")).toBeNull();
    });
  });

  describe("getBillCalendar", () => {
    test("covers every day of the month in India, including both edges, without cancelled bills", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2026-06-30", 5000);
      await addBill(shop, "2026-07-01", 10.5);
      await addBill(shop, "2026-07-01", 4.5);
      await addBill(shop, "2026-07-31", 7);
      await addBill(shop, "2026-08-01", 5000);
      await data.cancelBill(await addBill(shop, "2026-07-10", 5000));

      // 1 July has begun in India while it is still 30 June in UTC.
      const july = await data.getBillCalendar({ now: new Date("2026-06-30T18:30:00Z") });
      expect(july).toMatchObject({ month: "2026-07", previous: "2026-06", next: null, today: "2026-07-01", bills: 3, cancelled: 1 });
      expect(july.days).toHaveLength(31);
      expect(july.days[0]).toEqual({ date: "2026-07-01", bills: 2, cancelled: 0, total: 14 });
      expect(july.days[9]).toEqual({ date: "2026-07-10", bills: 0, cancelled: 1, total: 0 });
      expect(july.days[30]).toEqual({ date: "2026-07-31", bills: 1, cancelled: 0, total: 7 });

      const june = await data.getBillCalendar({ now: new Date("2026-06-30T18:29:59Z") });
      expect(june).toMatchObject({ month: "2026-06", previous: "2026-05", next: null, today: "2026-06-30", bills: 1 });
      expect(june.days).toHaveLength(30);
    });

    test("steps to earlier months across a year, and never past the current one", async () => {
      const shop = await addCustomer("Gupta Book House");
      await addBill(shop, "2025-12-31", 9);
      const now = new Date("2026-02-10T06:00:00Z");

      const december = await data.getBillCalendar({ month: "2025-12", now });
      expect(december).toMatchObject({ month: "2025-12", previous: "2025-11", next: "2026-01", bills: 1 });
      expect(december.days[30]).toEqual({ date: "2025-12-31", bills: 1, cancelled: 0, total: 9 });
      expect((await data.getBillCalendar({ month: "2026-01", now })).next).toBe("2026-02");

      for (const month of ["2026-02", "2026-03", "2026-13", "0000-01", "soon", "", null, ["2025-12"]]) {
        expect(await data.getBillCalendar({ month, now })).toMatchObject({ month: "2026-02", previous: "2026-01", next: null });
      }
    });
  });

  describe("searchAll", () => {
    test("finds bills, customers and items for one search, best matches first, five of each at most", async () => {
      const gupta = await addCustomer("Gupta Book House");
      const shop = (await data.addCustomer({ name: "Sharma Stationers", phone: "+91 98110 23456" })).customer.id;
      const pen = (await data.addItem({ name: "Natraj Pen Gupta Special", unit: "pc", sell_price: 10 })).item.id;
      for (const n of [1, 2, 3, 4, 5, 6]) await data.addItem({ name: `Doms Pencil ${n}`, unit: "box", sell_price: n });
      await data.addItem({ name: "Pencil Box", unit: "pc", sell_price: 0 });
      const bill = await addBill(gupta, "2026-06-15", 12.5);

      const found = await data.searchAll("  gupta ");
      expect(found.bills).toEqual([{ id: bill, invoice_no: null, invoice_date: "2026-06-15", total: 12, cancelled: false, customer: "Gupta Book House" }]);
      expect(found.customers).toEqual([{ id: gupta, name: "Gupta Book House", phone: null }]);
      expect(found.items).toEqual([{ id: pen, name: "Natraj Pen Gupta Special", unit: "pc", sell_price: 10 }]);

      const pencils = (await data.searchAll("pencil")).items.map((item) => item.name);
      expect(pencils).toEqual(["Pencil Box", "Doms Pencil 1", "Doms Pencil 2", "Doms Pencil 3", "Doms Pencil 4"]);
      expect((await data.searchAll("pencil doms 6")).items.map((item) => item.name)).toEqual(["Doms Pencil 6"]);
      expect((await data.searchAll("98110-23456")).customers.map((customer) => customer.id)).toEqual([shop]);
      expect((await data.searchAll("100%")).items).toEqual([]);

      for (const nothing of ["", "   ", null, undefined, ["pen"]]) {
        expect(await data.searchAll(nothing)).toEqual({ bills: [], customers: [], items: [] });
      }
    });
  });
}
