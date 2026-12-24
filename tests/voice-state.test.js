import { describe, expect, test } from "bun:test";
import { createVoiceQueue } from "../lib/voice-queue.js";
import { OFF, endsWithBill, micGesture, micStatus, nextTick, step } from "../lib/voice-state.js";

// Plays events from the microphone being off, and gives back where that leads and what was asked of it.
function play(...events) {
  let state = OFF;
  const commands = [];
  for (const [type, at, more] of events) {
    const [next, command] = step(state, { type, at, ...more });
    state = next;
    if (command) commands.push(command);
  }
  return { state, commands };
}

const TAP_ON = [["press", 0], ["release", 120], ["opened", 200], ["listening", 900]];

describe("a tap", () => {
  test("starts listening, and says so only once the detector hears the microphone", () => {
    expect(play(["press", 0])).toMatchObject({ state: { phase: "opening" }, commands: ["open"] });
    expect(play(...TAP_ON.slice(0, 3))).toMatchObject({ state: { phase: "loading" }, commands: ["open", "listen"] });
    expect(play(...TAP_ON)).toMatchObject({ state: { phase: "listening" }, commands: ["open", "listen"] });
  });

  test("also starts it when the microphone opened before the finger lifted", () => {
    expect(play(["press", 0], ["opened", 100], ["release", 299])).toMatchObject({
      state: { phase: "loading" },
      commands: ["open", "record", "listen"],
    });
  });

  test("while listening ends it on the way down, however long the press", () => {
    expect(play(...TAP_ON, ["press", 5000])).toMatchObject({
      state: { phase: "stopping", reason: "ended" },
      commands: ["open", "listen", "finish"],
    });
    const { state, commands } = play(...TAP_ON, ["press", 5000], ["finished", 5050], ["release", 6000]);
    expect(state).toEqual({ phase: "off", reason: "ended" });
    expect(commands).toEqual(["open", "listen", "finish"]);
  });
});

const HOLD_ON = [["press", 0], ["opened", 100], ["recording", 120], ["tick", 300]];

describe("a hold", () => {
  test("that is full says so, unless nothing was recorded", () => {
    const full = [...HOLD_ON, ["tick", 28_120]];
    expect(play(...full, ["finished", 28_200, { empty: false }]).state).toEqual({ phase: "off", reason: "full" });
    expect(play(...full, ["finished", 28_200, { empty: true }]).state).toEqual({ phase: "off", reason: "mic_lost" });
  });

  test("records from the moment the microphone opens and adds one item on release", () => {
    expect(play(...HOLD_ON)).toMatchObject({ state: { phase: "holding", onAt: 120 }, commands: ["open", "record"] });
    const { state, commands } = play(...HOLD_ON, ["release", 2000], ["finished", 2040]);
    expect(state).toEqual({ phase: "off", reason: "held" });
    expect(commands).toEqual(["open", "record", "finish"]);
  });

  test("of exactly 300 ms is a hold, even if the clock never ticked", () => {
    expect(play(["press", 0], ["opened", 100], ["recording", 120], ["release", 300])).toMatchObject({
      state: { phase: "stopping", reason: "held" },
    });
  });

  test("let go before the microphone was on asks to hold again", () => {
    expect(play(["press", 0], ["release", 700], ["opened", 900])).toEqual({
      state: { phase: "off", reason: "hold_again" },
      commands: ["open", "close"],
    });
    expect(play(["press", 0], ["opened", 500], ["release", 510])).toEqual({
      state: { phase: "off", reason: "hold_again" },
      commands: ["open", "record", "close"],
    });
  });
});

describe("a hold that caught nothing", () => {
  test("asks to hold again, but a spoken finish or a hidden tab keeps its own reason", () => {
    expect(play(...HOLD_ON, ["release", 310], ["finished", 320, { empty: true }]).state).toEqual({ phase: "off", reason: "hold_again" });
    expect(play(...HOLD_ON, ["stop", 310, { reason: "hidden" }], ["finished", 320, { empty: true }]).state).toEqual({ phase: "off", reason: "hidden" });
  });
});

describe("the first permission prompt", () => {
  test("starts listening after a tap", () => {
    expect(play(["press", 0], ["release", 90], ["opened", 4000, { asked: true }])).toMatchObject({
      state: { phase: "loading" },
      commands: ["open", "listen"],
    });
  });

  test("loses a hold, whether or not the browser ever says the finger lifted", () => {
    const lost = { state: { phase: "off", reason: "hold_again" }, commands: ["open", "close"] };
    expect(play(["press", 0], ["opened", 4000, { asked: true }])).toEqual(lost);
    expect(play(["press", 0], ["release", 2500], ["opened", 4000, { asked: true }])).toEqual(lost);
    expect(play(["press", 0], ["opened", 4000, { asked: true }], ["release", 5000])).toEqual(lost);
  });

  test("that takes the focus from a held key is a lost hold, not a tap", () => {
    expect(play(["press", 0], ["release", 90, { lost: true }], ["opened", 4000, { asked: true }])).toEqual({
      state: { phase: "off", reason: "hold_again" },
      commands: ["open", "close"],
    });
  });
});

describe("two quick taps", () => {
  test("turn the microphone off again without ending the bill", () => {
    const cancelled = { phase: "off", reason: "cancelled" };
    expect(play(["press", 0], ["release", 80], ["press", 200])).toEqual({ state: cancelled, commands: ["open", "close"] });
    expect(play(["press", 0], ["release", 80], ["opened", 150], ["press", 200])).toEqual({
      state: cancelled,
      commands: ["open", "listen", "close"],
    });
    expect(play(["press", 0], ["release", 80], ["press", 200], ["release", 280]).state).toEqual(cancelled);
  });

  test("a hold tried again while the microphone is still opening counts as the hold", () => {
    expect(play(["press", 0], ["release", 400], ["press", 600], ["opened", 700], ["recording", 710], ["release", 2000])).toMatchObject({
      state: { phase: "stopping", reason: "held" },
      commands: ["open", "record", "finish"],
    });
  });

  test("a press while a line is being held or finished changes nothing", () => {
    expect(play(...HOLD_ON, ["press", 900])).toMatchObject({ state: { phase: "holding" }, commands: ["open", "record"] });
    expect(play(...TAP_ON, ["press", 5000], ["press", 5010])).toMatchObject({
      state: { phase: "stopping", reason: "ended" },
      commands: ["open", "listen", "finish"],
    });
  });
});

describe("stopping by itself", () => {
  test("a refused microphone or a detector that can't load turns it off and says why", () => {
    expect(play(["press", 0], ["release", 80], ["stop", 3000, { reason: "denied" }])).toEqual({
      state: { phase: "off", reason: "denied" },
      commands: ["open", "close"],
    });
    expect(play(...TAP_ON.slice(0, 3), ["stop", 3000, { reason: "load_failed" }])).toEqual({
      state: { phase: "off", reason: "load_failed" },
      commands: ["open", "listen", "close"],
    });
  });

  const hidden = ["stop", 4000, { reason: "hidden" }];

  test("a hidden tab or locked phone finishes the recording before it closes the microphone", () => {
    for (const on of [TAP_ON, HOLD_ON]) {
      const { state, commands } = play(...on, hidden);
      expect(state).toMatchObject({ phase: "stopping", reason: "hidden" });
      expect(commands.at(-1)).toBe("finish");
      expect(commands).not.toContain("close");
      expect(step(state, { type: "finished", at: 4300 })).toEqual([{ phase: "off", reason: "hidden" }, null]);
    }
    expect(play(["press", 0], ["release", 80], hidden)).toMatchObject({ state: { phase: "off", reason: "hidden" }, commands: ["open", "close"] });
  });

  test("so what was being said still ends up on the bill", async () => {
    const heard = [];
    const queue = createVoiceQueue({ send: async (clip) => clip.audio, apply: (clip, text) => heard.push(text) });
    const { state } = play(...TAP_ON, ["speech", 3000, { on: true }]);
    const clip = {};
    const id = queue.begin(clip);

    const [stopping, command] = step(state, { type: "stop", at: 4000, reason: "hidden" });
    expect([stopping.phase, command, queue.settled()]).toEqual(["stopping", "finish", false]);
    clip.audio = "sau rubber";
    queue.send(id);
    expect(step(stopping, { type: "finished", at: 4300 })[0].phase).toBe("off");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(heard).toEqual(["sau rubber"]);
    expect(queue.settled()).toBe(true);
  });

  test("a reason that arrives when the microphone is off or already stopping is ignored", () => {
    expect(play(["stop", 10, { reason: "hidden" }])).toEqual({ state: { phase: "off", reason: null }, commands: [] });
    expect(play(...TAP_ON, ["press", 5000], ["stop", 5010, { reason: "hidden" }]).state).toMatchObject({ phase: "stopping", reason: "ended" });
  });
});

describe("a spoken finish", () => {
  test("ends listening like the second tap", () => {
    expect(play(...TAP_ON, ["end", 6000])).toMatchObject({
      state: { phase: "stopping", reason: "ended" },
      commands: ["open", "listen", "finish"],
    });
  });

  test("said by holding, or heard after the microphone went off, still ends the bill", () => {
    expect(play(...HOLD_ON, ["release", 2000], ["finished", 2040], ["end", 3000])).toMatchObject({
      state: { phase: "off", reason: "ended" },
      commands: ["open", "record", "finish"],
    });
    expect(play(...HOLD_ON, ["release", 2000], ["end", 2010], ["finished", 2040]).state).toEqual({ phase: "off", reason: "ended" });
  });

  test("that comes back late does not end a recording that started after it", () => {
    // What the screen knows when the words of clip 1 come back, and whether clip 1 was there before the microphone went on.
    const ends = (events, clips, before) => {
      const { state } = play(...events);
      return endsWithBill({ status: micStatus(state), gesture: micGesture(state), clips }, before);
    };
    const said = { id: 1, status: "sending" };
    const next = { id: 2, status: "recording" };
    for (let n = 1; n <= HOLD_ON.length; n += 1) expect(ends(HOLD_ON.slice(0, n), [said, next], [1])).toBe(false);
    for (let n = 1; n <= TAP_ON.length; n += 1) expect(ends(TAP_ON.slice(0, n), [said, next], [1])).toBe(false);
    // Said in this listening, also with something said since, or after an older one that failed.
    expect(ends(TAP_ON, [said, next], [])).toBe(true);
    expect(ends(TAP_ON, [{ id: 0, status: "failed" }, said], [0])).toBe(true);
    // Nothing is being recorded any more.
    expect(ends([], [said], [])).toBe(true);
    expect(ends([...HOLD_ON, ["release", 2000]], [said, next], [1])).toBe(true);
  });
});

describe("starting over", () => {
  test("turns the microphone off without keeping anything or giving a reason", () => {
    expect(play(...TAP_ON, ["reset", 5000])).toEqual({ state: { phase: "off", reason: null }, commands: ["open", "listen", "close"] });
    expect(play(...TAP_ON, ["press", 5000], ["reset", 5010], ["finished", 5050])).toEqual({
      state: { phase: "off", reason: null },
      commands: ["open", "listen", "finish", "close"],
    });
  });
});

describe("time limits", () => {
  test("a hold ends by itself after 28 seconds of recording", () => {
    expect(play(...HOLD_ON, ["tick", 28119])).toMatchObject({ state: { phase: "holding" } });
    expect(play(...HOLD_ON, ["tick", 28120], ["release", 29000])).toMatchObject({
      state: { phase: "stopping", reason: "full" },
      commands: ["open", "record", "finish"],
    });
  });

  test("a line that never pauses is cut at 28 seconds, counting the 0.8 before it, and listening goes on", () => {
    const talking = play(...TAP_ON, ["speech", 10000, { on: true }], ["tick", 37199]);
    expect(talking).toMatchObject({ state: { phase: "listening" }, commands: ["open", "listen"] });
    const cut = play(...TAP_ON, ["speech", 10000, { on: true }], ["tick", 37200]);
    expect(cut).toMatchObject({ state: { phase: "listening" }, commands: ["open", "listen", "cut"] });
    expect(play(...TAP_ON, ["speech", 10000, { on: true }], ["tick", 37200], ["tick", 37300]).commands).toEqual(["open", "listen", "cut"]);
  });

  test("a line that paused is not cut", () => {
    expect(play(...TAP_ON, ["speech", 10000, { on: true }], ["speech", 14000, { on: false }], ["tick", 37200]).commands).toEqual(["open", "listen"]);
  });

  test("listening ends after 3 minutes in which nothing was added or changed", () => {
    expect(play(...TAP_ON, ["tick", 180899]).state.phase).toBe("listening");
    expect(play(...TAP_ON, ["tick", 180900])).toMatchObject({
      state: { phase: "stopping", reason: "idle" },
      commands: ["open", "listen", "finish"],
    });
    // Talking alone doesn't count, only a clip that did something.
    expect(play(...TAP_ON, ["speech", 170000, { on: true }], ["tick", 180900]).state.reason).toBe("idle");
    expect(play(...TAP_ON, ["changed", 100000], ["tick", 180900]).state.phase).toBe("listening");
    expect(play(...TAP_ON, ["changed", 100000], ["tick", 280000]).state.reason).toBe("idle");
  });

  test("a detector that hears nothing is given up 8 seconds after it started, and 2 minutes for loading it", () => {
    const LOADING = TAP_ON.slice(0, 3);
    expect(play(...LOADING, ["tick", 120199]).state.phase).toBe("loading");
    expect(play(...LOADING, ["tick", 120200])).toEqual({ state: { phase: "off", reason: "load_failed" }, commands: ["open", "listen", "close"] });
    const started = [...LOADING, ["started", 60000]];
    expect(play(...started, ["tick", 67999]).state.phase).toBe("loading");
    expect(play(...started, ["tick", 68000])).toEqual({ state: { phase: "off", reason: "mic_failed" }, commands: ["open", "listen", "close"] });
    expect(play(...started, ["listening", 60100], ["tick", 68000]).state.phase).toBe("listening");
  });

  test("a microphone that never opens is given up after a minute, and a recorder that never starts after 8 seconds", () => {
    expect(play(["press", 0], ["release", 100], ["tick", 59999]).state.phase).toBe("opening");
    expect(play(["press", 0], ["release", 100], ["tick", 60000])).toEqual({ state: { phase: "off", reason: "mic_failed" }, commands: ["open", "close"] });
    // A second press while it opens doesn't start the minute again.
    expect(play(["press", 0], ["release", 400], ["press", 50000], ["tick", 60000]).state.phase).toBe("off");
    const held = [["press", 0], ["opened", 1000], ["tick", 1000]];
    expect(play(...held, ["tick", 8999]).state.phase).toBe("holding");
    expect(play(...held, ["tick", 9000], ["release", 9100])).toEqual({ state: { phase: "off", reason: "mic_failed" }, commands: ["open", "record", "close"] });
  });

  test("whatever happens, the microphone goes off by itself: every state has a next moment, and they lead to off", () => {
    const EVENTS = [["press"], ["release"], ["release", { lost: true }], ["opened"], ["opened", { asked: true }], ["recording"], ["started"], ["listening"], ["speech", { on: true }], ["speech", { on: false }], ["changed"], ["end"], ["stop", { reason: "hidden" }], ["tick"]];
    const seen = new Set();
    // The microphone can be on whenever the state isn't off. Follows only the clock from there.
    const leadsToOff = (state, at) => {
      for (let ticks = 0; ticks < 20 && state.phase !== "off"; ticks++) {
        at = Math.max(at, nextTick(state) ?? Infinity);
        if (at === Infinity) return `no deadline while ${state.phase}`;
        [state] = step(state, { type: "tick", at });
      }
      return state.phase;
    };
    const explore = (state, at, depth) => {
      seen.add(state.phase);
      expect(leadsToOff(state, at)).toBe("off");
      if (depth) for (const [type, more] of EVENTS) for (const wait of [50, 400]) explore(step(state, { type, at: at + wait, ...more })[0], at + wait, depth - 1);
    };
    explore(OFF, 0, 4);
    expect([...seen].sort()).toEqual(["holding", "listening", "loading", "off", "opening", "pressed", "stopping"]);
  });

  test("a recording that never ends is given up after 5 seconds, with the reason it was ended for", () => {
    const ending = [...HOLD_ON, ["release", 2000]];
    expect(play(...ending, ["tick", 6999]).state.phase).toBe("stopping");
    expect(play(...ending, ["tick", 7000])).toEqual({ state: { phase: "off", reason: "held" }, commands: ["open", "record", "finish", "give_up"] });
    expect(play(...ending, ["finished", 2040], ["tick", 7000]).commands).toEqual(["open", "record", "finish"]);
    expect(play(...TAP_ON, ["stop", 4000, { reason: "hidden" }], ["tick", 9000])).toEqual({ state: { phase: "off", reason: "hidden" }, commands: ["open", "listen", "finish", "give_up"] });
  });

  test("the next moment to look at the clock is the nearest limit", () => {
    expect(nextTick(OFF)).toBeNull();
    expect(nextTick(play(["press", 50]).state)).toBe(60050);
    expect(nextTick(play(["press", 50], ["opened", 100]).state)).toBe(350);
    expect(nextTick(play(...HOLD_ON).state)).toBe(28120);
    expect(nextTick(play(...TAP_ON).state)).toBe(180900);
    expect(nextTick(play(...TAP_ON, ["speech", 10000, { on: true }]).state)).toBe(37200);
    expect(nextTick(play(...TAP_ON, ["speech", 170000, { on: true }]).state)).toBe(180900);
    expect(nextTick(play(...TAP_ON, ["press", 5000]).state)).toBe(10000);
    expect(nextTick(play(...TAP_ON.slice(0, 3)).state)).toBe(120200);
  });
});

describe("what the button says", () => {
  test("is Listening only while the microphone is really on", () => {
    const says = (...events) => micStatus(play(...events).state);
    expect(micStatus(OFF)).toBe("off");
    expect(says(["press", 0])).toBe("starting");
    expect(says(["press", 0], ["opened", 100], ["recording", 120])).toBe("starting");
    expect(says(["press", 0], ["opened", 100], ["tick", 300])).toBe("starting");
    expect(says(["press", 0], ["opened", 100], ["tick", 300], ["recording", 340])).toBe("listening");
    expect(says(...HOLD_ON)).toBe("listening");
    expect(says(...TAP_ON.slice(0, 3))).toBe("starting");
    expect(says(...TAP_ON)).toBe("listening");
    expect(says(...TAP_ON, ["press", 5000])).toBe("stopping");
  });
});

test("the screen can tell a hold from continuous listening", () => {
  const by = (...events) => micGesture(play(...events).state);
  expect(by(...TAP_ON.slice(0, 3))).toBe("tap");
  expect(by(...TAP_ON)).toBe("tap");
  expect(by(...HOLD_ON)).toBe("hold");
  // Too early to say, or off.
  expect(by(["press", 0], ["opened", 100])).toBeNull();
  expect(by(...HOLD_ON, ["release", 2000], ["finished", 2040])).toBeNull();
});
