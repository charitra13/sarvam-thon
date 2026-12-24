"use client";

import { useEffect, useRef, useState } from "react";
import { createVoiceQueue } from "../lib/voice-queue.js";
import { OFF, PAD_MS, micGesture, micStatus, nextTick, step } from "../lib/voice-state.js";

const SEND_TIMEOUT_MS = 30_000;
// When someone taps or lets go, their last word is still on its way through the microphone.
const TAIL_MS = 200;
const ASK_MS = 1000;
// The detector gives about ten frames a second, in silence too.
const NO_FRAMES_S = 8;
const CAPTURE = { audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
const OPEN_FAILED = { NotAllowedError: "denied", NotFoundError: "no_mic" };

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Holding a finger down must not scroll, select text or open the phone's menu.
const MIC_STYLE = { touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" };

async function sendClip({ audio }) {
  let response;
  try {
    response = await fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": audio.type },
      body: audio,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch {
    throw new Error("No connection. Check the internet and try again.");
  }
  const data = await response.json().catch(() => null);
  if (typeof data?.text !== "string") throw new Error(data?.error ?? "Could not write that line. Try again, or type it.");
  return data.text;
}

// False where the browser can't say, which only costs one "Hold again to speak".
async function isAllowed() {
  try {
    return (await navigator.permissions.query({ name: "microphone" })).state === "granted";
  } catch {
    return false;
  }
}

function release({ stream, detector, context, watch }) {
  clearInterval(watch);
  stream?.getTracks().forEach((track) => track.stop());
  detector?.destroy().catch(() => {});
  context?.close().catch(() => {});
}

// `latest` is a ref to what useVoice was last given.
function createVoice({ latest, onView }) {
  let state = OFF;
  let timer = null;
  let wasAllowed = false;
  // What one press opened. Anything that comes back for an older one finds this changed, and lets go.
  let session = null;

  const queue = createVoiceQueue({
    send: sendClip,
    written: (text) => latest.current.onWords(text),
    apply: (clip, text, behind) => latest.current.onHeard(clip, text, behind),
    skipped: (clip, behind) => latest.current.onSkipped(behind),
    changed: publish,
  });

  // A recording counts from its first word, so leaving in the middle of a line is noticed, and it keeps
  // what was on the screen then: that is what the words are about.
  function begin(mine, by) {
    if (mine.clip) return;
    mine.clip = { by, about: latest.current.getAbout() };
    mine.clip.id = queue.begin(mine.clip);
  }

  // Without audio it was only noise.
  function finishClip(mine, by, audio) {
    if (audio) begin(mine, by);
    const { clip } = mine;
    if (!clip) return;
    mine.clip = null;
    clip.audio = audio;
    if (audio) queue.send(clip.id);
    else queue.discard(clip.id);
  }

  function publish() {
    const mic = micStatus(state);
    const clips = queue.list().map(({ id, clip, status, error }) => ({ id, by: clip.by, status, error }));
    const writing = mic === "stopping" || (mic === "off" && clips.some((clip) => clip.status === "sending"));
    onView({
      status: writing ? "writing" : mic,
      gesture: micGesture(state),
      stopReason: mic === "off" ? state.reason : null,
      settled: mic === "off" && queue.settled(),
      clips,
    });
  }

  function dispatch(type, more) {
    const [next, command] = step(state, { type, at: Date.now(), ...more });
    const changed = next !== state;
    state = next;
    clearTimeout(timer);
    const due = nextTick(state);
    if (due !== null) timer = setTimeout(() => dispatch("tick"), due - Date.now());
    if (state.phase === "holding") begin(session, "hold");
    if (command) commands[command]();
    if (changed) publish();
  }

  function close() {
    const mine = session;
    session = null;
    if (!mine) return;
    finishClip(mine);
    release(mine);
  }

  const fail = (mine, reason) => session === mine && dispatch("stop", { reason });

  const commands = {
    async open() {
      const mine = (session = {});
      try {
        const allowed = wasAllowed || isAllowed();
        mine.stream = await navigator.mediaDevices.getUserMedia(CAPTURE);
        // The microphone is on by now, and a browser may never say whether it had to ask.
        const asked = !(await Promise.race([allowed, wait(ASK_MS)]));
        wasAllowed = true;
        if (session !== mine) return release(mine);
        mine.stream.getAudioTracks()[0].addEventListener("ended", () => fail(mine, "mic_lost"));
        dispatch("opened", { asked });
      } catch (error) {
        fail(mine, OPEN_FAILED[error.name] ?? "mic_failed");
      }
    },

    record() {
      const mine = session;
      const parts = [];
      try {
        const recorder = (mine.recorder = new MediaRecorder(mine.stream));
        recorder.onstart = () => session === mine && dispatch("recording");
        recorder.ondataavailable = ({ data }) => parts.push(data);
        recorder.onerror = () => fail(mine, "mic_lost");
        mine.recorded = new Promise((resolve) => {
          recorder.onstop = () => resolve(new Blob(parts, { type: recorder.mimeType }));
        });
        recorder.start();
      } catch {
        fail(mine, "mic_failed");
      }
    },

    async listen() {
      const mine = session;
      try {
        mine.recorder?.stop();
        mine.recorder = null;
        const context = (mine.context = new AudioContext());
        // An iPhone can start it paused, and pauses it for a phone call. Nothing would be heard then.
        context.onstatechange = () => context.state !== "running" && state.phase === "listening" && fail(mine, "mic_lost");
        context.resume().catch(() => {});
        const { MicVAD, utils } = await import("@ricky0123/vad-web");
        mine.detector = await MicVAD.new({
          audioContext: context,
          getStream: async () => mine.stream,
          pauseStream: async () => {},
          resumeStream: async () => mine.stream,
          baseAssetPath: "/vad/",
          onnxWASMBasePath: "/vad/",
          ortConfig: (ort) => {
            ort.env.logLevel = "error";
            // More threads would need cross-origin isolation headers on every page.
            ort.env.wasm.numThreads = 1;
          },
          startOnLoad: false,
          preSpeechPadMs: PAD_MS,
          minSpeechMs: 250,
          redemptionMs: 900,
          submitUserSpeechOnPause: true,
          onFrameProcessed() {
            mine.without = 0;
            if (session !== mine || state.phase !== "loading") return;
            dispatch("listening");
            // Counted, not timed: a page that froze for a while still has its frames to come.
            mine.watch = setInterval(() => (mine.without += 1) > NO_FRAMES_S && fail(mine, "mic_lost"), 1000);
          },
          onSpeechStart() {
            if (session !== mine) return;
            begin(mine, "tap");
            dispatch("speech", { on: true });
          },
          onVADMisfire() {
            if (session !== mine) return;
            finishClip(mine);
            dispatch("speech", { on: false });
          },
          onSpeechEnd(samples) {
            if (session !== mine) return;
            finishClip(mine, "tap", new Blob([utils.encodeWAV(samples, 1, 16000, 1, 16)], { type: "audio/wav" }));
            dispatch("speech", { on: false });
          },
        });
        if (session !== mine) return release(mine);
        await mine.detector.start();
        if (session === mine) dispatch("started");
      } catch {
        fail(mine, "load_failed");
      }
    },

    // Pausing hands over the line so far.
    async cut() {
      const mine = session;
      try {
        await mine.detector.pause();
        await mine.detector.start();
      } catch {
        fail(mine, "mic_failed");
      }
    },

    async finish() {
      const mine = session;
      let empty = false;
      if (state.reason === "ended" || state.reason === "held") await wait(TAIL_MS);
      if (session !== mine) return;
      if (mine.recorder) {
        if (mine.recorder.state !== "inactive") mine.recorder.stop();
        const audio = await mine.recorded;
        if (session !== mine) return;
        empty = !audio.size;
        finishClip(mine, "hold", empty ? null : audio);
      } else {
        await mine.detector.pause().catch(() => {});
        if (session !== mine) return;
      }
      close();
      dispatch("finished", { empty });
    },

    // The recorder never handed over what it had.
    give_up() {
      if (session.clip) latest.current.onLost();
      close();
    },

    close,
  };

  // Behind an open window F2 may only turn it off. A toast is a dialog too, but never `data-open`.
  function press() {
    const starts = step(state, { type: "press", at: Date.now() })[0].phase === "opening";
    if (latest.current.disabled || (starts && document.querySelector('[role="dialog"][data-open]'))) return;
    dispatch("press");
  }
  const letGo = (more) => dispatch("release", more);

  let finger = null; // the one that pressed the button: another can touch it and lift
  function liftFinger(event) {
    if (event.pointerId !== finger) return;
    finger = null;
    letGo();
  }

  return {
    press,
    letGo,
    stop: (reason) => dispatch("stop", { reason }),
    end: () => dispatch("end"),
    noteChange: () => dispatch("changed"),
    retry: queue.send,
    discard: queue.discard,
    reset() {
      queue.clear();
      dispatch("reset");
    },
    micProps: {
      style: MIC_STYLE,
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        finger = event.pointerId;
        press();
      },
      onPointerUp: liftFinger,
      onPointerCancel: liftFinger,
      onLostPointerCapture: liftFinger, // the browser can take a finger away without either
      onContextMenu: (event) => event.preventDefault(),
      // Enter, Space and screen readers click without a pointer.
      onClick(event) {
        if (event.detail !== 0) return;
        press();
        letGo();
      },
    },
  };
}

// Microphone, gestures and the queue of recordings. Each clip is { by: "tap" or "hold", about }, where `about`
// is what `getAbout()` gave when it began. `onHeard(clip, text, behind)` gets each one in spoken order,
// `onSkipped(behind)` the ones after one that was discarded, `onLost()` says one never ended, and `onWords(text)` gives any text at once.
// Several can arrive before the next render, so they must read the bill from a ref, not from props or state.
export function useVoice(handlers) {
  const latest = useRef(null);
  const [view, setView] = useState({ status: "off", gesture: null, stopReason: null, settled: true, clips: [] });
  const [voice] = useState(() => createVoice({ latest, onView: setView }));

  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    let keyDown = false;
    const listeners = new AbortController();
    const on = (target, type, handler) => target.addEventListener(type, handler, { signal: listeners.signal });
    const liftKey = (more) => {
      if (keyDown) voice.letGo(more);
      keyDown = false;
    };

    on(window, "keydown", (event) => {
      if (event.key === "Meta") liftKey({ lost: true }); // a Mac doesn't say when a key is let go while this is down
      if (event.key !== "F2") return;
      event.preventDefault();
      if (event.repeat) return;
      keyDown = true;
      voice.press();
    });
    on(window, "keyup", (event) => event.key === "F2" && liftKey());
    // The key's release goes to whatever took the focus, such as the permission prompt.
    on(window, "blur", () => liftKey({ lost: true }));
    on(document, "visibilitychange", () => document.hidden && voice.stop("hidden"));

    return () => {
      listeners.abort();
      voice.reset();
    };
  }, [voice]);

  const { micProps, end, noteChange, retry, discard, reset } = voice;
  return { ...view, micProps, end, noteChange, retry, discard, reset };
}
