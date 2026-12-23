import { describe, expect, test } from "bun:test";
import { buildIndex } from "../lib/catalog.js";
import { activeAsk, hearClip, undoSpoken } from "../lib/spoken-bill.js";

const items = [
  { id: 1, name: "NATRAJ 621 PENCIL", unit: "pc", sell_price: 5 },
  { id: 2, name: "DOMS RECIT ERASER", unit: "pc", sell_price: 3 },
  { id: 3, name: "DOMS DUST FREE ERASER", unit: "pc", sell_price: 4 },
];
const customers = [{ id: 7, name: "Verma Book Depot" }, { id: 8, name: "Gupta Stationers" }, { id: 9, name: "Gupta Traders" }];
const index = buildIndex(items);
const EMPTY = { customer_id: null, rows: [] };

// Says each clip in turn, and gives back the bill and what the last one did.
function say(draft, ...clips) {
  let changes = [];
  let n = 0;
  const start = draft.rows.length ? "later" : "k";
  for (const text of clips) {
    ({ draft, changes } = hearClip(draft, text, { index, customers, makeKey: () => `${start}${(n += 1)}` }));
  }
  return { draft, changes };
}

describe("a spoken clip", () => {
  test("becomes a bill line", () => {
    const { draft, changes } = say(EMPTY, "sau natraj 621 pencil");
    expect(draft.rows).toMatchObject([{ key: "k1", heard: "sau natraj 621 pencil", qty: 100, item_id: 1, unit_price: 5 }]);
    expect(changes).toMatchObject([{ type: "line", row: { key: "k1", qty: 100 } }]);
  });

  test("that is not clear goes to the heard list, and nothing else changes", () => {
    const { draft, changes } = say(EMPTY, "haan bolo bhaiya kya chahiye");
    expect(draft).toEqual({ ...EMPTY, heard: [{ key: "k1", text: "haan bolo bhaiya kya chahiye" }] });
    expect(changes).toEqual([{ type: "heard" }]);
  });

  test("with no words does nothing", () => {
    expect(say(EMPTY, " ")).toEqual({ draft: EMPTY, changes: [] });
  });

  test("can end the bill", () => {
    expect(say(EMPTY, "bill poora").changes).toEqual([{ type: "finish" }]);
  });
});

const qtys = (draft) => draft.rows.map((row) => row.qty);

describe("a spoken correction", () => {
  test("changes the last line's quantity or rate, and says which line", () => {
    const { draft, changes } = say(EMPTY, "das natraj 621 pencil", "sau natraj 621 pencil", "nahi, do sau");
    expect(qtys(draft)).toEqual([10, 200]);
    expect(changes).toMatchObject([{ type: "qty", n: 2, qty: 200 }]);

    const rate = say(draft, "rate teen rupaye");
    expect(rate.draft.rows[1]).toMatchObject({ qty: 200, unit_price: 3, rate_from: "said" });
    expect(rate.changes).toMatchObject([{ type: "rate", n: 2, unit_price: 3 }]);
  });

  test("removes the last line and says what it was", () => {
    const { draft, changes } = say(EMPTY, "das natraj 621 pencil", "sau natraj 621 pencil", "hata do");
    expect(qtys(draft)).toEqual([10]);
    expect(changes).toMatchObject([{ type: "remove", n: 2, row: { name: "NATRAJ 621 PENCIL", qty: 100 } }]);
  });

  test("with a number too big to be one goes to the heard list", () => {
    const { draft, changes } = say(EMPTY, "das natraj 621 pencil", "nahi, 9999999999");
    expect(qtys(draft)).toEqual([10]);
    expect(changes).toEqual([{ type: "heard" }]);
  });
});

describe("undo", () => {
  test("takes back only that change, even with lines added since", () => {
    const changed = say(EMPTY, "sau natraj 621 pencil", "nahi, do sau");
    const later = say(changed.draft, "das natraj 621 pencil").draft;
    const typedRate = { ...later, rows: later.rows.map((row, i) => (i === 0 ? { ...row, unit_price: 6, rate_from: "said" } : row)) };
    const undone = undoSpoken(typedRate, changed.changes[0]);
    expect(qtys(undone)).toEqual([100, 10]);
    expect(undone.rows[0].unit_price).toBe(6);
  });

  test("brings a removed line back where it was", () => {
    const removed = say(EMPTY, "das natraj 621 pencil", "sau natraj 621 pencil", "hata do");
    const later = say(removed.draft, "pachas natraj 621 pencil").draft;
    expect(qtys(undoSpoken(later, removed.changes[0]))).toEqual([10, 100, 50]);
    // The line above it is gone too by now.
    expect(qtys(undoSpoken({ ...later, rows: later.rows.slice(1) }, removed.changes[0]))).toEqual([100, 50]);
  });

  test("does nothing once the same thing was changed again, or the line is gone", () => {
    const { draft, changes } = say(EMPTY, "sau natraj 621 pencil", "nahi, do sau");
    const again = { ...draft, rows: [{ ...draft.rows[0], qty: 250 }] };
    expect(undoSpoken(again, changes[0])).toBeNull();
    expect(undoSpoken({ ...draft, rows: [] }, changes[0])).toBeNull();
  });
});

describe("a spoken answer", () => {
  test("picks that choice for the newest question, and remembers a person picked it", () => {
    const { draft, changes } = say(EMPTY, "sau doms eraser", "das natraj 621 pencil", "doosra");
    const [asked] = say(EMPTY, "sau doms eraser").draft.rows;
    expect(asked.status).toBe("ask");
    expect(draft.rows[0]).toMatchObject({ status: "sure", item_id: asked.choices[1].id, picked: true, qty: 100 });
    expect(changes).toMatchObject([{ type: "answer", n: 1, name: asked.choices[1].name }]);
  });

  test("can be undone, which asks again and keeps a rate typed since", () => {
    const { draft, changes } = say(EMPTY, "sau doms eraser", "pehla");
    const typed = { ...draft, rows: [{ ...draft.rows[0], unit_price: 9, rate_from: "said" }] };
    const [row] = undoSpoken(typed, changes[0]).rows;
    expect(row).toMatchObject({ status: "ask", item_id: null, qty: 100, unit_price: 9 });
    expect(row.picked).toBeUndefined();
    expect(row.choices.length).toBe(2);
    // Not once another item was picked by hand.
    expect(undoSpoken({ ...draft, rows: [{ ...draft.rows[0], item_id: 1 }] }, changes[0])).toBeNull();
  });

  test("with a number past the choices goes to the heard list", () => {
    const { draft, changes } = say(EMPTY, "sau doms eraser", "teesra");
    expect(draft.rows[0].status).toBe("ask");
    expect(draft.heard).toMatchObject([{ text: "teesra" }]);
    expect(changes).toEqual([{ type: "heard" }]);
  });

  test("goes to the question the screen points to, not to one being searched by hand", () => {
    const { draft } = say(EMPTY, "sau doms eraser", "das doms eraser");
    const answer = (where) => hearClip(draft, "pehla", { index, customers, makeKey: () => "x", ...where }).draft.rows.map((row) => row.status);
    expect(answer({})).toEqual(["ask", "sure"]);
    expect(answer({ guideKey: "k1" })).toEqual(["sure", "ask"]);
    expect(answer({ pickerKey: "k2" })).toEqual(["sure", "ask"]);
    expect(answer({ guideKey: "k1", pickerKey: "k1" })).toEqual(["ask", "ask"]);
  });
});

describe("a spoken customer", () => {
  test("is filled in when one clearly fits", () => {
    const { draft, changes } = say(EMPTY, "party Verma Book Depot");
    expect(draft.customer_id).toBe(7);
    expect(changes).toEqual([{ type: "customer", customer: customers[0] }]);
  });

  test("with close names asks, and the present customer stays until one is picked", () => {
    const { draft, changes } = say({ ...EMPTY, customer_id: 7 }, "party Gupta");
    expect(draft).toMatchObject({ customer_id: 7, heard_customer: { name: "Gupta", at: 0 } });
    expect(changes).toEqual([{ type: "ask_customer", name: "Gupta" }]);

    const asked = activeAsk(draft, { customers });
    expect(asked.choices).toHaveLength(2);
    const picked = say(draft, "doosra");
    expect(picked.draft).toMatchObject({ customer_id: asked.choices[1].id, heard_customer: null });
    expect(picked.changes).toEqual([{ type: "customer", customer: asked.choices[1] }]);
  });

  test("that nobody has yet is asked about too, and never added", () => {
    const { draft, changes } = say(EMPTY, "party Zenith");
    expect(draft).toMatchObject({ customer_id: null, heard_customer: { name: "Zenith" } });
    expect(changes).toEqual([{ type: "ask_customer", name: "Zenith" }]);
    // There is nothing to say "pehla" to.
    expect(activeAsk(draft, { customers })).toBeNull();
    expect(say(draft, "pehla").changes).toEqual([{ type: "heard" }]);
  });

  test("said again as a clear name settles the open question", () => {
    expect(say(EMPTY, "party Gupta", "party Gupta Traders").draft).toMatchObject({ customer_id: 9, heard_customer: null });
  });

  test("takes an answer only while it is the newest question, and last once the bill has ended", () => {
    const kind = (draft, more) => (activeAsk(draft, { customers, ...more })?.row ? "line" : "customer");
    expect(kind(say(EMPTY, "sau doms eraser", "party Gupta").draft)).toBe("customer");
    expect(kind(say(EMPTY, "sau doms eraser", "party Gupta", "das natraj 621 pencil").draft)).toBe("customer");
    expect(kind(say(EMPTY, "party Gupta", "sau doms eraser").draft)).toBe("line");
    expect(kind(say(EMPTY, "sau doms eraser", "party Gupta").draft, { guideKey: "" })).toBe("line");
    expect(kind(say(EMPTY, "sau natraj 621 pencil", "party Gupta").draft, { guideKey: "" })).toBe("customer");
  });

  test("and a first line said in one breath do both", () => {
    const { draft, changes } = say(EMPTY, "party Verma Book Depot, sau natraj 621 pencil");
    expect(draft.customer_id).toBe(7);
    expect(qtys(draft)).toEqual([100]);
    expect(changes.map((change) => change.type)).toEqual(["customer", "line"]);
  });
});
