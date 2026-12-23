"use client";

import { useEffect, useState } from "react";
import { hearClip, lastFor, undoSpoken } from "../lib/spoken-bill.js";
import { readSpoken } from "../lib/spoken.js";
import { formatMoney } from "./format.js";
import { useVoice } from "./useVoice.js";
import { toast } from "@/components/ui/toast.js";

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
const NOTHING_HEARD = "Nothing was heard. Hold the mic and speak again.";

const TOAST_TEXT = {
  customer: ({ customer }) => `Customer: ${customer.name}`,
  answer: ({ n, name }) => `Line ${n}: ${name}`,
  qty: ({ n, qty }) => `Line ${n}: quantity is now ${qty.toLocaleString("en-IN")}`,
  rate: ({ n, unit_price }) => `Line ${n}: rate is now ${formatMoney(unit_price)}`,
  remove: ({ n, row }) => `Removed line ${n}: ${[row.qty, row.name || row.heard].filter(Boolean).join(" × ")}`,
};

// Joins the microphone to the bill. `draftRef` is the bill as it is now, because several recordings can
// come back before the next render. `ask` is the question on the screen, and `where` the rest of what the
// words need to know about it.
export function useSpokenBill({ draftRef, change, ask, where, makeKey, disabled, onChanges, onUndone, onChangeCustomer, onListen, onEnd }) {
  const [nothingHeard, setNothingHeard] = useState(false);
  const [hidden, setHidden] = useState(false);

  function undo(done) {
    const undone = undoSpoken(draftRef.current, done);
    if (!undone) {
      toast("That line was changed again, so nothing was undone.");
      return;
    }
    onUndone(done.row?.key ?? done.after.key);
    change(() => undone);
  }

  // The recordings after one that just moved the last line are about what it left.
  function passOn({ about }, last, behind) {
    for (const later of behind) later.about.last = lastFor(later.about.last, about.last, last);
  }

  function onHeard(clip, text, behind) {
    setNothingHeard(clip.by === "hold" && !text.trim());
    const { draft, changes, last } = hearClip(draftRef.current, text, { about: clip.about, ...where(), makeKey });
    passOn(clip, last, behind);
    if (!changes.length) return;
    onChanges(changes);
    change(() => draft);
    for (const done of changes) {
      if (!TOAST_TEXT[done.type]) continue;
      const action = done.type === "customer" ? { label: "Change", onClick: onChangeCustomer } : { label: "Undo", onClick: () => undo(done) };
      toast(TOAST_TEXT[done.type](done), { action, timeout: 8000 });
    }
    // Words that were not clear don't count, so chatter in the shop can't keep the microphone on.
    if (changes.some(({ type }) => type !== "heard" && type !== "finish")) voice.noteChange();
  }

  const voice = useVoice({
    disabled,
    getAbout: () => ({ ask, last: draftRef.current.rows.at(-1) ?? null }),
    onHeard,
    onSkipped: (clip, behind) => passOn(clip, null, behind),
    onLost: () => change((prev) => ({ ...prev, heard: [...(prev.heard ?? []), { key: makeKey(), lost: 1 }] })),
    // The microphone goes off as soon as someone says so. What was said before that can still be on its way.
    onWords(text) {
      if (readSpoken(text, where()).some(({ type }) => type === "finish")) voice.end();
    },
  });
  const { status, gesture, stopReason } = voice;

  useEffect(() => {
    if (status !== "starting") return;
    setNothingHeard(false);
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

  return { voice, micNotice: hidden ? null : nothingHeard ? NOTHING_HEARD : MIC_NOTICES[stopReason] ?? null, micFailed: !nothingHeard && stopReason !== "hold_again", hideMicNotice: () => setHidden(true) };
}
