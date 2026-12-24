import { expect, test } from "bun:test";
import { leftText, whatIsLeft } from "../lib/left.js";

const row = (key, more) => ({ key, status: "sure", name: "Pen", qty: 1, unit_price: 5, choices: [], ...more });
const bill = (more) => ({ customer_id: 1, rows: [row("a")], ...more });

test("a bill with nothing open has nothing left", () => {
  expect(whatIsLeft(bill())).toEqual([]);
});

test("everything open comes in one order: a failed recording and those on their way, heard words, questions, gaps, charges, customer", () => {
  const draft = bill({
    customer_id: null,
    rows: [row("a", { qty: null }), row("b", { status: "ask" }), row("c", { unit_price: null }), row("d", { status: "none", qty: null }), row("e", { status: "once", name: " " })],
    heard: [{ key: "h1", text: "haan bolo" }, { key: "h2", lost: 1 }],
    charges: [{ key: "c1", name: "Packing", amount: "80" }, { key: "c2", name: "Auto", amount: "" }, { key: "c3", name: "", amount: 5 }],
  });
  const clips = [{ id: 4, status: "failed" }, { id: 5, status: "sending" }, { id: 6, status: "waiting" }];
  expect(whatIsLeft(draft, { clips })).toEqual([
    { kind: "failed", key: 4 },
    { kind: "writing", key: 5 },
    { kind: "writing", key: 6 },
    { kind: "heard", key: "h1" },
    { kind: "heard", key: "h2" },
    { kind: "question", key: "b", n: 2 },
    { kind: "question", key: "d", n: 4 },
    { kind: "missing", key: "a", n: 1, field: "qty" },
    { kind: "missing", key: "c", n: 3, field: "rate" },
    { kind: "missing", key: "e", n: 5, field: "name" },
    { kind: "charge", key: "c2", n: 2, field: "amount" },
    { kind: "charge", key: "c3", n: 3, field: "name" },
    { kind: "customer", key: "customer" },
  ]);
});

test("a recording counts from its first word until it is on the bill", () => {
  for (const status of ["recording", "sending", "waiting"]) expect(whatIsLeft(bill(), { clips: [{ id: 1, status }] })).toEqual([{ kind: "writing", key: 1 }]);
});

test("a new customer that was said keeps the bill open until someone chooses", () => {
  expect(whatIsLeft(bill({ heard_customer: { name: "Gupta", at: 1 } }))).toEqual([{ kind: "customer", key: "customer" }]);
});

test("a charge of nothing, or with an amount that is not money, is not finished", () => {
  const field = (amount) => whatIsLeft(bill({ charges: [{ key: "c", name: "Packing", amount }] })).map((left) => left.field);
  expect(["0", null, "8a", "1.234", 0].map(field)).toEqual([["amount"], ["amount"], ["amount"], ["amount"], ["amount"]]);
  expect(["80", 80, "80.50"].map(field)).toEqual([[], [], []]);
});

test("an item or a customer still being added keeps the bill open", () => {
  expect(whatIsLeft(bill(), { adding: true })).toEqual([{ kind: "adding", key: "adding" }]);
});

test("words typed in an open search keep the bill open until it is closed or something is picked", () => {
  const draft = bill({ rows: [row("a"), row("b", { status: "ask" }), row("c", { qty: null }), row("d")] });
  expect(whatIsLeft(draft, { searching: ["customer", "d", "b"] })).toEqual([
    { kind: "question", key: "b", n: 2 },
    { kind: "missing", key: "c", n: 3, field: "qty" },
    { kind: "search", key: "d", n: 4 },
    { kind: "search", key: "customer" },
  ]);
  expect(whatIsLeft(bill({ customer_id: null }), { searching: ["customer"] })).toEqual([{ kind: "customer", key: "customer" }]);
  expect(whatIsLeft(bill(), { searching: [] })).toEqual([]);
});

test("words waiting in the line box count only once everything else is settled", () => {
  expect(whatIsLeft(bill(), { typed: true })).toEqual([{ kind: "typed", key: "typed" }]);
  expect(whatIsLeft(bill({ customer_id: null }), { typed: true })).toEqual([{ kind: "customer", key: "customer" }]);
});

test("each open thing says what to do in one plain sentence", () => {
  const say = (kind, more) => leftText({ kind, key: "k", ...more });
  expect(say("writing")).toBe("Writing what you said…");
  expect(say("failed")).toBe("A recording was not written. Retry or discard it.");
  expect(say("heard")).toBe("Some words were not clear. Add them as a line or dismiss them.");
  expect(say("question", { n: 4 })).toBe("Line 4: pick an item.");
  expect(say("missing", { n: 2, field: "qty" })).toBe("Line 2: enter the quantity.");
  expect(say("missing", { n: 2, field: "rate" })).toBe("Line 2: enter the rate.");
  expect(say("missing", { n: 2, field: "name" })).toBe("Line 2: enter the item name.");
  expect(say("missing", { n: 2, field: "total" })).toBe("Line 2: the amount is too large. Check the quantity and rate.");
  expect(say("charge", { n: 1, field: "amount" })).toBe("Extra charge 1: enter the amount, or remove it.");
  expect(say("charge", { n: 1, field: "name" })).toBe("Extra charge 1: enter the name, or remove it.");
  expect(say("customer")).toBe("Choose the customer.");
  expect(say("search", { n: 3 })).toBe("Line 3: pick an item, or close the search.");
  expect(say("search")).toBe("Choose the customer, or close the search.");
  expect(say("adding")).toBe("Adding to your list…");
  expect(say("typed")).toBe("One line is typed but not added. Add it or clear it.");
});
