// What a press on the mic means, and when the microphone goes off. Nothing here touches the browser:
// each event gives the next state and, when something has to happen, one command for components/useVoice.js.
const TAP_MS = 300;
const CLIP_MS = 28_000;
const IDLE_MS = 3 * 60_000;
// The microphone can be on in every state but "off", so each of them has a moment when it is given up.
// Opening waits for a person who reads the browser's question.
const OPEN_MS = 60_000;
// The detector is about 6 MB, which a slow connection may need. Once it runs, sound comes at once.
const LOAD_MS = 2 * 60_000;
const START_MS = 8000;
const STOP_MS = 5000;
// What the detector keeps from before the first word, so that word is not cut off.
export const PAD_MS = 800;

export const OFF = { phase: "off", reason: null };

const isHold = (state, { at, lost }) => Boolean(lost) || at - state.pressedAt >= TAP_MS;

// Speech already recorded is kept, whatever the reason for stopping.
function stop(state, reason, at) {
  const recorded = state.phase === "listening" || (state.phase === "holding" && state.onAt !== null);
  return recorded ? [{ phase: "stopping", reason, giveUpAt: at + STOP_MS }, "finish"] : [{ phase: "off", reason }, "close"];
}

const load = (at) => [{ phase: "loading", giveUpAt: at + LOAD_MS, failure: "load_failed" }, "listen"];

// When the clock next matters. Null only when the microphone is off.
export function nextTick({ phase, pressedAt, onAt, idleFrom, speechFrom, giveUpAt }) {
  if (phase === "off") return null;
  if (phase === "pressed") return pressedAt + TAP_MS;
  if (phase === "holding" && onAt !== null) return onAt + CLIP_MS;
  if (phase !== "listening") return giveUpAt;
  return Math.min(idleFrom + IDLE_MS, speechFrom === null ? Infinity : speechFrom + CLIP_MS - PAD_MS);
}

const ON = { off: "off", listening: "listening", stopping: "stopping" };

export function micStatus({ phase, onAt }) {
  return ON[phase] ?? (phase === "holding" && onAt !== null ? "listening" : "starting");
}

const GESTURE = { loading: "tap", listening: "tap", holding: "hold" };

export const micGesture = ({ phase }) => GESTURE[phase] ?? null;

// Whether "bill poora" may turn the microphone off, which it does as soon as its words are back. `before` is the
// clips from before the microphone went on: a recording that started after someone said it goes on.
export function endsWithBill({ status, gesture, clips }, before) {
  if (status === "starting" || gesture === "hold") return false;
  return gesture === null || !clips.some((clip) => clip.status === "sending" && before.includes(clip.id));
}

export function step(state, event) {
  const { type, at } = event;
  const { phase } = state;

  if (type === "press") {
    if (phase === "off") return [{ phase: "opening", pressedAt: at, released: null, giveUpAt: at + OPEN_MS }, "open"];
    if (phase === "listening") return stop(state, "ended", at);
    if (phase === "loading" || (phase === "opening" && state.released === "tap")) return stop(state, "cancelled", at);
    if (phase === "opening" && state.released) return [{ ...state, pressedAt: at, released: null }, null];
  }

  if (type === "release") {
    if (phase === "opening") return [{ ...state, released: isHold(state, event) ? "hold" : "tap" }, null];
    if (phase === "pressed" && !isHold(state, event)) return load(at);
    if (phase === "pressed" || phase === "holding") {
      return stop({ ...state, phase: "holding" }, state.onAt === null ? "hold_again" : "held", at);
    }
  }

  if (type === "opened" && phase === "opening") {
    if (state.released === "tap") return load(at);
    if (state.released === "hold" || event.asked) return stop(state, "hold_again", at);
    return [{ phase: "pressed", pressedAt: state.pressedAt, onAt: null, giveUpAt: at + START_MS }, "record"];
  }

  if (type === "recording" && (phase === "pressed" || phase === "holding")) return [{ ...state, onAt: at }, null];
  if (type === "started" && phase === "loading") return [{ ...state, giveUpAt: at + START_MS, failure: "mic_failed" }, null];
  if (type === "listening" && phase === "loading") return [{ phase: "listening", idleFrom: at, speechFrom: null }, null];
  if (type === "finished" && phase === "stopping") {
    // A hold that recorded nothing: let go too soon, or no sound came for as long as it may last.
    return [{ phase: "off", reason: (event.empty && { held: "hold_again", full: "mic_lost" }[state.reason]) || state.reason }, null];
  }

  if (type === "stop" && phase !== "off" && phase !== "stopping") return stop(state, event.reason, at);
  if (type === "end") return phase === "off" || phase === "stopping" ? [{ ...state, reason: "ended" }, null] : stop(state, "ended", at);
  if (type === "reset") return [OFF, "close"];

  if (type === "speech" && phase === "listening") return [{ ...state, speechFrom: event.on ? at : null }, null];
  if (type === "changed" && phase === "listening") return [{ ...state, idleFrom: at }, null];

  if (type === "tick" && nextTick(state) !== null && at >= nextTick(state)) {
    if (phase === "pressed") return [{ ...state, phase: "holding" }, null];
    if (phase === "loading") return stop(state, state.failure, at);
    if (phase === "opening" || (phase === "holding" && state.onAt === null)) return stop(state, "mic_failed", at);
    if (phase === "stopping") return [{ phase: "off", reason: state.reason }, "give_up"];
    if (phase === "holding") return stop(state, "full", at);
    if (at >= state.idleFrom + IDLE_MS) return stop(state, "idle", at);
    return [{ ...state, speechFrom: null }, "cut"];
  }

  return [state, null];
}
