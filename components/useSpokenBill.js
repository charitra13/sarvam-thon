"use client";

import { useEffect, useState } from "react";
import { hearClip, undoSpoken } from "../lib/spoken-bill.js";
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
// come back before the next render. `where` is what a spoken answer needs to know about the screen.
export function useSpokenBill({ draftRef, change, where, makeKey, disabled, onChanges, onUndone, onChangeCustomer, onListen, onEnd }) {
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

  function onHeard({ text, by }) {
    setNothingHeard(by === "hold" && !text.trim());
    const { draft, changes } = hearClip(draftRef.current, text, { ...where(), makeKey });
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
    if (changes.some(({ type }) => type === "finish")) voice.end();
  }

  const voice = useVoice({ onHeard, disabled });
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
