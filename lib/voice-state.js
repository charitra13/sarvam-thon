// What a press on the mic means, and when the microphone goes off. Nothing here touches the browser:
// each event gives the next state and, when something has to happen, one command for components/useVoice.js.
const TAP_MS = 300;
const CLIP_MS = 28_000;
const IDLE_MS = 3 * 60_000;
// What the detector keeps from before the first word, so that word is not cut off.
export const PAD_MS = 800;

export const OFF = { phase: "off", reason: null };

const isHold = (state, { at, lost }) => Boolean(lost) || at - state.pressedAt >= TAP_MS;

// Speech already recorded is kept, whatever the reason for stopping.
function stop(state, reason) {
  const recorded = state.phase === "listening" || (state.phase === "holding" && state.onAt !== null);
  return recorded ? [{ phase: "stopping", reason }, "finish"] : [{ phase: "off", reason }, "close"];
}

// When the clock next matters, or null.
export function nextTick({ phase, pressedAt, onAt, idleFrom, speechFrom }) {
  if (phase === "pressed") return pressedAt + TAP_MS;
  if (phase === "holding" && onAt !== null) return onAt + CLIP_MS;
  if (phase !== "listening") return null;
  return Math.min(idleFrom + IDLE_MS, speechFrom === null ? Infinity : speechFrom + CLIP_MS - PAD_MS);
}

const ON = { off: "off", listening: "listening", stopping: "stopping" };

export function micStatus({ phase, onAt }) {
  return ON[phase] ?? (phase === "holding" && onAt !== null ? "listening" : "starting");
}

const GESTURE = { loading: "tap", listening: "tap", holding: "hold" };

export const micGesture = ({ phase }) => GESTURE[phase] ?? null;

export function step(state, event) {
  const { type, at } = event;
  const { phase } = state;

  if (type === "press") {
    if (phase === "off") return [{ phase: "opening", pressedAt: at, released: null }, "open"];
    if (phase === "listening") return stop(state, "ended");
    if (phase === "loading" || (phase === "opening" && state.released === "tap")) return stop(state, "cancelled");
    if (phase === "opening" && state.released) return [{ ...state, pressedAt: at, released: null }, null];
  }

  if (type === "release") {
    if (phase === "opening") return [{ ...state, released: isHold(state, event) ? "hold" : "tap" }, null];
    if (phase === "pressed" && !isHold(state, event)) return [{ phase: "loading" }, "listen"];
    if (phase === "pressed" || phase === "holding") {
      return stop({ ...state, phase: "holding" }, state.onAt === null ? "hold_again" : "held");
    }
  }

  if (type === "opened" && phase === "opening") {
    if (state.released === "tap") return [{ phase: "loading" }, "listen"];
    if (state.released === "hold" || event.asked) return stop(state, "hold_again");
    return [{ phase: "pressed", pressedAt: state.pressedAt, onAt: null }, "record"];
  }

  if (type === "recording" && (phase === "pressed" || phase === "holding")) return [{ ...state, onAt: at }, null];
  if (type === "listening" && phase === "loading") return [{ phase: "listening", idleFrom: at, speechFrom: null }, null];
  if (type === "finished" && phase === "stopping") {
    return [{ phase: "off", reason: event.empty && state.reason === "held" ? "hold_again" : state.reason }, null];
  }

  if (type === "stop" && phase !== "off" && phase !== "stopping") return stop(state, event.reason);
  if (type === "end") return phase === "off" || phase === "stopping" ? [{ ...state, reason: "ended" }, null] : stop(state, "ended");
  if (type === "reset") return [OFF, "close"];

  if (type === "speech" && phase === "listening") return [{ ...state, speechFrom: event.on ? at : null }, null];
  if (type === "changed" && phase === "listening") return [{ ...state, idleFrom: at }, null];

  if (type === "tick" && nextTick(state) !== null && at >= nextTick(state)) {
    if (phase === "pressed") return [{ ...state, phase: "holding" }, null];
    if (phase === "holding") return stop(state, "full");
    if (at >= state.idleFrom + IDLE_MS) return stop(state, "idle");
    return [{ ...state, speechFrom: null }, "cut"];
  }

  return [state, null];
}
