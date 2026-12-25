import { describe, expect, test } from "bun:test";
import {
  billLabel,
  billSearchHref,
  customerDetail,
  firstParam,
  formatBillDate,
  formatChange,
  formatDays,
  formatMoney,
  formatMoneyShort,
  formatTimestampDate,
  parseBillSearchParams,
} from "../components/format.js";

describe("formatMoney", () => {
  test("uses Indian grouping and always shows 2 decimals when paise exist", () => {
    expect(formatMoney(0)).toBe("₹0");
    expect(formatMoney(-0)).toBe("₹0");
    expect(formatMoney(3.5)).toBe("₹3.50");
    expect(formatMoney(3.05)).toBe("₹3.05");
    expect(formatMoney(3)).toBe("₹3");
    expect(formatMoney(1250)).toBe("₹1,250");
    expect(formatMoney(123456.7)).toBe("₹1,23,456.70");
    expect(formatMoney(10000000)).toBe("₹1,00,00,000");
    expect(formatMoney(9999999999.99)).toBe("₹9,99,99,99,999.99");
    expect(formatMoney(-42.5)).toBe("-₹42.50");
    expect(formatMoney("1250.5")).toBe("₹1,250.50");
    expect(formatMoney(0.1 + 0.2)).toBe("₹0.30");
  });
});

describe("formatBillDate", () => {
  test("formats YYYY-MM-DD as D Mon YYYY without timezone shifting", () => {
    expect(formatBillDate("2026-12-23")).toBe("23 Dec 2026");
    expect(formatBillDate("2026-01-01")).toBe("1 Jan 2026");
    expect(formatBillDate("2024-02-29")).toBe("29 Feb 2024");
    expect(formatBillDate("2026-09-05")).toBe("5 Sep 2026");
    expect(formatBillDate("2026-02-29")).toBe("");
    expect(formatBillDate("2026-02-30")).toBe("");
    expect(formatBillDate("")).toBe("");
    expect(formatBillDate(null)).toBe("");
  });
});

describe("formatTimestampDate", () => {
  test("formats timestamps using India date", () => {
    // 2026-12-22T19:00:00Z is 2026-12-23 00:30 IST.
    expect(formatTimestampDate(new Date("2026-12-22T19:00:00Z"))).toBe("23 Dec 2026");
    expect(formatTimestampDate("2026-01-01T18:29:59Z")).toBe("1 Jan 2026");
    expect(formatTimestampDate("2026-01-01T18:30:00Z")).toBe("2 Jan 2026");
    expect(formatTimestampDate(null)).toBe("");
    expect(formatTimestampDate("not-a-date")).toBe("");
  });
});

describe("query params and bill labels", () => {
  test("handles repeated query params as arrays", () => {
    expect(firstParam(["first", "second"])).toBe("first");
    expect(firstParam("single")).toBe("single");
    expect(firstParam(undefined)).toBe("");
    expect(parseBillSearchParams({
      q: ["  pen ", "book"],
      from: ["2026-01-01", "2026-02-01"],
      to: "2026-12-31",
      page: ["3", "4"],
    })).toEqual({
      q: "pen",
      from: "2026-01-01",
      to: "2026-12-31",
      page: 3,
      hasFilters: true,
    });
    expect(parseBillSearchParams({ page: "0" })).toEqual({
      q: "",
      from: "",
      to: "",
      page: 1,
      hasFilters: false,
    });
    expect(parseBillSearchParams({})).toEqual({
      q: "",
      from: "",
      to: "",
      page: 1,
      hasFilters: false,
    });
  });

  test("preserves active filters in pagination hrefs", () => {
    expect(billSearchHref("/", { q: "pen book", from: "2026-01-01", to: "", page: 2 }))
      .toBe("/?q=pen+book&from=2026-01-01&page=2");
    expect(billSearchHref("/customers/5", { q: "pen", from: "", to: "", page: 1 }))
      .toBe("/customers/5?q=pen");
    expect(billSearchHref("/", { q: "", from: "", to: "", page: 1 })).toBe("/");
  });

  test("formats bill labels matching search semantics", () => {
    expect(billLabel({ id: 42, invoice_no: " A-101 " })).toBe("A-101");
    expect(billLabel({ id: 42, invoice_no: "   " })).toBe("Bill 42");
    expect(billLabel({ id: 42, invoice_no: null })).toBe("Bill 42");
  });
});

describe("formatDays", () => {
  test("shortens a run of days to what is needed to read it", () => {
    expect(formatDays("2026-12-01", "2026-12-23")).toBe("1–23 Dec 2026");
    expect(formatDays("2026-12-01", "2026-12-01")).toBe("1 Dec 2026");
    expect(formatDays("2026-11-24", "2026-12-23")).toBe("24 Nov – 23 Dec 2026");
    expect(formatDays("2025-12-28", "2026-01-03")).toBe("28 Dec 2025 – 3 Jan 2026");
    expect(formatDays("2026-02-01", "2026-02-28")).toBe("Feb 2026");
    expect(formatDays("2028-02-01", "2028-02-28")).toBe("1–28 Feb 2028");
  });
});

describe("formatChange", () => {
  test("gives the change against an earlier figure, and nothing when there is no figure to compare with", () => {
    expect(formatChange(129.5, 100)).toEqual({ text: "+29.5%", direction: "up" });
    expect(formatChange(88, 100)).toEqual({ text: "−12%", direction: "down" });
    expect(formatChange(100, 100)).toEqual({ text: "0%", direction: "same" });
    expect(formatChange(100.0001, 100)).toEqual({ text: "0%", direction: "same" });
    expect(formatChange(0, 100)).toEqual({ text: "−100%", direction: "down" });
    expect(formatChange(1234567, 100)).toEqual({ text: "+12,34,467%", direction: "up" });
    expect(formatChange(100, 0)).toBeNull();
    expect(formatChange(0, 0)).toBeNull();
  });
});

describe("formatMoneyShort", () => {
  test("uses thousands, lakh and crore for chart axes", () => {
    expect([0, 0.5, 750, 1500, 75000, 100000, 225000, 10000000, 22500000, 20000000000].map(formatMoneyShort))
      .toEqual(["₹0", "₹0.5", "₹750", "₹1.5K", "₹75K", "₹1L", "₹2.25L", "₹1Cr", "₹2.25Cr", "₹2,000Cr"]);
  });
});

describe("exact item filters in the address", () => {
  test("are read, count as a filter, and survive paging", () => {
    expect(parseBillSearchParams({ item: ["12", "13"], from: "2026-12-01" }))
      .toEqual({ q: "", from: "2026-12-01", to: "", page: 1, hasFilters: true, item: "12" });
    expect(parseBillSearchParams({ one_off: " Gift wrap ", item: "x" }))
      .toEqual({ q: "", from: "", to: "", page: 1, hasFilters: true, one_off: "Gift wrap" });
    expect(billSearchHref("/invoices", { item: "12", from: "2026-12-01", page: 2 })).toBe("/invoices?item=12&from=2026-12-01&page=2");
    expect(billSearchHref("/invoices", { one_off: "Gift & wrap" })).toBe("/invoices?one_off=Gift+%26+wrap");
  });
});

test("customers with the same name are told apart by phone and address", () => {
  expect(customerDetail({ name: "Gupta Book Depot", phone: "98100 1", address: "Sadar Bazar" })).toBe("98100\u00a01 · Sadar Bazar"); // the number never breaks over two lines
  expect(customerDetail({ name: "Gupta Book Depot", phone: null, address: "Sadar Bazar" })).toBe("Sadar Bazar");
  expect(customerDetail({ name: "Gupta Book Depot", phone: null, address: null })).toBe("");
});
