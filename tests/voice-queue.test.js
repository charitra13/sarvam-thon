import { describe, expect, test } from "bun:test";
import { createVoiceQueue } from "../lib/voice-queue.js";

// A sender whose answers arrive only when the test says so.
function setup() {
  const waiting = {};
  const sent = [];
  const heard = [];
  const queue = createVoiceQueue({
    send: (clip) => new Promise((resolve, reject) => {
      sent.push(clip);
      waiting[clip] = { answer: resolve, fail: (message) => reject(new Error(message)) };
    }),
    apply: (clip, text) => heard.push([clip, text]),
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    queue,
    sent,
    heard,
    answer: async (clip, text) => { waiting[clip].answer(text); await settle(); },
    fail: async (clip, message) => { waiting[clip].fail(message); await settle(); },
  };
}

describe("spoken order", () => {
  test("sends every clip at once and applies the answers in the order they were spoken", async () => {
    const { queue, sent, heard, answer } = setup();
    queue.add("first");
    queue.add("second");
    expect(sent).toEqual(["first", "second"]);

    await answer("second", "nahi do sau");
    expect(heard).toEqual([]);

    await answer("first", "sau rubber");
    expect(heard).toEqual([["first", "sau rubber"], ["second", "nahi do sau"]]);
  });
});

describe("a failed clip", () => {
  test("holds the ones behind it until Retry works", async () => {
    const { queue, sent, heard, answer, fail } = setup();
    queue.add("first");
    queue.add("second");
    await fail("first", "No connection.");
    await answer("second", "nahi do sau");
    expect(heard).toEqual([]);
    expect(queue.list()).toEqual([
      { id: 1, clip: "first", status: "failed", error: "No connection." },
      { id: 2, clip: "second", status: "waiting", error: null },
    ]);

    queue.retry(1);
    expect(sent).toEqual(["first", "second", "first"]);
    expect(queue.list()[0]).toEqual({ id: 1, clip: "first", status: "sending", error: null });
    await answer("first", "sau rubber");
    expect(heard).toEqual([["first", "sau rubber"], ["second", "nahi do sau"]]);
  });

  test("lets the ones behind it through when it is discarded", async () => {
    const { queue, heard, answer, fail } = setup();
    queue.add("first");
    queue.add("second");
    await answer("second", "do sau pencil");
    await fail("first", "No connection.");

    queue.discard(1);
    expect(heard).toEqual([["second", "do sau pencil"]]);
    expect(queue.list()).toEqual([]);
  });
});

describe("settled", () => {
  test("is true only when nothing is being written, held or failed", async () => {
    const { queue, answer, fail } = setup();
    expect(queue.settled()).toBe(true);
    queue.add("first");
    queue.add("second");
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
    const { queue, heard, answer, fail } = setup();
    queue.add("first");
    queue.add("second");
    queue.clear();
    expect(queue.settled()).toBe(true);

    await answer("first", "sau rubber");
    await fail("second", "No connection.");
    expect(heard).toEqual([]);
    expect(queue.list()).toEqual([]);

    queue.add("next bill");
    await answer("next bill", "das pencil");
    expect(heard).toEqual([["next bill", "das pencil"]]);
  });

  test("while an answer is being applied drops the answers behind it", async () => {
    const heard = [];
    const queue = createVoiceQueue({
      send: async (clip) => clip,
      apply: (clip) => { heard.push(clip); queue.clear(); },
    });
    queue.add("naya bill");
    queue.add("sau rubber");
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
    queue.add("bad");
    queue.add("sau rubber");
    await new Promise((resolve) => setTimeout(resolve, 0));
    queue.discard(1);
    queue.clear();
    expect(seen).toEqual([
      [["sending"], 0],
      [["sending", "sending"], 0],
      [["failed", "sending"], 0],
      [["failed", "waiting"], 0],
      [[], 1],
      [[], 1],
    ]);
  });
});
