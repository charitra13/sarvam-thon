import { describe, expect, test } from "bun:test";
import { createVoiceQueue } from "../lib/voice-queue.js";

// A sender whose answers arrive only when the test says so.
function setup() {
  const waiting = {};
  const sent = [];
  const heard = [];
  const behind = [];
  const words = [];
  const queue = createVoiceQueue({
    send: (clip) => new Promise((resolve, reject) => {
      sent.push(clip);
      waiting[clip] = { answer: resolve, fail: (message) => reject(new Error(message)) };
    }),
    written: (text) => words.push(text),
    apply: (clip, text, later) => { heard.push([clip, text]); behind.push([clip, later]); },
    skipped: (clip, later) => behind.push([clip, later]),
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    queue,
    add: (clip) => queue.send(queue.begin(clip)),
    sent,
    heard,
    behind,
    words,
    answer: async (clip, text) => { waiting[clip].answer(text); await settle(); },
    fail: async (clip, message) => { waiting[clip].fail(message); await settle(); },
  };
}

describe("spoken order", () => {
  test("sends every clip at once and applies the answers in the order they were spoken", async () => {
    const { queue, add, sent, heard, answer } = setup();
    add("first");
    add("second");
    expect(sent).toEqual(["first", "second"]);

    await answer("second", "nahi do sau");
    expect(heard).toEqual([]);

    await answer("first", "sau rubber");
    expect(heard).toEqual([["first", "sau rubber"], ["second", "nahi do sau"]]);
  });
});

describe("a clip still being recorded", () => {
  test("counts from its first word, and is sent when it ends", async () => {
    const { queue, add, sent, heard, answer } = setup();
    const id = queue.begin("first");
    expect(queue.settled()).toBe(false);
    expect(queue.list()).toEqual([{ id: 1, clip: "first", status: "recording", error: null }]);
    expect(sent).toEqual([]);

    queue.send(id);
    await answer("first", "sau rubber");
    expect(heard).toEqual([["first", "sau rubber"]]);
    expect(queue.settled()).toBe(true);
  });

  test("that turned out to be noise is forgotten, and nothing behind or before it changes", async () => {
    const { queue, add, behind, answer } = setup();
    add("first");
    queue.discard(queue.begin("noise"));
    expect(queue.list().map(({ clip }) => clip)).toEqual(["first"]);
    await answer("first", "sau rubber");
    expect(behind).toEqual([["first", []]]);
  });
});

describe("a failed clip", () => {
  test("holds the ones behind it until Retry works", async () => {
    const { queue, add, sent, heard, answer, fail } = setup();
    add("first");
    add("second");
    await fail("first", "No connection.");
    await answer("second", "nahi do sau");
    expect(heard).toEqual([]);
    expect(queue.list()).toEqual([
      { id: 1, clip: "first", status: "failed", error: "No connection." },
      { id: 2, clip: "second", status: "waiting", error: null },
    ]);

    queue.send(1);
    queue.send(1);
    expect(sent).toEqual(["first", "second", "first"]);
    expect(queue.list()[0]).toEqual({ id: 1, clip: "first", status: "sending", error: null });
    await answer("first", "sau rubber");
    expect(heard).toEqual([["first", "sau rubber"], ["second", "nahi do sau"]]);
  });

  test("lets the ones behind it through when it is discarded", async () => {
    const { queue, add, heard, answer, fail } = setup();
    add("first");
    add("second");
    await answer("second", "do sau pencil");
    await fail("first", "No connection.");

    queue.discard(1);
    expect(heard).toEqual([["second", "do sau pencil"]]);
    expect(queue.list()).toEqual([]);
  });
});

describe("what comes after a clip", () => {
  test("is named when it is applied or discarded, one still being recorded included", async () => {
    const { queue, add, behind, answer, fail } = setup();
    add("first");
    add("second");
    queue.begin("third");
    await fail("first", "No connection.");
    await answer("second", "do sau pencil");
    queue.discard(1);
    expect(behind).toEqual([["first", ["second", "third"]], ["second", ["third"]]]);
  });
});

describe("the words of a clip", () => {
  test("are known at once, even while it waits behind a failed one", async () => {
    const { add, words, heard, answer, fail } = setup();
    add("first");
    add("second");
    await fail("first", "No connection.");
    await answer("second", "bill poora");
    expect(words).toEqual(["bill poora"]);
    expect(heard).toEqual([]);
  });

  test("are ignored once everything was cleared", async () => {
    const { queue, add, words, answer } = setup();
    add("first");
    queue.clear();
    await answer("first", "bill poora");
    expect(words).toEqual([]);
  });
});

describe("settled", () => {
  test("is true only when nothing is being written, held or failed", async () => {
    const { queue, add, answer, fail } = setup();
    expect(queue.settled()).toBe(true);
    add("first");
    add("second");
    expect(queue.settled()).toBe(false);
    await answer("second", "do sau pencil");
    expect(queue.settled()).toBe(false);
    await fail("first", "No connection.");
    expect(queue.settled()).toBe(false);
    queue.discard(1);
    expect(queue.settled()).toBe(true);
  });
});

describe("clearing", () => {
  test("forgets every clip and ignores answers and failures that arrive afterwards", async () => {
    const { queue, add, heard, answer, fail } = setup();
    add("first");
    add("second");
    queue.clear();
    expect(queue.settled()).toBe(true);

    await answer("first", "sau rubber");
    await fail("second", "No connection.");
    expect(heard).toEqual([]);
    expect(queue.list()).toEqual([]);

    add("next bill");
    await answer("next bill", "das pencil");
    expect(heard).toEqual([["next bill", "das pencil"]]);
  });

  test("while an answer is being applied drops the answers behind it", async () => {
    const heard = [];
    const queue = createVoiceQueue({
      send: async (clip) => clip,
      apply: (clip) => { heard.push(clip); queue.clear(); },
    });
    queue.send(queue.begin("naya bill"));
    queue.send(queue.begin("sau rubber"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(heard).toEqual(["naya bill"]);
  });
});

describe("changes", () => {
  test("are reported after each one, once the answers they let through are applied", async () => {
    const seen = [];
    const heard = [];
    const queue = createVoiceQueue({
      send: async (clip) => { if (clip === "bad") throw new Error("No connection."); return clip; },
      apply: (clip, text) => heard.push(text),
      changed: () => seen.push([queue.list().map((entry) => entry.status), heard.length]),
    });
    queue.send(queue.begin("bad"));
    queue.send(queue.begin("sau rubber"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    queue.discard(1);
    queue.clear();
    expect(seen).toEqual([
      [["recording"], 0],
      [["sending"], 0],
      [["sending", "recording"], 0],
      [["sending", "sending"], 0],
      [["failed", "sending"], 0],
      [["failed", "waiting"], 0],
      [[], 1],
      [[], 1],
    ]);
  });
});
