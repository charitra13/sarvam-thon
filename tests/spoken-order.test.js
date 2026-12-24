// Replies come back in any order, and someone can change the bill by hand while they are on their way.
// This goes through every such order for every two recordings, with one hand change at every point, and an
// even sample of those for three. All 1,580,000 take minutes: ORDERS=0/8 to ORDERS=7/8 run an eighth each.
import { expect, test } from "bun:test";
import { buildIndex } from "../lib/catalog.js";
import { addLineRow, chooseCustomer, editRowQty, markCustomer, pickRowItem, removeRow } from "../lib/draft.js";
import { activeAsk, hearClip, lookAt, skipClip } from "../lib/spoken-bill.js";
import { createVoiceQueue } from "../lib/voice-queue.js";

const items = [
  { id: 1, name: "NATRAJ 621 PENCIL", unit: "pc", sell_price: 5 },
  { id: 2, name: "DOMS RECIT ERASER", unit: "pc", sell_price: 3 },
  { id: 3, name: "DOMS DUST FREE ERASER", unit: "pc", sell_price: 4 },
];
const customers = [{ id: 7, name: "Verma Book Depot" }, { id: 8, name: "Gupta Stationers" }, { id: 9, name: "Gupta Traders" }, { id: 10, name: "Sharma Store" }];
const index = buildIndex(items);
const START = { customer_id: null, rows: addLineRow(index, addLineRow(index, [], "das natraj 621 pencil", "a"), "bees doms recit eraser", "b") };

const SAID = {
  line: "sau natraj 621 pencil",
  question: "bees doms eraser",
  both: "bolo bhaiya, sau natraj 621 pencil", // words that are not clear, and a line
  answer: "pehla",
  qty: "nahi do sau",
  rate: "rate nau rupaye",
  remove: "hata do",
  customer: "party Verma Book Depot",
  finish: "bill poora",
  noise: "",
  failed: null, // was not written, and is discarded
};
const KINDS = Object.keys(SAID);

const HANDS = {
  none: () => null,
  "types a quantity": (bill) => bill.edit(bill.rows().at(-1), (row) => editRowQty(row, "37")),
  "types a quantity in the line above": (bill) => bill.edit(bill.rows().at(-2), (row) => editRowQty(row, "37")),
  "changes an item": (bill) => bill.edit(bill.rows().at(-1), (row) => pickRowItem(row, items[2])),
  "changes the item above": (bill) => bill.edit(bill.rows().at(-2), (row) => pickRowItem(row, items[2])),
  "removes the last line": (bill) => bill.drop(bill.rows().at(-1)),
  "removes the line above": (bill) => bill.drop(bill.rows().at(-2)),
  "adds a line": (bill) => bill.add(),
  "chooses a customer": (bill) => bill.choose(customers[3]),
  "opens the customer search": (bill) => bill.busy(),
  "opens a picker": (bill) => bill.search(bill.rows().at(-1)),
  "starts to type in a field": (bill) => bill.type(bill.rows().at(-1)),
};

// Every way three recordings can begin and be answered: "b0 b1 r1 b2 r0 r2" and so on.
function orders(count) {
  const found = [];
  const walk = (begun, answered, path) => {
    if (path.length === count * 2) return found.push(path);
    if (begun < count) walk(begun + 1, answered, [...path, ["begin", begun]]);
    for (let i = 0; i < begun; i++) if (!answered.includes(i)) walk(begun, [...answered, i], [...path, ["reply", i]]);
  };
  walk(0, [], []);
  return found;
}

// Plays one order, and gives back what went wrong. What someone meant is worked out here, from what they saw
// and had said so far, without asking the code under test.
async function play(kinds, order, at, hand) {
  let draft = START;
  const problems = [];
  let keys = 0;
  let picking = null;
  let typing = null;
  let byHand = null; // what was done by hand, and the recordings that began before it
  const clips = [];
  const ending = [];

  const bill = {
    rows: () => draft.rows,
    keep: (look) => { byHand = { look, early: [...clips] }; },
    line: (key) => draft.rows.find((row) => row.key === key),
    edit(row, next) {
      if (!row) return;
      draft = { ...draft, rows: draft.rows.map((now) => (now === row ? next(now) : now)) };
      // An answer is about the item, and may leave a typed quantity where it is.
      const isTyped = bill.line(row.key).item_id === row.item_id;
      bill.keep((clip) => (clip.kind === "answer" && isTyped ? bill.line(row.key)?.qty : JSON.stringify(bill.line(row.key))));
    },
    drop(row) {
      if (!row) return;
      draft = { ...draft, rows: removeRow(draft.rows, row.key) };
      bill.keep(() => Boolean(bill.line(row.key)));
    },
    add() {
      draft = { ...draft, rows: addLineRow(index, draft.rows, "pachas natraj 621 pencil", "typed") };
      bill.keep(() => JSON.stringify(bill.line("typed")));
    },
    choose(customer) {
      draft = chooseCustomer(draft, customer, draft.heard_customer);
      bill.keep(() => draft.customer_id);
    },
    busy() {
      draft = markCustomer(draft);
      bill.keep(() => draft.customer_id);
    },
    type(row) {
      if (!row) return;
      typing = row.key;
      bill.keep((clip) => clip.kind === "answer" || JSON.stringify(bill.line(row.key)));
    },
    search(row) {
      if (!row) return;
      picking = row.key;
      bill.keep(() => JSON.stringify(bill.line(row.key)));
    },
  };

  // A line that was said is the recording itself until it is on the bill.
  const keyOf = (line) => (line?.kind ? line.key ?? line : line);
  // The last line for someone who starts to speak now: what is on the screen, and then what they said that is
  // still on its way. Until it is known what a recording said, a correction after it is about that.
  function lastLine() {
    let lines = draft.rows.map(({ key }) => key);
    for (const clip of clips.filter((clip) => !clip.done)) {
      if (["line", "question", "both", "noise", "failed"].includes(clip.kind)) lines.push(clip);
      if (clip.kind === "remove") lines = lines.filter((line) => line !== keyOf(clip.target));
    }
    return lines.at(-1);
  }

  const queue = createVoiceQueue({
    send: () => new Promise((resolve, reject) => ending.push({ resolve, reject })),
    apply(clip, text, behind) {
      const before = draft;
      const isKept = byHand?.early.includes(clip) && byHand.look(clip);
      const { draft: after, changes } = hearClip(draft, clip, text, behind, {
        index, customers, makeKey: () => `v${(keys += 1)}`, isPicking: (key) => key === picking, isTyping: (key) => key === typing,
      });
      draft = after;
      clip.done = true;
      const wrong = (what) => problems.push(`${clip.kind} ${what}`);
      if (byHand?.early.includes(clip) && byHand.look(clip) !== isKept) wrong("changed what was done by hand after it was said");

      const heard = (after.heard ?? []).slice((before.heard ?? []).length).map((entry) => entry.text);
      const changed = before.rows.filter((row) => !after.rows.includes(row));
      const added = after.rows.filter((row) => !before.rows.some(({ key }) => key === row.key));
      if (clip.kind === "both") {
        if (heard[0] !== "bolo bhaiya" || added[0]?.heard !== "sau natraj 621 pencil" || changed.length) wrong("is not all there");
        clip.key = added[0]?.key;
        return;
      }
      if (heard.length) {
        if (heard[0] !== text) wrong("was heard as something else");
        if (changed.length || added.length || after.customer_id !== before.customer_id) wrong("was both heard and done");
        return;
      }
      const row = after.rows.find(({ key }) => key === changed[0]?.key);
      if (changed.length && !["answer", "qty", "rate", "remove"].includes(clip.kind)) wrong("changed a line");
      if (after.customer_id !== before.customer_id && !["answer", "customer"].includes(clip.kind)) wrong("changed the customer");
      if (clip.kind === "line" || clip.kind === "question") {
        if (added[0]?.heard !== text) wrong("is not on the bill");
        clip.key = added[0]?.key;
      } else if (clip.kind === "customer") {
        if (after.customer_id !== 7 && after.heard_customer?.name !== "Verma Book Depot") wrong("is not on the bill or asked about");
      } else if (clip.kind === "answer") {
        if (changed[0]?.key !== clip.asked || (clip.asked ? row.item_id : after.customer_id) !== clip.offered) wrong("went to another question");
      } else if (clip.kind === "finish") {
        if (changes[0]?.type !== "finish") wrong("did not end the bill");
      } else if (clip.kind !== "noise") {
        if (!changed.length) wrong("is nowhere");
        else if (changed.length > 1 || changed[0].key !== keyOf(clip.target)) wrong("went to another line");
        else if (clip.kind === "remove" ? row : clip.kind === "qty" ? row.qty !== 200 : row.unit_price !== 9) wrong("did something else");
      }
    },
    skipped(clip, behind) {
      clip.done = true;
      skipClip(behind);
    },
  });

  for (const [step, [what, i]] of order.entries()) {
    if (step === at) HANDS[hand](bill);
    if (what === "begin") {
      const ask = activeAsk(draft, { customers, pickerKey: picking });
      clips.push({ kind: kinds[i], about: lookAt(draft, ask), asked: ask?.row?.key, offered: ask?.choices[0].id, target: lastLine() });
      queue.begin(clips[i]);
      queue.send(i + 1);
    } else {
      if (kinds[i] === "failed") ending[i].reject(new Error("No connection."));
      else ending[i].resolve(SAID[kinds[i]]);
      await null; await null; await null;
      if (kinds[i] === "failed") queue.discard(i + 1);
    }
  }
  if (at === order.length) HANDS[hand](bill);
  // Two removals can leave no line for a third correction.
  const isClear = !kinds.some((kind) => ["both", "answer", "noise", "failed"].includes(kind)) && kinds.filter((kind) => kind === "remove").length < 2;
  if (hand === "none" && draft.heard && isClear) problems.push("clear words were only heard");
  if (!queue.settled() || !clips.every((clip) => clip.done)) problems.push("a recording is stuck");
  return problems;
}

function* runs(count) {
  const every = orders(count);
  const mixes = (n) => (n ? mixes(n - 1).flatMap((mix) => KINDS.map((kind) => [...mix, kind])) : [[]]);
  for (const kinds of mixes(count)) for (const order of every) for (const hand of Object.keys(HANDS)) {
    for (let at = 0; at <= (hand === "none" ? 0 : order.length); at++) yield { kinds, order, at, hand };
  }
}

test("whatever the order, nothing done by hand is overwritten and nothing said is lost or lands elsewhere", async () => {
  const failures = {};
  let count = 0;
  for (const recordings of [2, 3]) {
    const [part, parts] = (process.env.ORDERS ?? (recordings === 2 ? "0/1" : "0/499")).split("/").map(Number);
    let nth = 0;
    for (const { kinds, order, at, hand } of runs(recordings)) {
      if (nth++ % parts !== part) continue;
      count += 1;
      for (const problem of await play(kinds, order, at, hand)) {
        const failure = (failures[`${problem}, when someone ${hand}`] ??= { times: 0, first: `${kinds.join(", ")}: ${order.map(([what, i]) => what[0] + i).join(" ")}, hand at ${at}` });
        failure.times += 1;
      }
    }
  }
  if (process.env.ORDERS) console.log(count, "orders", JSON.stringify(failures));
  expect(failures).toEqual({});
}, 600_000);
