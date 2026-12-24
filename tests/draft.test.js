import { describe, expect, test } from "bun:test";
import { validateBill } from "../lib/bill.js";
import { buildIndex } from "../lib/catalog.js";
import {
  activeQuestion,
  addLineRow,
  buildBillPayload,
  computeBillSummary,
  createDraft,
  editRowQty,
  editRowRate,
  editRowUnit,
  findErrorRowIndex,
  hasDraftConflict,
  isDraftEmpty,
  nextQuestion,
  normalizeFromBill,
  parseParamId,
  pickRowItem,
  removeRow,
  restoreDraft,
  serializeDraft,
  markRowOnce,
  answerFromText,
} from "../lib/draft.js";
import catalogRows from "./fixtures/catalog.json";

const items = catalogRows.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price }));
const index = buildIndex(items);

describe("parseParamId", () => {
  test("accepts positive integer strings and rejects arrays, blanks, and invalid values", () => {
    expect(parseParamId("42")).toBe(42);
    expect(parseParamId(" 7 ")).toBe(7);
    expect(parseParamId(["1", "2"])).toBeNull();
    expect(parseParamId("0")).toBeNull();
    expect(parseParamId("-3")).toBeNull();
    expect(parseParamId("12abc")).toBeNull();
    expect(parseParamId("2147483648")).toBeNull();
    expect(parseParamId(undefined)).toBeNull();
    expect(parseParamId("")).toBeNull();
  });
});

describe("normalizeFromBill and createDraft", () => {
  test("creates a corrected copy only for cancelled bills with empty invoice number", () => {
    expect(normalizeFromBill(null)).toBeNull();
    expect(normalizeFromBill({ id: 9, cancelled_at: null, lines: [] })).toBeNull();

    const cancelled = {
      id: 12,
      invoice_no: "B-104",
      invoice_date: "2026-12-20",
      cancelled_at: "2026-12-21T10:00:00Z",
      customer_id: 3,
      lines: [
        { id: 1, item_id: 1896, name: "Natraj Pencil 621", qty: 10, unit: "pc", unit_price: 2.5, heard: "10 natraj 621" },
        { id: 2, item_id: null, name: "Custom tape", qty: 2, unit: "roll", unit_price: 15, heard: "2 custom tape" },
      ],
    };

    const fromBill = normalizeFromBill(cancelled);
    expect(fromBill).toEqual({
      id: 12,
      label: "B-104",
      customer_id: 3,
      invoice_date: "2026-12-20",
      lines: [
        { item_id: 1896, name: "Natraj Pencil 621", qty: 10, unit: "pc", unit_price: 2.5, heard: "10 natraj 621" },
        { item_id: null, name: "Custom tape", qty: 2, unit: "roll", unit_price: 15, heard: "2 custom tape" },
      ],
    });

    let seq = 0;
    const draft = createDraft({
      defaultDate: "2026-12-23",
      saveKey: "11111111-1111-4111-8111-111111111111",
      fromBill,
      makeKey: () => `row-${++seq}`,
    });
    expect(draft).toMatchObject({
      save_key: "11111111-1111-4111-8111-111111111111",
      customer_id: 3,
      invoice_no: "",
      invoice_date: "2026-12-20",
      from_bill: { id: 12, label: "B-104" },
      rows: [
        {
          key: "row-1",
          heard: "10 natraj 621",
          qty: 10,
          unit: "pc",
          item_id: 1896,
          name: "Natraj Pencil 621",
          unit_price: 2.5,
          rate_from: "said",
          status: "sure",
          choices: [],
        },
        {
          key: "row-2",
          heard: "2 custom tape",
          qty: 2,
          unit: "roll",
          item_id: null,
          name: "Custom tape",
          unit_price: 15,
          rate_from: "said",
          status: "once",
          choices: [],
        },
      ],
    });

    expect(createDraft({
      defaultDate: "2026-12-23",
      customerId: 5,
      saveKey: "22222222-2222-4222-8222-222222222222",
    })).toEqual({
      save_key: "22222222-2222-4222-8222-222222222222",
      customer_id: 5,
      invoice_no: "",
      invoice_date: "2026-12-23",
      from_bill: null,
      rows: [],
    });
  });
});

describe("row helpers", () => {
  test("a very long line keeps as much of its words as a bill can hold", () => {
    const text = `10 natraj 621 pencil ${"bada ".repeat(120)}`;
    const [row] = addLineRow(index, [], text, "k1");
    expect(row).toMatchObject({ qty: 10, heard: text.slice(0, 500) });
    const { bill, error } = validateBill(buildBillPayload({
      save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: 5, invoice_no: "", invoice_date: "2026-12-24", rows: [pickRowItem(editRowRate(row, "3"), items.find((item) => item.id === 1896))],
    }));
    expect(error).toBeUndefined();
    expect(bill.lines[0]).toMatchObject({ item_id: 1896, qty: 10, unit_price: 3 });
  });

  test("addLineRow adds a matched or ask row and ignores blank lines", () => {
    expect(addLineRow(index, [], "   ", "k1")).toEqual([]);

    const rows = addLineRow(index, [], "sau natraj 621 pencil", "k1");
    expect(rows).toEqual([
      {
        key: "k1",
        heard: "sau natraj 621 pencil",
        qty: 100,
        unit: "pc",
        item_id: 1896,
        name: "Natraj Pencil 621",
        unit_price: 2.76,
        rate_from: "saved",
        status: "sure",
        choices: [],
      },
    ]);

    const withAsk = addLineRow(index, rows, "10 doms triangle eraser", "k2");
    expect(withAsk.length).toBe(2);
    expect(withAsk[1].status).toBe("ask");
    expect(withAsk[1].choices.length).toBe(3);
  });

  test("preserves edited quantity and rate when picking an item and clears saved rate mark", () => {
    const [askRow] = addLineRow(index, [], "10 doms triangle eraser", "k1");
    const editedQty = editRowQty(askRow, "24");
    const editedRate = editRowRate(editedQty, "4.5");
    expect(editedRate.qty).toBe(24);
    expect(editedRate.unit_price).toBe(4.5);
    expect(editedRate.rate_from).toBe("said");

    const jar = items.find((i) => i.id === 1438);
    const picked = pickRowItem(editedRate, jar);
    expect(picked).toEqual({
      key: "k1",
      heard: "10 doms triangle eraser",
      qty: 24,
      unit: "jar",
      item_id: 1438,
      name: "Doms Triangle Eraser",
      unit_price: 4.5,
      rate_from: "said",
      status: "sure",
      choices: [],
      picked: true,
    });

    const [sureRow] = addLineRow(index, [], "sau natraj 621 pencil", "k2");
    expect(sureRow.rate_from).toBe("saved");
    const changed = editRowRate(sureRow, "3.25");
    expect(changed.unit_price).toBe(3.25);
    expect(changed.rate_from).toBe("said");
    expect(editRowRate(sureRow, "").unit_price).toBeNull();
    expect(editRowRate(sureRow, "").rate_from).toBeNull();
    expect(editRowQty(sureRow, "0").qty).toBeNull();
    expect(editRowQty(sureRow, "2.5").qty).toBeNull();
    expect(editRowUnit(sureRow, " box ").unit).toBe("box");
    expect(editRowUnit(sureRow, "  ").unit).toBeNull();

    const clearedRate = editRowRate(sureRow, "");
    expect(pickRowItem(clearedRate, jar)).toMatchObject({
      key: "k2",
      qty: 100,
      item_id: 1438,
      unit_price: 150,
      rate_from: "saved",
    });

    const zeroRate = editRowRate(askRow, "0");
    expect(pickRowItem(zeroRate, jar)).toMatchObject({
      key: "k1",
      unit_price: 0,
      rate_from: "said",
    });
  });

  test("markRowOnce marks custom row with null item_id and removeRow drops by key", () => {
    const [noneRow] = addLineRow(index, [], "10 special ribbon", "k1");
    const once = markRowOnce(noneRow, "Special Ribbon");
    expect(once).toEqual({
      key: "k1",
      heard: "10 special ribbon",
      qty: 10,
      unit: null,
      item_id: null,
      name: "Special Ribbon",
      unit_price: null,
      rate_from: null,
      status: "once",
      choices: [],
    });

    const rows = [once, { ...once, key: "k2", name: "Keep me" }];
    expect(removeRow(rows, "k1")).toEqual([{ ...once, key: "k2", name: "Keep me" }]);
  });
});

describe("serializeDraft and restoreDraft", () => {
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const customersById = new Map([[3, { id: 3, name: "Verma Book Depot", phone: "98720" }]]);

  test("round-trips a draft using compact choice ids", () => {
    const [askRow] = addLineRow(index, [], "10 doms triangle eraser", "r1");
    const [sureRow] = addLineRow(index, [], "sau natraj 621 pencil", "r2");
    const draft = {
      save_key: "33333333-3333-4333-8333-333333333333",
      customer_id: 3,
      invoice_no: "P-9",
      invoice_date: "2026-12-22",
      from_bill: null,
      rows: [askRow, sureRow],
    };

    const raw = serializeDraft(draft);
    const parsed = JSON.parse(raw);
    expect(parsed.version).toBe(1);
    expect(parsed.rows[0].choices).toBeUndefined();
    expect(parsed.rows[0].choice_ids).toEqual(askRow.choices.map((c) => c.id));

    const restored = restoreDraft(raw, {
      itemsById,
      index,
      customersById,
      defaultDate: "2026-12-23",
      makeKey: () => "fallback-key",
    });
    expect(restored).toEqual(draft);
  });

  test("extra charges survive a reload exactly as typed, and are part of what is saved", () => {
    const opts = { itemsById, index, customersById, defaultDate: "2026-12-23", makeKey: () => "new-key" };
    const draft = {
      save_key: "33333333-3333-4333-8333-333333333333", customer_id: 3, invoice_no: "", invoice_date: "2026-12-22", from_bill: null, rows: [],
      charges: [{ key: "c1", name: "Packing", amount: "80.5" }, { key: "c2", name: "Au", amount: null }],
    };
    expect(restoreDraft(serializeDraft(draft), opts)).toEqual(draft);
    expect(buildBillPayload(draft).charges).toEqual([{ name: "Packing", amount: "80.5" }, { name: "Au", amount: null }]);
    // Typing a charge first is already an unfinished bill.
    expect(isDraftEmpty({ customer_id: null, invoice_no: "", from_bill: null, rows: [], charges: draft.charges })).toBe(false);
    expect(isDraftEmpty({ customer_id: null, invoice_no: "", from_bill: null, rows: [], charges: [] })).toBe(true);
  });

  test("a bill left open before charges existed still opens, and a damaged charge never loses the bill", () => {
    const opts = { itemsById, index, customersById, defaultDate: "2026-12-23", makeKey: () => "new-key" };
    const old = { version: 1, save_key: "33333333-3333-4333-8333-333333333333", customer_id: 3, invoice_no: "", invoice_date: "2026-12-22", from_bill: null,
      rows: [{ key: "r1", heard: "2 custom ribbon", qty: 2, unit: "roll", item_id: null, name: "Custom Ribbon", unit_price: 20, rate_from: "said", status: "once", unit_edited: false, choice_ids: [] }] };
    const restored = restoreDraft(JSON.stringify(old), opts);
    expect(restored.rows).toHaveLength(1);
    expect(restored.charges ?? []).toEqual([]);
    expect(buildBillPayload(restored).charges ?? []).toEqual([]);

    expect(restoreDraft(JSON.stringify({ ...old, charges: "Packing 80" }), opts)).toMatchObject({ rows: [{ key: "r1" }] });
    expect(restoreDraft(JSON.stringify({ ...old, charges: [null, { name: 5, amount: {} }, { name: "Packing", amount: 80 }] }), opts).charges).toEqual([
      { key: "new-key", name: "", amount: null }, { key: "new-key", name: "Packing", amount: 80 },
    ]);
  });

  test("rejects damaged, outdated, or wrong-shape drafts", () => {
    const opts = {
      itemsById,
      index,
      customersById,
      defaultDate: "2026-12-23",
      makeKey: () => "44444444-4444-4444-8444-444444444444",
    };
    expect(restoreDraft(null, opts)).toBeNull();
    expect(restoreDraft("{bad json", opts)).toBeNull();
    expect(restoreDraft(JSON.stringify({ version: 99, rows: [] }), opts)).toBeNull();
    expect(restoreDraft(JSON.stringify({ version: 1, rows: "not-an-array" }), opts)).toBeNull();
    expect(restoreDraft(JSON.stringify({ version: 1, rows: [null] }), opts)).toBeNull();
  });

  test("re-asks rows pointing to deleted items, clears missing customer, and heals bad date or save key", () => {
    const raw = JSON.stringify({
      version: 1,
      save_key: "not-a-uuid",
      customer_id: 99999,
      invoice_no: "",
      invoice_date: "2026-02-31",
      from_bill: null,
      rows: [
        {
          key: "r1",
          heard: "10 doms triangle eraser",
          qty: 10,
          unit: "jar",
          item_id: 999999,
          name: "Old Deleted Eraser",
          unit_price: 150,
          rate_from: "saved",
          status: "sure",
          choice_ids: [],
        },
        {
          key: "r2",
          heard: "5 natraj 621 pencil",
          qty: 5,
          unit: "pc",
          item_id: 999998,
          name: "Old Deleted Pencil",
          unit_price: 3.5,
          rate_from: "said",
          status: "sure",
          choice_ids: [],
        },
        {
          key: "r3",
          heard: "2 custom ribbon",
          qty: 2,
          unit: "roll",
          item_id: null,
          name: "Custom Ribbon",
          unit_price: 20,
          rate_from: "said",
          status: "once",
          choice_ids: [],
        },
        {
          key: "r4",
          heard: "10 doms triangle eraser",
          qty: 10,
          unit: null,
          item_id: null,
          name: "doms triangle eraser",
          unit_price: null,
          rate_from: null,
          status: "ask",
          choice_ids: [888888],
        },
      ],
    });

    const restored = restoreDraft(raw, {
      itemsById,
      index,
      customersById,
      defaultDate: "2026-12-23",
      makeKey: () => "55555555-5555-4555-8555-555555555555",
    });

    expect(restored.save_key).toBe("55555555-5555-4555-8555-555555555555");
    expect(restored.customer_id).toBeNull();
    expect(restored.invoice_date).toBe("2026-12-23");

    expect(restored.rows[0].item_id).toBeNull();
    expect(restored.rows[0].status).toBe("ask");
    expect(restored.rows[0].choices.length).toBeGreaterThan(0);
    expect(restored.rows[0].unit_price).toBeNull();
    expect(restored.rows[0].rate_from).toBeNull();
    expect(restored.rows[0].qty).toBe(10);
    expect(restored.rows[0].unit).toBe("jar");

    expect(restored.rows[1].item_id).toBeNull();
    expect(restored.rows[1].status).toBe("ask");
    expect(restored.rows[1].unit_price).toBe(3.5);
    expect(restored.rows[1].rate_from).toBe("said");
    expect(restored.rows[1].choices.map((c) => c.id)).toContain(1896);

    expect(restored.rows[2]).toEqual({
      key: "r3",
      heard: "2 custom ribbon",
      qty: 2,
      unit: "roll",
      item_id: null,
      name: "Custom Ribbon",
      unit_price: 20,
      rate_from: "said",
      status: "once",
      choices: [],
    });

    expect(restored.rows[3].status).toBe("ask");
    expect(restored.rows[3].choices.length).toBe(3);
  });
});

describe("summary, payload, conflict, and error helpers", () => {
  test("computes exact paise total and counts unanswered and incomplete rows", () => {
    const rows = [
      { key: "1", status: "sure", name: "Pen", qty: 1, unit_price: 0.1 },
      { key: "2", status: "sure", name: "Pencil", qty: 1, unit_price: 0.2 },
      { key: "3", status: "ask", name: "Eraser", qty: 10, unit_price: 5 },
      { key: "4", status: "none", name: "Mystery", qty: null, unit_price: null },
      { key: "5", status: "once", name: "Tape", qty: 2, unit_price: null },
      { key: "6", status: "once", name: "  ", qty: 2, unit_price: 10 },
    ];
    expect(computeBillSummary(rows)).toEqual({
      subtotal: 70.3,
      charges: 0,
      round_off: -0.3,
      total: 70,
      lineCount: 6,
      unresolvedCount: 2,
      incompleteCount: 2,
    });
    expect(computeBillSummary(rows, [{ key: "c1", name: "Packing", amount: "80.25" }, { key: "c2", name: "Auto", amount: null }])).toMatchObject({
      subtotal: 70.3, charges: 80.25, round_off: 0.45, total: 151,
    });
  });

  test("builds validateBill payload and extracts 0-based line error index", () => {
    const payload = buildBillPayload({
      save_key: "66666666-6666-4666-8666-666666666666",
      customer_id: 2,
      invoice_no: " P-10 ",
      invoice_date: "2026-12-23",
      rows: [
        { key: "r1", heard: "2 pen", qty: 2, unit: "pc", item_id: 11, name: "Pen", unit_price: 10, rate_from: "saved", status: "sure", choices: [] },
      ],
    });
    expect(payload).toEqual({
      save_key: "66666666-6666-4666-8666-666666666666",
      customer_id: 2,
      invoice_no: " P-10 ",
      invoice_date: "2026-12-23",
      lines: [
        { item_id: 11, name: "Pen", qty: 2, unit: "pc", unit_price: 10, heard: "2 pen" },
      ],
    });

    expect(findErrorRowIndex("Line 4: enter a valid rate.")).toBe(3);
    expect(findErrorRowIndex("Pick a customer.")).toBeNull();
  });

  test("detects empty drafts and link conflicts without flagging a refresh of the same link", () => {
    const empty = { customer_id: null, invoice_no: "  ", from_bill: null, rows: [] };
    expect(isDraftEmpty(empty)).toBe(true);
    expect(hasDraftConflict(empty, { fromBill: { id: 12 }, initialCustomerId: null })).toBeNull();

    const copyDraft = { customer_id: 3, invoice_no: "", from_bill: { id: 12, label: "B-12" }, rows: [{ key: "1" }] };
    expect(isDraftEmpty(copyDraft)).toBe(false);
    expect(hasDraftConflict(copyDraft, { fromBill: { id: 12, label: "B-12" }, initialCustomerId: null })).toBeNull();
    expect(hasDraftConflict(copyDraft, { fromBill: { id: 13, label: "B-13" }, initialCustomerId: null })).toBe("from");
    expect(hasDraftConflict(copyDraft, { fromBill: null, initialCustomerId: 3 })).toBeNull();
    expect(hasDraftConflict(copyDraft, { fromBill: null, initialCustomerId: 9 })).toBe("customer");
  });
});

test("a corrected copy keeps the old bill's extra charges", () => {
  const cancelled = {
    id: 7, invoice_no: null, cancelled_at: "2026-12-23T00:00:00Z", customer_id: 1, invoice_date: "2026-12-20", lines: [],
    charges: [{ name: "Packing", amount: 80 }, { name: "Auto", amount: 30.5 }], round_off: 0.5, total: 111,
  };
  let seq = 0;
  const draft = createDraft({ defaultDate: "2026-12-23", saveKey: "550e8400-e29b-41d4-a716-446655440000", fromBill: normalizeFromBill(cancelled), makeKey: () => `row-${++seq}` });
  expect(draft.charges).toEqual([{ key: "row-1", name: "Packing", amount: 80 }, { key: "row-2", name: "Auto", amount: 30.5 }]);
});

test("a corrected copy names the old bill by its number, or its id when it has none", () => {
  const bill = { id: 7, cancelled_at: "2026-12-23T00:00:00Z", customer_id: 1, invoice_date: "2026-12-20", lines: [] };
  expect(normalizeFromBill({ ...bill, invoice_no: null }).label).toBe("7");
  expect(normalizeFromBill({ ...bill, invoice_no: "205" }).label).toBe("205");
});

test("a lone 1, 2 or 3 answers the open question, but a line starting with a number never does", () => {
  const row = { status: "ask", choices: [{ id: 11 }, { id: 12 }] };
  expect(answerFromText(row, "2")).toEqual({ id: 12 });
  expect(answerFromText(row, " 1 ")).toEqual({ id: 11 });
  expect(answerFromText(row, "3")).toBeNull();
  expect(answerFromText(row, "100 natraj pencil")).toBeNull();
  expect(answerFromText(row, "1 natraj pencil")).toBeNull();
  expect(answerFromText(null, "1")).toBeNull();
});

test("the newest open question is active while lines are added, and after Save it goes from the top", () => {
  const pen = [{ id: 1, name: "Pen" }];
  const row = (key, status, choices = []) => ({ key, status, choices });
  const rows = [row("1", "sure"), row("2", "ask", pen), row("3", "none"), row("4", "ask", pen), row("5", "ask", pen), row("6", "once")];
  const active = (list, guide) => activeQuestion(list, guide)?.key ?? null;
  const answer = (list, key) => list.map((r) => (r.key === key ? row(key, "sure") : r));

  // Adding lines: the newest question a number can answer, skipping one whose item search is open.
  expect(active(rows)).toBe("5");
  expect(active(rows, { pickerKey: "5" })).toBe("4");

  // Save points to a line, and that line stays active until it is answered.
  expect(active(rows, { guideKey: "2" })).toBe("2");
  expect(active(rows, { guideKey: "4" })).toBe("4");
  // Its item search being open must not hand the number keys to another line.
  expect(active(rows, { guideKey: "2", pickerKey: "2" })).toBe("2");

  // Once answered, the next one is the first still open from the top, also when a number cannot answer it.
  let left = answer(rows, "2");
  expect(active(left, { guideKey: "2" })).toBe("3");
  left = answer(left, "3");
  expect(active(left, { guideKey: "2" })).toBe("4");
  left = answer(answer(left, "4"), "5");
  expect(active(left, { guideKey: "2" })).toBeNull();
  expect(active(left)).toBeNull();
  // A removed line, or Save with nothing pointed to yet, also starts from the top.
  expect(active(rows, { guideKey: "gone" })).toBe("2");
});

test("stepping through open questions goes down the bill and starts again at the top", () => {
  const rows = ["sure", "ask", "once", "none", "ask"].map((status, i) => ({ key: String(i + 1), status, choices: [] }));
  expect(nextQuestion(rows, null).key).toBe("2");
  expect(nextQuestion(rows, "2").key).toBe("4");
  expect(nextQuestion(rows, "4").key).toBe("5");
  expect(nextQuestion(rows, "5").key).toBe("2");
  expect(nextQuestion([{ key: "1", status: "sure", choices: [] }], null)).toBeNull();
});

test("an item a person picked stays marked through a reload and on to the save, but a match by the app is not marked", () => {
  const [ask] = addLineRow(index, [], "sau rubber doms paanch wala", "r1");
  const [sure] = addLineRow(index, [], "sau natraj 621 pencil", "r2");
  const picked = pickRowItem(ask, items.find((item) => item.id === 1436));
  const draft = { save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: null, invoice_no: "", invoice_date: "2026-12-22", from_bill: null, rows: [picked, sure] };
  const restored = restoreDraft(serializeDraft(draft), { itemsById: new Map(items.map((item) => [item.id, item])), index, customersById: new Map(), defaultDate: "2026-12-23" });
  for (const each of [draft, restored]) expect(buildBillPayload(each).lines.map((line) => line.picked === true)).toEqual([true, false]);

  // Changing the quantity or rate afterwards is still the same pick; using it once only is not one.
  expect(buildBillPayload({ ...draft, rows: [editRowRate(editRowQty(picked, "5"), "4"), markRowOnce(picked, "Special rubber")] }).lines.map((line) => line.picked === true && line.item_id !== null)).toEqual([true, false]);
});

test("a one-off item does not keep the saved rate of the item it replaced", () => {
  const row = { key: "1", item_id: 5, name: "Natraj", qty: 10, unit: "pc", unit_price: 2.76, status: "sure", choices: [] };
  expect(markRowOnce({ ...row, rate_from: "saved" }, "Special pencil")).toMatchObject({ unit_price: null, rate_from: null, item_id: null });
  expect(markRowOnce({ ...row, rate_from: "said" }, "Special pencil")).toMatchObject({ unit_price: 2.76, rate_from: "said" });
});

test("a restored draft shows an item's current name and saved rate, and leaves said rates alone", () => {
  const item = { id: 5, name: "Natraj 621 New", unit: "pc", sell_price: 9.99 };
  const row = { key: "1", heard: "10 natraj 621", qty: 10, unit: "pc", item_id: 5, name: "Natraj 621", unit_price: 2.76, status: "sure", choices: [] };
  const restore = (rate_from) => restoreDraft(
    serializeDraft({ save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: null, invoice_no: "", invoice_date: "2026-12-22", from_bill: null, rows: [{ ...row, rate_from }] }),
    { itemsById: new Map([[5, item]]), index: buildIndex([item]), customersById: new Map(), defaultDate: "2026-12-23" },
  ).rows[0];
  expect(restore("saved")).toMatchObject({ name: "Natraj 621 New", unit_price: 9.99, rate_from: "saved", qty: 10 });
  expect(restore("said")).toMatchObject({ name: "Natraj 621 New", unit_price: 2.76, rate_from: "said", qty: 10 });
});

describe("a rate or unit left empty on purpose", () => {
  const item = { id: 5, name: "Natraj 621", unit: "pc", sell_price: 2.76 };
  const other = { id: 6, name: "Doms Eraser", unit: "pc", sell_price: 6.12 };
  const base = { key: "1", heard: "10 natraj 621", qty: 10, unit: "pc", item_id: 5, name: "Natraj 621", unit_price: 2.76, rate_from: "saved", status: "sure", choices: [] };
  const reload = (row) => restoreDraft(
    serializeDraft({ save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: null, invoice_no: "", invoice_date: "2026-12-22", from_bill: null, rows: [row] }),
    { itemsById: new Map([[5, item], [6, other]]), index: buildIndex([item, other]), customersById: new Map(), defaultDate: "2026-12-23" },
  ).rows[0];

  test("stays empty after a refresh, and after a second one", () => {
    for (const typed of ["", "2.555", "abc", "-1"]) {
      const once = reload(editRowRate(base, typed));
      expect(once).toMatchObject({ unit_price: null, rate_from: null });
      expect(reload(once)).toMatchObject({ unit_price: null, rate_from: null });
    }
    expect(reload(editRowUnit(base, ""))).toMatchObject({ unit: null, unit_price: 2.76 });
  });

  test("is not filled by picking the first item either, only by giving a rate or replacing the item", () => {
    const emptied = editRowRate({ ...base, item_id: null, status: "ask", unit_price: null, rate_from: null }, "2.555");
    expect(pickRowItem(emptied, other)).toMatchObject({ item_id: 6, unit_price: null, rate_from: null });
    expect(reload(pickRowItem(emptied, other))).toMatchObject({ item_id: 6, unit_price: null });
    expect(pickRowItem(editRowRate(base, ""), other)).toMatchObject({ unit_price: 6.12, rate_from: "saved" });
    const given = editRowRate(pickRowItem(emptied, other), "3");
    expect(reload(given)).toMatchObject({ unit_price: 3, rate_from: "said" });
    expect(pickRowItem(editRowRate(base, "3"), other)).toMatchObject({ unit_price: 3 });
  });

  test("a saved rate goes when the unit no longer fits it, and comes back with the unit", () => {
    const type = (row, ...keys) => keys.reduce((now, key) => editRowUnit(now, key), row);
    const rate = ({ unit, unit_price, rate_from }) => [unit, unit_price, rate_from];
    expect(rate(type(base, "", "b", "bo", "box"))).toEqual(["box", null, null]);
    expect(rate(type(base, "p", "pc", "pcs"))).toEqual(["pcs", 2.76, "saved"]);
    expect(rate(type(base, "p", "", "p", "pc"))).toEqual(["pc", 2.76, "saved"]);
    expect(rate(type(base, "b", "box", "bo", "b", "", "p", "pi", "piece"))).toEqual(["piece", 2.76, "saved"]);
    // Also when the page was opened again in between.
    expect(rate(reload(type(base, "box")))).toEqual(["box", null, null]);
    expect(rate(type(reload(type(base, "box")), "", "p", "pc"))).toEqual(["pc", 2.76, "saved"]);
    expect(rate(type(reload(type(base, "")), "p", "pc"))).toEqual(["pc", 2.76, "saved"]);
  });

  test("a rate is the same before and after a refresh, whatever was said and however the unit was changed", () => {
    const sold = { pc: item, box: { id: 5, name: "Natraj 621", unit: "box", sell_price: 27 } };
    const amounts = ["", "rate 3", "3 rupaye piece", "30 rupaye box", "30 rupaye packet", "rate ₹0", "2.50"];
    const wrong = [];
    for (const [soldIn, own] of Object.entries(sold)) {
      const lists = { itemsById: new Map([[5, own]]), index: buildIndex([own]), customersById: new Map(), defaultDate: "2026-12-23" };
      const again = (row) => restoreDraft(serializeDraft({ save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: null, invoice_no: "", invoice_date: "2026-12-22", from_bill: null, rows: [row] }), lists).rows[0];
      for (const unit of ["", "piece ", "box ", "packet "]) for (const amount of amounts) {
        const [line] = addLineRow(lists.index, [], `10 ${unit}natraj 621 ${amount}`, "1");
        // The unit is changed on a line with its item, or while that is still being asked.
        for (const start of [pickRowItem(line, own), { ...line, item_id: null, status: "ask", choices: [own], unit_price: null, rate_from: null }]) {
          for (const typed of [["pc"], ["box"], [""], ["packet", "pc"], ["box", "", "piece"], ["pc", "box"]]) {
            let [live, saved] = [start, start];
            for (const each of typed) {
              [live, saved] = [editRowUnit(live, each), again(editRowUnit(saved, each))];
              if (live.item_id === null) [live, saved] = [pickRowItem(live, own), again(pickRowItem(saved, own))];
              const [a, b] = [live, saved].map((row) => [row.unit, row.unit_price, row.rate_from].join());
              if (a !== b) wrong.push(`${line.heard}, sold in ${soldIn}, ${typed}: ${a} then ${b}`);
            }
          }
        }
      }
    }
    expect(wrong).toEqual([]);
    // The saved rate is there as soon as the unit is the item's, also when another one was said.
    const [packets] = addLineRow(buildIndex([item]), [], "10 packet natraj 621", "1");
    expect(packets).toMatchObject({ unit: "packet", unit_price: null });
    expect(editRowUnit(packets, "pc")).toMatchObject({ unit_price: 2.76, rate_from: "saved" });
  });

  test("a rate that was said, typed or emptied stays as it is when the unit changes", () => {
    const box = editRowUnit(base, "box");
    expect(editRowUnit({ ...base, unit_price: 3, rate_from: "said" }, "box")).toMatchObject({ unit_price: 3, rate_from: "said" });
    expect(editRowUnit(editRowRate(box, "27"), "pc")).toMatchObject({ unit: "pc", unit_price: 27, rate_from: "said" });
    expect(editRowUnit(editRowRate(editRowRate(box, "27"), ""), "pc")).toMatchObject({ unit_price: null, rate_from: null });
    expect(editRowUnit(editRowRate(base, ""), "pcs")).toMatchObject({ unit_price: null, rate_from: null });
    // Nor does it come back for another item, or for one that is on this bill only.
    expect(editRowUnit(pickRowItem(box, { ...other, unit: "pkt" }), "pc")).toMatchObject({ item_id: 6, unit_price: null });
    expect(editRowUnit(markRowOnce(box, "Loose pencils"), "pc")).toMatchObject({ item_id: null, unit_price: null });
    expect(editRowUnit({ ...base, unit_price: null, rate_from: null }, "box")).toMatchObject({ unit_price: null, rate_from: null });
  });

  test("another item gets a rate when the old one's name accounts for what was said, by whichever way it comes", () => {
    const sold = [item, other, { id: 7, name: "Apsara Pencil", unit: "box", sell_price: 50 }, { id: 8, name: "Doms Recit 5 Eraser", unit: "pc", sell_price: 7 }];
    const lists = { itemsById: new Map(sold.map((each) => [each.id, each])), index: buildIndex(sold), customersById: new Map(), defaultDate: "2026-12-23" };
    const again = (row) => restoreDraft(serializeDraft({ save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: null, invoice_no: "", invoice_date: "2026-12-22", from_bill: null, rows: [row] }), lists).rows[0];
    const [, eraser, box, five] = sold;
    const rates = (said, ...picks) => {
      const [line] = addLineRow(lists.index, [], said, "1");
      const steps = (keep) => picks.reduce((rows, pick) => [...rows, keep(pick === null ? markRowOnce(rows.at(-1), "Loose") : pickRowItem(rows.at(-1), pick))], [keep(line)]).map(({ unit_price }) => unit_price);
      expect(steps(again)).toEqual(steps((row) => row));
      return steps((row) => row);
    };
    expect(rates("10 natraj 621", eraser, box, eraser)).toEqual([2.76, 6.12, 50, 6.12]);
    expect(rates("10 natraj 621 rate 3", eraser, box, item)).toEqual([3, 3, 3, 3]);
    // Also with an item in between that was for this bill only.
    expect(rates("10 natraj 621", null, eraser)).toEqual([2.76, null, 6.12]);
    // "Piece" was the first one's unit, not a word of its name. A box has no price of a piece.
    expect(rates("10 natraj 621 3 rupaye piece", box, eraser)).toEqual([3, null, 3]);
    // One name has to account for all of it, and a 5 that was unclear at first may be the price, whatever was picked by mistake.
    expect(rates("10 natraj 621 5", item, five, item, eraser)).toEqual([null, null, null, null, null]);
    expect(rates("10 apsara pencil 5", box, five, box)).toEqual([null, null, 7, null]);
    // Before a line has an item its name is only what was said.
    expect(rates("10 zed 77", eraser)).toEqual([null, null]);
  });

  test("said without a usable amount stays empty too, and a line nobody touched gets its saved rate", () => {
    const [said] = addLineRow(buildIndex([item, other]), [], "10 natraj 621 rate ₹0", "1");
    expect(said).toMatchObject({ item_id: 5, unit_price: null });
    expect(reload(said)).toMatchObject({ item_id: 5, unit_price: null });
    // From an older draft, or an item that had no rate yet.
    expect(reload({ ...base, unit_price: null, rate_from: null })).toMatchObject({ unit_price: 2.76, rate_from: "saved" });
  });
});

test("a corrected copy keeps the old bill's unit and rate after a refresh", () => {
  const item = { id: 5, name: "Natraj 621", unit: "pc", sell_price: 2.76 };
  const fromBill = normalizeFromBill({
    id: 7, invoice_no: null, cancelled_at: "2026-12-23T00:00:00Z", customer_id: 1, invoice_date: "2026-12-20",
    lines: [{ item_id: 5, name: "Natraj 621", qty: 2, unit: "box", unit_price: 27, heard: "2 natraj 621" }],
  });
  const draft = createDraft({ defaultDate: "2026-12-23", saveKey: "550e8400-e29b-41d4-a716-446655440000", fromBill, makeKey: () => "1" });
  const restored = restoreDraft(serializeDraft(draft), { itemsById: new Map([[5, item]]), index: buildIndex([item]), customersById: new Map(), defaultDate: "2026-12-23" });
  expect(restored.rows[0]).toMatchObject({ qty: 2, unit: "box", unit_price: 27, rate_from: "said" });
});

describe("speech that is not settled yet", () => {
  const empty = { save_key: "550e8400-e29b-41d4-a716-446655440000", customer_id: null, invoice_no: "", invoice_date: "2026-12-24", from_bill: null, rows: [] };
  const reload = (draft) => {
    let n = 0;
    return restoreDraft(serializeDraft(draft), { itemsById: new Map(), index: buildIndex([]), customersById: new Map(), defaultDate: "2026-12-24", makeKey: () => `new-${(n += 1)}` });
  };

  test("words that did not become a line, and a customer still being asked about, survive a reload", () => {
    const draft = { ...empty, heard: [{ key: "h1", text: "haan bolo" }], heard_customer: { name: "Gupta", after: ["r1", "r2"] } };
    expect(isDraftEmpty(draft)).toBe(false);
    expect(reload(draft)).toMatchObject({ heard: [{ key: "h1", text: "haan bolo" }], heard_customer: { name: "Gupta", after: ["r1", "r2"] } });
  });

  test("an older draft kept a line count with the customer question, which becomes the lines themselves", () => {
    const rows = ["r1", "r2", "r3"].map((key) => ({ key, heard: "Pen", name: "Pen", qty: 1, unit: "pc", unit_price: 5, rate_from: "said", item_id: null, status: "once", choices: [] }));
    expect(reload({ ...empty, rows, heard_customer: { name: "Gupta", at: 2 } }).heard_customer).toEqual({ name: "Gupta", after: ["r1", "r2"] });
    expect(reload({ ...empty, rows, heard_customer: { name: "Gupta", after: "x" } }).heard_customer).toEqual({ name: "Gupta", after: [] });
  });

  test("recordings that were not written yet leave a note, because the audio is gone", () => {
    const draft = { ...empty, unwritten: 2 };
    expect(isDraftEmpty(draft)).toBe(false);
    expect(reload(draft).heard).toEqual([{ key: "new-1", lost: 2 }]);
    // The note itself lasts through another reload.
    expect(reload({ ...empty, heard: [{ key: "h1", lost: 2 }] }).heard).toEqual([{ key: "h1", lost: 2 }]);
  });

  test("an older draft, or one that was damaged, has none", () => {
    expect(reload(empty)).toEqual(empty);
    expect(reload({ ...empty, heard: [null, { key: "a" }, { text: "no key" }], heard_customer: { name: 5 }, unwritten: "x" })).toEqual({ ...empty, heard: [{ key: "new-1", text: "no key" }] });
    expect(isDraftEmpty(empty)).toBe(true);
    expect(isDraftEmpty({ ...empty, heard: [], heard_customer: null, unwritten: 0 })).toBe(true);
  });
});
