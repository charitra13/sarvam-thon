import { describe, expect, test } from "bun:test";
import { billTotals, lineTotal, validateBill } from "../lib/bill.js";

const SAVE_KEY = "550e8400-e29b-41d4-a716-446655440000";

describe("lineTotal", () => {
  test("computes exact paise totals for valid qty and rate", () => {
    expect(lineTotal({ qty: 3, unit_price: 333.33 })).toBe(999.99);
    expect(lineTotal({ qty: "4", unit_price: "12.5" })).toBe(50);
    expect(lineTotal({ qty: 2, unit_price: 0 })).toBe(0);
    expect(lineTotal({ qty: 1, unit_price: "1.005" })).toBeNull();
    expect(lineTotal({ qty: 1, unit_price: 1.005 })).toBeNull();
    expect(lineTotal({ qty: 1, unit_price: "" })).toBeNull();
    expect(lineTotal({ qty: 0, unit_price: 10 })).toBeNull();
    expect(lineTotal({ qty: 1.5, unit_price: 10 })).toBeNull();
    expect(lineTotal(null)).toBeNull();
  });

  test("returns null when line total exceeds max", () => {
    expect(lineTotal({ qty: 200, unit_price: 99999999.99 })).toBeNull();
  });
});

describe("billTotals", () => {
  const items = (unit_price) => [{ qty: 1, unit_price }];

  test("adds charges and rounds to the nearest rupee, with exactly 50 paise dropped", () => {
    expect(billTotals(items(6902.5), [{ name: "Packing", amount: 80 }])).toEqual({ subtotal: 6902.5, charges: 80, round_off: -0.5, total: 6982 });
    expect(billTotals(items(6902.5), [])).toEqual({ subtotal: 6902.5, charges: 0, round_off: -0.5, total: 6902 });
    expect(billTotals(items(6902.51), [])).toEqual({ subtotal: 6902.51, charges: 0, round_off: 0.49, total: 6903 });
  });

  test("a bill already on a whole rupee has no round-off, and odd paise add up exactly", () => {
    expect(billTotals(items(120), [{ name: "Packing", amount: "80" }])).toEqual({ subtotal: 120, charges: 80, round_off: 0, total: 200 });
    expect(billTotals([...items(0.1), ...items(0.2)], [{ name: "Tape", amount: 0.7 }])).toEqual({ subtotal: 0.3, charges: 0.7, round_off: 0, total: 1 });
  });

  test("lines and charges still being filled in count as nothing", () => {
    const lines = [...items(10), { qty: null, unit_price: 5 }, { qty: 2, unit_price: null }];
    expect(billTotals(lines, [{ name: "Packing", amount: null }, { name: "", amount: "" }, { name: "Auto", amount: "30" }])).toEqual({ subtotal: 10, charges: 30, round_off: 0, total: 40 });
    expect(billTotals(lines)).toEqual({ subtotal: 10, charges: 0, round_off: 0, total: 10 });
  });
});

describe("validateBill", () => {
  test("normalizes a valid bill and recomputes totals ignoring client totals", () => {
    const result = validateBill({
      save_key: ` ${SAVE_KEY.toUpperCase()} `,
      customer_id: "7",
      invoice_no: "  B-101  ",
      invoice_date: "2024-02-29",
      total: 1,
      lines: [
        { item_id: "12", name: "  Apsara Eraser  ", qty: "3", unit: " pc ", unit_price: "333.33", heard: "  rubber 3  ", line_total: 1 },
        { item_id: "", name: "Custom item", qty: 1, unit: " ", unit_price: "0", heard: "" },
      ],
    });
    expect(result).toEqual({
      bill: {
        save_key: SAVE_KEY,
        customer_id: 7,
        invoice_no: "B-101",
        invoice_date: "2024-02-29",
        charges: [],
        round_off: 0.01,
        total: 1000,
        lines: [
          { item_id: 12, name: "Apsara Eraser", qty: 3, unit: "pc", unit_price: 333.33, line_total: 999.99, heard: "rubber 3" },
          { item_id: null, name: "Custom item", qty: 1, unit: null, unit_price: 0, line_total: 0, heard: null },
        ],
      },
    });
  });

  test("never throws on malformed input and returns clear errors", () => {
    for (const bad of [null, undefined, "bill", 42, []]) {
      expect(validateBill(bad).error).toBeTruthy();
    }
    const base = {
      save_key: SAVE_KEY,
      customer_id: 1,
      invoice_no: null,
      invoice_date: null,
      lines: [{ item_id: null, name: "Pen", qty: 1, unit: "pc", unit_price: 10, heard: null }],
    };
    expect(validateBill({ ...base, save_key: "not-a-uuid" }).error).toBeTruthy();
    expect(validateBill({ ...base, customer_id: 0 }).error).toBeTruthy();
    expect(validateBill({ ...base, customer_id: 1.5 }).error).toBeTruthy();
    expect(validateBill({ ...base, invoice_no: "x".repeat(41) }).error).toBeTruthy();
    expect(validateBill({ ...base, invoice_date: "2026-02-30" }).error).toBeTruthy();
    expect(validateBill({ ...base, invoice_date: "2026-02-29" }).error).toBeTruthy();
    expect(validateBill({ ...base, lines: [] }).error).toBeTruthy();
    expect(validateBill({ ...base, lines: Array(201).fill(base.lines[0]) }).error).toBeTruthy();
    expect(validateBill({ ...base, lines: [base.lines[0], null] }).error).toContain("Line 2");
    expect(validateBill({ ...base, lines: [base.lines[0], { ...base.lines[0], qty: 0 }] }).error).toContain("Line 2");
    expect(validateBill({ ...base, lines: [base.lines[0], { ...base.lines[0], qty: 2147483648 }] }).error).toContain("Line 2");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], unit_price: "" }] }).error).toContain("Line 1");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], unit_price: "1.005" }] }).error).toContain("Line 1");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], unit_price: 1.005 }] }).error).toContain("Line 1");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], unit_price: 100000000 }] }).error).toContain("Line 1");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], item_id: 0 }] }).error).toContain("Line 1");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], name: " " }] }).error).toContain("Line 1");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], name: "a".repeat(201) }] }).error).toContain("Line 1");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], unit: "u".repeat(31) }] }).error).toContain("Line 1");
    expect(validateBill({ ...base, lines: [{ ...base.lines[0], heard: "h".repeat(501) }] }).error).toContain("Line 1");
  });

  test("avoids floating point drift and caps bill total", () => {
    const ok = validateBill({
      save_key: SAVE_KEY,
      customer_id: 1,
      invoice_no: null,
      invoice_date: null,
      lines: [
        { item_id: null, name: "A", qty: 1, unit: "pc", unit_price: 0.1, heard: null },
        { item_id: null, name: "B", qty: 1, unit: "pc", unit_price: 0.2, heard: null },
      ],
    });
    expect(ok.bill).toMatchObject({ round_off: -0.3, total: 0 });

    const overflow = validateBill({
      save_key: SAVE_KEY,
      customer_id: 1,
      invoice_no: null,
      invoice_date: null,
      lines: [
        { item_id: null, name: "A", qty: 100, unit: "pc", unit_price: 99999999.99, heard: null },
        { item_id: null, name: "B", qty: 1, unit: "pc", unit_price: 1, heard: null },
      ],
    });
    expect(overflow.error).toBeTruthy();
  });

  test("works out charges, round-off and total itself, ignoring what the browser says they are", () => {
    const { bill } = validateBill({
      save_key: SAVE_KEY, customer_id: 1, invoice_no: null, invoice_date: null, total: 1, round_off: 50,
      lines: [{ item_id: null, name: "Pen", qty: 1, unit: null, unit_price: 6902.5, heard: null }],
      charges: [{ key: "c1", name: "  Packing ", amount: "80" }],
    });
    expect(bill).toMatchObject({ charges: [{ name: "Packing", amount: 80 }], round_off: -0.5, total: 6982 });
    expect(bill.charges[0]).toEqual({ name: "Packing", amount: 80 });
    // The server action checks a bill, then hands the result to createBill, which checks it again.
    expect(validateBill(bill)).toEqual({ bill });
  });

  test("refuses extra charges it cannot use, and says which one", () => {
    const base = {
      save_key: SAVE_KEY, customer_id: 1, invoice_no: null, invoice_date: null,
      lines: [{ item_id: null, name: "Pen", qty: 1, unit: "pc", unit_price: 10, heard: null }],
    };
    const packing = { name: "Packing", amount: 80 };
    const error = (charges) => validateBill({ ...base, charges }).error;

    expect(error(Array(10).fill(packing))).toBeUndefined();
    expect(error(Array(11).fill(packing))).toBe("A bill can have at most 10 extra charges.");
    expect(error([{ ...packing, name: "x".repeat(60) }, { ...packing, amount: "0.01" }])).toBeUndefined();
    for (const name of ["", "  ", "x".repeat(61), null, 5, undefined]) expect(error([packing, { ...packing, name }])).toContain("Charge 2");
    for (const amount of [0, "0.00", -5, "", null, undefined, "80.005", 1.005, "eighty", 100000000]) expect(error([packing, { ...packing, amount }])).toContain("Charge 2");
    for (const bad of [null, "Packing 80", 80, [packing]]) expect(error([bad])).toContain("Charge 1");
    for (const bad of ["Packing 80", 80, packing]) expect(error(bad)).toBeTruthy();

    // A page opened before charges existed sends none.
    for (const none of [undefined, null, []]) expect(validateBill({ ...base, charges: none }).bill.charges).toEqual([]);
  });

  test("refuses a bill whose total no longer fits once it is rounded up", () => {
    const bill = (unit_price, charges = []) => validateBill({
      save_key: SAVE_KEY, customer_id: 1, invoice_no: null, invoice_date: null, charges,
      lines: [{ item_id: null, name: "A", qty: 100, unit: "pc", unit_price: 99999999.99, heard: null }, { item_id: null, name: "B", qty: 1, unit: "pc", unit_price, heard: null }],
    });
    expect(bill(0.5).bill.total).toBe(9999999999);
    expect(bill(0.99).error).toBe("Bill total is too large.");
    expect(bill(0.5, [{ name: "Packing", amount: 1 }]).error).toBe("Bill total is too large.");
  });

  test("keeps the mark on an item a person picked, through both checks", () => {
    const line = { item_id: 5, name: "Pen", qty: 1, unit: "pc", unit_price: 10, heard: "ek pen" };
    const { bill } = validateBill({
      save_key: SAVE_KEY, customer_id: 1, invoice_no: null, invoice_date: null,
      lines: [{ ...line, picked: true }, { ...line, picked: "yes" }, { ...line, item_id: null, picked: true }, line],
    });
    expect(bill.lines.map((l) => l.picked)).toEqual([true, undefined, undefined, undefined]);
    expect(validateBill(bill)).toEqual({ bill });
  });

  test("rejects a line with bad date format and allows null invoice_date", () => {
    const ok = validateBill({
      save_key: SAVE_KEY,
      customer_id: 1,
      invoice_no: null,
      invoice_date: "",
      lines: [{ item_id: null, name: "Pen", qty: 1, unit: null, unit_price: 5, heard: null }],
    });
    expect(ok.bill.invoice_date).toBeNull();
    expect(validateBill({ ...ok.bill, invoice_date: "2026-2-1" }).error).toBeTruthy();
  });
});
