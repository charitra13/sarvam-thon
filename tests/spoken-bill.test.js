import { describe, expect, test } from "bun:test";
import { buildIndex } from "../lib/catalog.js";
import { chooseCustomer, editRowRate, markCustomer } from "../lib/draft.js";
import { activeAsk, hearClip, lookAt, skipClip, stillStands, undoSpoken } from "../lib/spoken-bill.js";

const items = [
  { id: 1, name: "NATRAJ 621 PENCIL", unit: "pc", sell_price: 5 },
  { id: 2, name: "DOMS RECIT ERASER", unit: "pc", sell_price: 3 },
  { id: 3, name: "DOMS DUST FREE ERASER", unit: "pc", sell_price: 4 },
];
const customers = [{ id: 7, name: "Verma Book Depot" }, { id: 8, name: "Gupta Stationers" }, { id: 9, name: "Gupta Traders" }];
const index = buildIndex(items);
const EMPTY = { customer_id: null, rows: [] };

// What someone who starts to speak now sees on the screen.
const seen = (draft, where) => ({ about: lookAt(draft, activeAsk(draft, { customers, ...where })) });
const hear = (draft, clip, text, { behind = [], ...more } = {}) => hearClip(draft, clip, text, behind, {
  index, customers, makeKey: () => "late", isPicking: () => false, isTyping: () => false, ...more,
});

// Says each clip once the one before it is on the bill, and gives back the bill and what the last one did.
function say(draft, ...clips) {
  let changes = [];
  let n = 0;
  const start = draft.rows.length ? "later" : "k";
  for (const text of clips) {
    ({ draft, changes } = hear(draft, seen(draft), text, { makeKey: () => `${start}${(n += 1)}` }));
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

// Says a clip about the bill as it was, on the bill as it is by the time the words come back.
const late = (then, now, text, more) => hear(now, seen(then), text, more);

describe("words that come back late", () => {
  const pencils = say(EMPTY, "das natraj 621 pencil").draft;
  const heard = (text) => [{ key: "late", text }];
  const edit = (draft, more) => ({ ...draft, rows: draft.rows.map((row, i) => (i === 0 ? { ...row, ...more } : row)) });

  test("correct the line they were said about, not one added since", () => {
    const now = say(pencils, "pachas natraj 621 pencil").draft;
    expect(qtys(late(pencils, now, "nahi do sau").draft)).toEqual([200, 50]);
    expect(late(pencils, now, "nahi do sau").changes).toMatchObject([{ type: "qty", n: 1, qty: 200 }]);
    expect(late(pencils, now, "rate teen rupaye").draft.rows.map((row) => row.unit_price)).toEqual([3, 5]);
    expect(qtys(late(pencils, now, "hata do").draft)).toEqual([50]);
    expect(late(pencils, now, "hata do").changes).toMatchObject([{ type: "remove", n: 1 }]);
  });

  test("go to the heard list when that line was changed by hand, removed, or is being typed in or searched", () => {
    const typed = edit(pencils, { qty: 35 });
    for (const text of ["nahi do sau", "rate teen rupaye", "hata do"]) {
      expect(late(pencils, typed, text).draft).toEqual({ ...typed, heard: heard(text) });
      expect(late(pencils, pencils, text, { isPicking: (key) => key === "k1" }).draft).toEqual({ ...pencils, heard: heard(text) });
      expect(late(pencils, EMPTY, text).draft).toEqual({ ...EMPTY, heard: heard(text) });
      expect(late(pencils, pencils, text, { isTyping: (key) => key === "k1" }).draft).toEqual({ ...pencils, heard: heard(text) });
    }
  });

  test("answer the question that was on the screen, even when another one is by now", () => {
    const one = say(EMPTY, "sau doms eraser").draft;
    const two = say(one, "das doms eraser").draft;
    expect(late(one, two, "pehla").draft.rows.map((row) => row.status)).toEqual(["sure", "ask"]);
    // A quantity typed since doesn't matter.
    expect(late(one, edit(two, { qty: 35 }), "pehla").draft.rows[0]).toMatchObject({ status: "sure", qty: 35 });
  });

  test("answer nothing when there was no question yet, or it is settled or searched by hand by now", () => {
    const asked = say(EMPTY, "sau doms eraser").draft;
    expect(late(EMPTY, asked, "pehla").draft).toEqual({ ...asked, heard: heard("pehla") });
    const answered = say(asked, "doosra").draft;
    expect(late(asked, answered, "pehla").draft).toEqual({ ...answered, heard: heard("pehla") });
    expect(late(asked, asked, "pehla", { isPicking: (key) => key === "k1" }).draft).toEqual({ ...asked, heard: heard("pehla") });
  });

  test("answer the customer that was asked about, not one said since", () => {
    const gupta = say(EMPTY, "party Gupta").draft;
    expect(late(gupta, gupta, "pehla").draft.customer_id).toBe(8);
    const again = say(gupta, "party Gupta").draft;
    expect(late(gupta, again, "pehla").draft).toEqual({ ...again, heard: heard("pehla") });
  });
});

describe("a clip spoken before the one ahead of it came back", () => {
  const pencil = say(EMPTY, "das natraj 621 pencil").draft;
  const two = say(pencil, "sau natraj 621 pencil").draft;
  // Says both on the same bill, and gives back its quantities and what was only heard.
  const both = (draft, first, second, change = (now) => now) => {
    const [ahead, behind] = [seen(draft), seen(change(draft))];
    const now = hear(change(draft), ahead, first, { behind: [behind] }).draft;
    const { rows, heard = [] } = hear(now, behind, second, { makeKey: () => "later" }).draft;
    return [rows.map((row) => row.qty), heard.map((entry) => entry.text)];
  };

  test("is about the line that one leaves last", () => {
    expect(both(pencil, "sau natraj 621 pencil", "nahi do sau")).toEqual([[10, 200], []]);
    expect(both(pencil, "pachas natraj 621 pencil", "hata do")).toEqual([[10], []]);
    expect(both(two, "hata do", "nahi do sau")).toEqual([[200], []]);
    expect(both(pencil, "nahi pachas", "nahi do sau")).toEqual([[200], []]);
    expect(both(pencil, "party Verma Book Depot", "nahi do sau")).toEqual([[200], []]);
  });

  test("is only heard when that one was not clear, said nothing, or was discarded", () => {
    expect(both(pencil, "haan bolo bhaiya", "nahi do sau")).toEqual([[10], ["haan bolo bhaiya", "nahi do sau"]]);
    expect(both(pencil, "", "nahi do sau")).toEqual([[10], ["nahi do sau"]]);
    const behind = seen(pencil);
    skipClip([behind]);
    expect(hear(pencil, behind, "nahi do sau").changes).toEqual([{ type: "heard" }]);
  });

  test("is only heard when a line was typed between the two, or the line above was changed by hand", () => {
    const typed = (draft) => say(draft, "bees natraj 621 pencil").draft;
    expect(both(pencil, "sau natraj 621 pencil", "nahi do sau", typed)).toEqual([[10, 20, 100], ["nahi do sau"]]);

    const [ahead, behind] = [seen(two), seen(two)];
    const changed = { ...two, rows: [{ ...two.rows[0], qty: 37 }, two.rows[1]] };
    const now = hear(changed, ahead, "hata do", { behind: [behind] }).draft;
    expect(hear(now, behind, "nahi do sau").draft).toMatchObject({ rows: [{ qty: 37 }], heard: [{ text: "nahi do sau" }] });
  });
});

describe("which line is the last one, when something before it was not clear", () => {
  const unclear = "haan bolo bhaiya, sau natraj 621 pencil";
  const pencil = say(EMPTY, "das natraj 621 pencil").draft;
  const typed = (draft) => say(draft, "bees natraj 621 pencil").draft;
  // Starts every clip on the bill as it is after the changes before it, then lets each one come back in turn.
  const inTurn = (draft, ...steps) => {
    const clips = [];
    for (const step of steps) {
      if (typeof step === "function") draft = step(draft);
      else clips.push({ ...seen(draft), text: step });
    }
    clips.forEach((clip, i) => {
      const behind = clips.slice(i + 1);
      if (clip.text === null) skipClip(behind);
      else ({ draft } = hear(draft, clip, clip.text, { behind, makeKey: () => `v${i}` }));
    });
    return [draft.rows.map((row) => row.qty), (draft.heard ?? []).map((entry) => entry.text).filter((text) => text !== "bolo bhaiya")];
  };

  test("is not known after a line typed by hand, also when the clip before had unclear words and a line", () => {
    expect(inTurn(pencil, unclear, typed, "hata do")).toEqual([[10, 20, 100], ["hata do"]]);
    expect(inTurn(pencil, null, "sau natraj 621 pencil", typed, "hata do")).toEqual([[10, 20, 100], ["hata do"]]);
    expect(inTurn(EMPTY, unclear, typed, "hata do")).toEqual([[20, 100], ["hata do"]]);
    expect(inTurn(EMPTY, "sau natraj 621 pencil", typed, "nahi do sau")).toEqual([[20, 100], ["nahi do sau"]]);
    // Two lines typed, one after each clip.
    const again = (draft) => ({ ...draft, rows: [...draft.rows, { ...draft.rows[0], key: "again", qty: 30 }] });
    expect(inTurn(pencil, "sau natraj 621 pencil", typed, "pachas natraj 621 pencil", again, "hata do")).toEqual([[10, 20, 30, 100, 50], ["hata do"]]);
  });

  test("is not known after a clip that was discarded while the line ahead of it was still on its way", () => {
    const [line, , correction] = [seen(pencil), seen(pencil), seen(pencil)];
    skipClip([correction]);
    const now = hear(pencil, line, "sau natraj 621 pencil", { behind: [correction] }).draft;
    expect(hear(now, correction, "nahi do sau", { makeKey: () => "h" }).draft).toMatchObject({ rows: [{ qty: 10 }, { qty: 100 }], heard: [{ text: "nahi do sau" }] });
  });

  test("is not known when a line was typed before the correction and after an unclear clip had come back", () => {
    const line = seen(pencil);
    skipClip([line]);
    const now = typed(pencil);
    const correction = seen(now);
    const { draft } = hear(now, line, "sau natraj 621 pencil", { behind: [correction] });
    expect(hear(draft, correction, "nahi do sau", { makeKey: () => "h" }).draft).toMatchObject({ rows: [{ qty: 10 }, { qty: 20 }, { qty: 100 }], heard: [{ text: "nahi do sau" }] });
  });

  test("is the line said after them when nothing was typed", () => {
    expect(inTurn(EMPTY, "sau natraj 621 pencil", "hata do")).toEqual([[], []]);
    expect(inTurn(EMPTY, unclear, "hata do")).toEqual([[], []]);
    expect(inTurn(pencil, unclear, "hata do")).toEqual([[10], []]);
    expect(inTurn(pencil, null, "sau natraj 621 pencil", "nahi do sau")).toEqual([[10, 200], []]);
    expect(inTurn(pencil, "sau natraj 621 pencil", typed, "pachas natraj 621 pencil", "hata do")).toEqual([[10, 20, 100], []]);
  });
});

describe("a customer chosen by hand while a spoken one is on its way", () => {
  test("stays, and the spoken one becomes a question; the line said with it is added", () => {
    const now = chooseCustomer(EMPTY, customers[1], undefined);
    const { draft, changes } = late(EMPTY, now, "party Verma Book Depot, sau natraj 621 pencil");
    expect(draft).toMatchObject({ customer_id: 8, heard_customer: { name: "Verma Book Depot" }, rows: [{ qty: 100 }] });
    expect(changes).toMatchObject([{ type: "ask_customer", byHand: true }, { type: "line" }]);
    // The one who clearly fits is offered, and "pehla" takes them.
    expect(activeAsk({ ...draft, rows: [] }, { customers }).choices).toEqual([customers[0]]);
    expect(say({ ...draft, rows: [] }, "pehla").draft.customer_id).toBe(7);
  });

  test("counts from the first letter typed in the search, and choosing the same one again counts too", () => {
    expect(late(EMPTY, markCustomer(EMPTY), "party Verma Book Depot").draft).toMatchObject({ customer_id: null, heard_customer: { name: "Verma Book Depot" } });
    const verma = say(EMPTY, "party Verma Book Depot").draft;
    expect(late(verma, chooseCustomer(verma, customers[0], null), "party Gupta Traders").draft).toMatchObject({ customer_id: 7, heard_customer: { name: "Gupta Traders" } });
  });

  test("is not taken away by an answer to the question that was open before", () => {
    const asked = say(EMPTY, "party Gupta").draft;
    const clip = seen(asked);
    // The search was only opened, or somebody was chosen in it.
    for (const later of [markCustomer(asked), chooseCustomer(asked, customers[0], undefined), chooseCustomer(asked, customers[0], asked.heard_customer)]) {
      const { draft, changes } = hear(later, clip, "pehla");
      expect(draft.customer_id).toBe(later.customer_id);
      expect(draft.heard).toEqual([{ key: "late", text: "pehla" }]);
      expect(changes).toEqual([{ type: "heard" }]);
    }
    expect(hear(asked, clip, "pehla").draft.customer_id).toBe(8);
    // An answer said after the search was opened is about what is on the screen then.
    const searched = markCustomer(asked);
    expect(hear(searched, seen(searched), "doosra").draft.customer_id).toBe(9);
  });

  test("who is the one that was said needs no question", () => {
    expect(late(EMPTY, chooseCustomer(EMPTY, customers[0], undefined), "party Verma Book Depot").draft).toMatchObject({ customer_id: 7, heard_customer: null });
  });

  test("before that recording began gives way to it", () => {
    expect(say(chooseCustomer(EMPTY, customers[1], undefined), "party Verma Book Depot").draft).toMatchObject({ customer_id: 7, heard_customer: null });
  });

  test("does not answer a question that came up after they started to add them", () => {
    const asked = say(EMPTY, "party Gupta").draft;
    expect(chooseCustomer(asked, customers[0], undefined)).toMatchObject({ customer_id: 7, heard_customer: { name: "Gupta" } });
    expect(chooseCustomer(asked, customers[0], asked.heard_customer)).toMatchObject({ customer_id: 7, heard_customer: null });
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

describe("once the item or unit of a line has changed", () => {
  const eraser = { item_id: 2, name: "DOMS RECIT ERASER", unit: "pc" };
  const swap = (draft, more) => ({ ...draft, rows: [{ ...draft.rows[0], ...more }] });

  test("undo doesn't bring back a rate or quantity that belonged to the other one", () => {
    const rate = say(EMPTY, "sau natraj 621 pencil", "rate chaar rupaye");
    expect(undoSpoken(rate.draft, rate.changes[0]).rows[0]).toMatchObject({ unit_price: 5, rate_from: "saved" });
    expect(undoSpoken(swap(rate.draft, eraser), rate.changes[0])).toBeNull();
    expect(undoSpoken(swap(rate.draft, { unit: "box" }), rate.changes[0])).toBeNull();
    // Only said again, the saved 5 is a said 5. A 6 typed after that is not the saved rate.
    const same = say(EMPTY, "sau natraj 621 pencil", "rate paanch rupaye");
    expect(undoSpoken(same.draft, same.changes[0]).rows[0]).toMatchObject({ unit_price: 5, rate_from: "saved" });
    expect(undoSpoken({ ...same.draft, rows: [editRowRate(same.draft.rows[0], "6")] }, same.changes[0])).toBeNull();
    const qty = say(EMPTY, "sau natraj 621 pencil", "nahi do sau");
    expect(undoSpoken(swap(qty.draft, eraser), qty.changes[0])).toBeNull();
    const answer = say(EMPTY, "sau doms eraser", "pehla");
    expect(undoSpoken(swap(answer.draft, { unit: "box" }), answer.changes[0])).toBeNull();
  });

  test("the message about it no longer stands", () => {
    const { draft, changes } = say(EMPTY, "sau natraj 621 pencil", "rate chaar rupaye");
    expect(stillStands(draft, changes[0])).toBe(true);
    expect(stillStands(swap(draft, eraser), changes[0])).toBe(false);
  });
});

test("the message about a customer stands until another one is chosen", () => {
  const { draft, changes } = say(EMPTY, "party Verma Book Depot");
  expect(stillStands(draft, changes[0])).toBe(true);
  expect(stillStands({ ...draft, customer_id: 9 }, changes[0])).toBe(false);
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

  test("undone, keeps a rate typed since, also when it is the saved one", () => {
    const asked = say(EMPTY, "sau doms eraser").draft;
    const [first, second] = asked.rows[0].choices;
    const { draft, changes: [done] } = say(asked, "pehla");
    expect(draft.rows[0]).toMatchObject({ item_id: first.id, unit_price: first.sell_price, rate_from: "saved" });
    for (const typed of [first.sell_price, 61]) {
      const now = { ...draft, rows: [editRowRate(draft.rows[0], String(typed))] };
      const undone = undoSpoken(now, done);
      expect(undone.rows[0]).toMatchObject({ item_id: null, status: "ask", unit_price: typed, rate_from: "said" });
      expect(say(undone, "doosra").draft.rows[0]).toMatchObject({ item_id: second.id, unit_price: typed, rate_from: "said" });
    }
    // Typed and then emptied by hand stays empty. Not touched, it goes with the choice.
    const emptied = { ...draft, rows: [editRowRate(draft.rows[0], "")] };
    expect(undoSpoken(emptied, done).rows[0]).toMatchObject({ unit_price: null, rate_from: null, rate_emptied: true });
    expect(undoSpoken(draft, done).rows[0]).toMatchObject({ unit_price: null, rate_from: null });
    expect(say(undoSpoken(draft, done), "doosra").draft.rows[0]).toMatchObject({ unit_price: second.sell_price, rate_from: "saved" });
  });

  test("with a number past the choices goes to the heard list", () => {
    const { draft, changes } = say(EMPTY, "sau doms eraser", "teesra");
    expect(draft.rows[0].status).toBe("ask");
    expect(draft.heard).toMatchObject([{ text: "teesra" }]);
    expect(changes).toEqual([{ type: "heard" }]);
  });

  test("goes to the question the screen points to, not to one being searched by hand", () => {
    const { draft } = say(EMPTY, "sau doms eraser", "das doms eraser");
    const answer = (where) => hear(draft, seen(draft, where), "pehla", { isPicking: (key) => key === where.pickerKey }).draft.rows.map((row) => row.status);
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
    expect(draft).toMatchObject({ customer_id: 7, heard_customer: { name: "Gupta", after: [] } });
    expect(changes).toMatchObject([{ type: "ask_customer", name: "Gupta" }]);

    const asked = activeAsk(draft, { customers });
    expect(asked.choices).toHaveLength(2);
    const picked = say(draft, "doosra");
    expect(picked.draft).toMatchObject({ customer_id: asked.choices[1].id, heard_customer: null });
    expect(picked.changes).toEqual([{ type: "customer", customer: asked.choices[1] }]);
  });

  test("that nobody has yet is asked about too, and never added", () => {
    const { draft, changes } = say(EMPTY, "party Zenith");
    expect(draft).toMatchObject({ customer_id: null, heard_customer: { name: "Zenith" } });
    expect(changes).toMatchObject([{ type: "ask_customer", name: "Zenith" }]);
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

  test("is still older than a line added after it when lines before it are gone", () => {
    const asked = say(EMPTY, "sau natraj 621 pencil", "party Gupta").draft;
    expect(asked.heard_customer).toEqual({ name: "Gupta", after: ["k1"] });
    const { draft } = late(EMPTY, { ...asked, rows: [] }, "das doms eraser");
    expect(activeAsk(draft, { customers })).toMatchObject({ row: { key: "late" } });
    expect(say(draft, "doosra").draft).toMatchObject({ customer_id: null, rows: [{ status: "sure" }] });
  });

  describe("chosen for a name with more words after it", () => {
    const heard = (draft) => (draft.heard ?? []).map(({ text }) => text);
    const kajal = say(EMPTY, "party Verma Book Depot kajal white").draft;

    test("leaves those words in the heard list, by tap and by voice", () => {
      expect(kajal).toMatchObject({ customer_id: null, heard_customer: { name: "Verma Book Depot kajal white" } });
      const tapped = chooseCustomer(kajal, customers[0], kajal.heard_customer);
      expect(tapped).toMatchObject({ customer_id: 7, heard_customer: null, heard: [{ text: "kajal white" }] });
      expect(tapped.heard[0].key).toBeTruthy();
      const { draft, changes } = say(kajal, "pehla");
      expect([draft.customer_id, heard(draft)]).toEqual([7, ["kajal white"]]);
      expect(changes).toEqual([{ type: "customer", customer: customers[0] }, { type: "heard" }]);
      // Said again as a clear name, and with words that were already there.
      expect(heard(say({ ...kajal, heard: [{ key: "h", text: "haan bolo" }] }, "party Verma Book Depot").draft)).toEqual(["haan bolo", "kajal white"]);
    });

    test("leaves nothing when they are the name, the town, or only polite", () => {
      const sharma = { id: 11, name: "Sharma Paper House", address: "Belwa Bazar" };
      for (const [name, customer, left] of [
        ["Verma", customers[0], []], ["Verma Book Depot ji", customers[0], []], ["Verma bhai", customers[0], []], ["Verma Depot", customers[0], []], ["Geeta", customers[0], []],
        ["Sharma Paper House Belwa", sharma, []], ["Sharma Belwa Bazar", sharma, []], ["S.K. Traders", { id: 12, name: "SK Traders Gonda" }, []], ["Gyan Deep Books", { id: 13, name: "Gyandeep Books" }, []],
        // Everything from the first word that isn't theirs, also when a later one is.
        ["वर्मा बुथ डिपो", customers[0], ["बुथ डिपो"]], ["Verma file depot", customers[0], ["file depot"]], ["Verma drawing depot", customers[0], ["drawing depot"]], ["Verma Book Depot book", customers[0], ["book"]],
        ["Verma chart paper", { id: 14, name: "Verma General Paper House" }, ["chart paper"]], ["Verma photo paper", { id: 14, name: "Verma General Paper House" }, ["photo paper"]], ["Verma Paper House", { id: 14, name: "Verma General Paper House" }, []],
        ["Verma drawing book", customers[0], ["drawing book"]], ["Sharma Paper House kajal white paper", sharma, ["kajal white paper"]], ["Sharma kajal white paper", sharma, ["kajal white paper"]], ["Verma Book Depot kajal and white", customers[0], ["kajal and white"]],
        // Also when the town comes later, and the town's words in any order are theirs.
        ["Verma Book Depot file rampur", { ...customers[0], address: "Near Old Post Office, Civil Lines, Rampur" }, ["file rampur"]], ["Verma file rampur", { ...customers[0], address: "Rampur" }, ["file rampur"]],
        ["Verma Book Depot Rampur Civil Lines", { ...customers[0], address: "Near Old Post Office, Civil Lines, Rampur" }, []], ["Verma Book Depot Rampur kajal white", { ...customers[0], address: "Rampur" }, ["kajal white"]], ["Verma Rampur Book Depot", { ...customers[0], address: "Rampur" }, []],
        // Someone else than was heard: only the first word is surely the name.
        ["Geeta kajal white", customers[0], ["kajal white"]],
      ]) {
        const asked = { ...EMPTY, heard_customer: { name, after: [] } };
        expect([name, heard(chooseCustomer(asked, customer, asked.heard_customer))]).toEqual([name, left]);
      }
      // Chosen for no question, or before this one came up.
      expect(heard(chooseCustomer(kajal, customers[0], undefined))).toEqual([]);
    });
  });

  test("that is not clear either takes the place of an open question, whose other words are kept", () => {
    const heard = (...clips) => (say(EMPTY, ...clips).draft.heard ?? []).map(({ text }) => text);
    const { draft, changes } = say(EMPTY, "party Verma Book Depot kajal white", "party Gupta");
    expect(draft).toMatchObject({ customer_id: null, heard_customer: { name: "Gupta" }, heard: [{ text: "kajal white" }] });
    expect(changes.map(({ type }) => type)).toEqual(["ask_customer", "heard"]);
    expect(say(draft, "pehla").draft).toMatchObject({ customer_id: 8, heard: [{ text: "kajal white" }] });
    // Whichever of those offered has most of the words, and all of them when nobody was offered.
    expect(heard("party Gupta stamp pad", "party Verma Kumar")).toEqual(["stamp pad"]);
    expect(heard("party Zenith", "party Gupta")).toEqual(["Zenith"]);
    expect(heard("party Gupta", "party Gupta")).toEqual([]);
    // Three in one clip: every entry has a key of its own.
    const many = say(EMPTY, "party Zenith, party Yellow Mart, party Gupta").draft.heard;
    expect(many.map(({ text }) => text)).toEqual(["Zenith", "Yellow Mart"]);
    expect(new Set(many.map(({ key }) => key)).size).toBe(2);
  });

  test("and a first line said in one breath do both", () => {
    const { draft, changes } = say(EMPTY, "party Verma Book Depot, sau natraj 621 pencil");
    expect(draft.customer_id).toBe(7);
    expect(qtys(draft)).toEqual([100]);
    expect(changes.map((change) => change.type)).toEqual(["customer", "line"]);
  });
});
