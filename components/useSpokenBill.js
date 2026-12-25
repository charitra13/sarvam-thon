"use client";

import { useEffect, useRef, useState } from "react";
import { hearClip, lookAt, skipClip, stillStands, undoSpoken } from "../lib/spoken-bill.js";
import { readSpoken } from "../lib/spoken.js";
import { endsWithBill } from "../lib/voice-state.js";
import { customerDetail, formatMoney } from "./format.js";
import { useVoice } from "./useVoice.js";
import { closeToasts, toast } from "@/components/ui/toast.js";

// The mic went off by itself, and nothing has to be done about it.
const MIC_TOASTS = {
  idle: "Mic turned off. Nothing was added for 3 minutes.",
  hidden: "Mic turned off because this page was not in view.",
  full: "Mic turned off after 28 seconds. What you said is kept.",
};
// These need a person, so they stay on the page until the next try.
const MIC_NOTICES = {
  hold_again: "Hold again to speak.",
  denied: "The microphone is blocked. Allow it for this site in your browser’s settings, then tap Speak. You can still type.",
  no_mic: "No microphone found. Connect one, or type the line.",
  mic_failed: "The microphone did not start. Close other apps that use it and try again, or type the line.",
  mic_lost: "The microphone stopped. Check it, then tap Speak again.",
  load_failed: "Continuous listening did not load. Hold the mic to speak one item, or type the line.",
};
// The last recording had no words in it. Noise does that too, so while listening it is only a quiet note.
const NO_WORDS = {
  hold: "Nothing was heard. Hold the mic and speak again.",
  tap: "Didn’t catch that. Say it again if a line is missing.",
};

// The next line only clears it once it has been on the screen this long. Two answers can come at once.
const NOTE_MS = 2000;

const TOAST_TEXT = {
  customer: ({ customer }) => `Customer: ${[customer.name, customerDetail(customer)].filter(Boolean).join(" · ")}`,
  answer: ({ n, name }) => `Line ${n}: ${name}`,
  qty: ({ n, qty }) => `Line ${n}: quantity is now ${qty.toLocaleString("en-IN")}`,
  rate: ({ n, unit_price }) => `Line ${n}: rate is now ${formatMoney(unit_price)}`,
  remove: ({ n, row }) => `Removed line ${n}: ${[row.qty, row.name || row.heard].filter(Boolean).join(" × ")}`,
};

// Joins the microphone to the bill. `draftRef` is the bill as it is now, because several recordings can
// come back before the next render. `askRef` is the question on the screen, and `where` the rest of what the
// words need to know about it.
export function useSpokenBill({ draft: shown, draftRef, change, askRef, where, makeKey, disabled, onChanges, onUndone, onChangeCustomer, onListen, onEnd }) {
  const [noWords, setNoWords] = useState(null); // { by, at } of the note on the screen
  const [hidden, setHidden] = useState(false);
  const offerRef = useRef(null); // the last message with a button
  const beforeRef = useRef([]); // the clips that were there when the microphone last went on

  function undo(done) {
    const undone = undoSpoken(draftRef.current, done);
    if (!undone) {
      toast("That line was changed again, so nothing was undone.");
      return;
    }
    onUndone(done.row?.key ?? done.after.key);
    change(() => undone);
  }

  const clearNote = () => setNoWords((note) => (note && Date.now() - note.at < NOTE_MS ? note : null));

  function onHeard(clip, text, behind) {
    const { draft, changes } = hearClip(draftRef.current, clip, text, behind, { ...where(), makeKey });
    // Words that were not clear don't count, so chatter in the shop can't keep the microphone on.
    const didSomething = changes.some(({ type }) => type !== "heard" && type !== "finish");
    if (didSomething) voice.noteChange();
    if (didSomething) clearNote();
    if (!changes.length) {
      setNoWords({ by: clip.by, at: Date.now() });
      return;
    }
    onChanges(changes);
    change(() => draft);
    for (const done of changes) {
      if (!TOAST_TEXT[done.type]) continue;
      const action = done.type === "customer" ? { label: "Change", onClick: onChangeCustomer } : { label: "Undo", onClick: () => undo(done) };
      offerRef.current = { done, id: toast(TOAST_TEXT[done.type](done), { action, timeout: 8000 }) };
    }
  }

  // Goes away once it is no longer true, so an Undo can't bring back a rate that was for another item.
  useEffect(() => {
    if (!offerRef.current || stillStands(shown, offerRef.current.done)) return;
    closeToasts(offerRef.current.id);
    offerRef.current = null;
  }, [shown]);

  const voice = useVoice({
    disabled,
    getAbout: () => lookAt(draftRef.current, askRef.current),
    onHeard,
    onSkipped: skipClip,
    onLost: () => change((prev) => ({ ...prev, heard: [...(prev.heard ?? []), { key: makeKey(), lost: 1 }] })),
    // The microphone goes off as soon as someone says so. What was said before that can still be on its way.
    onWords(text) {
      if (endsWithBill(voice, beforeRef.current) && readSpoken(text, where()).some(({ type }) => type === "finish")) voice.end();
    },
  });
  const { status, gesture, stopReason } = voice;

  useEffect(() => {
    if (status !== "starting") return;
    beforeRef.current = voice.clips.map(({ id }) => id);
    clearNote();
    setHidden(false);
  }, [status]);

  useEffect(() => {
    if (gesture === "tap") onListen();
  }, [gesture]);

  useEffect(() => {
    if (stopReason === "ended") onEnd();
    else if (MIC_TOASTS[stopReason]) toast(MIC_TOASTS[stopReason]);
  }, [stopReason]);

  useEffect(() => {
    const lost = () => toast("Connection lost. The bill is safe on this device.");
    window.addEventListener("offline", lost);
    return () => window.removeEventListener("offline", lost);
  }, []);

  const notice = (!hidden && MIC_NOTICES[stopReason]) || NO_WORDS[noWords?.by] || null;
  return {
    voice,
    micNotice: notice,
    micFailed: notice === MIC_NOTICES[stopReason] && stopReason !== "hold_again",
    hideMicNotice({ atOnce = false } = {}) {
      if (atOnce) setNoWords(null);
      else clearNote();
      setHidden(true);
    },
  };
}
