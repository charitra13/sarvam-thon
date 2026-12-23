import { describe, expect, test } from "bun:test";
import { lineTotal, validateBill } from "../lib/bill.js";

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
        total: 999.99,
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
    expect(ok.bill.total).toBe(0.3);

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
