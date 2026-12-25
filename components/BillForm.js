"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveBillAction } from "../app/actions.js";
import { validateBill } from "../lib/bill.js";
import { buildIndex } from "../lib/catalog.js";
import {
  DRAFT_KEY,
  activeQuestion,
  addLineRow,
  answerFromText,
  buildBillPayload,
  chooseCustomer,
  computeBillSummary,
  createDraft,
  editRowQty,
  editRowRate,
  editRowUnit,
  findErrorRowIndex,
  hasDraftConflict,
  isDraftEmpty,
  markCustomer,
  nextQuestion,
  pickRowItem,
  removeRow,
  restoreDraft,
  serializeDraft,
  markRowOnce,
} from "../lib/draft.js";
import { whatIsLeft } from "../lib/left.js";
import { activeAsk, customersFor } from "../lib/spoken-bill.js";
import BillNotices from "./BillNotices.js";
import BillRow, { rowGrid } from "./BillRow.js";
import { FinalActions, LineEntry, RunningTotal } from "./Composer.js";
import CustomerField from "./CustomerField.js";
import FinalBill from "./FinalBill.js";
import MicButton from "./MicButton.js";
import { preventEnterSave } from "./RowPicker.js";
import { formatBillDate, formatMoney } from "./format.js";
import { useDock } from "./useDock.js";
import { useSpokenBill } from "./useSpokenBill.js";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Toaster, closeToasts } from "@/components/ui/toast.js";

// How long after someone last scrolled or tapped the bill they are taken to be reading it.
const READING_MS = 8000;

function makeUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

let rowSeq = 0;
function makeRowKey() {
  rowSeq += 1;
  return `row-${Date.now().toString(36)}-${rowSeq}`;
}

function readStoredDraft() {
  try {
    return window.localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

function writeStoredDraft(draft) {
  const text = isDraftEmpty(draft) ? null : serializeDraft(draft);
  try {
    if (text === null) {
      window.localStorage.removeItem(DRAFT_KEY);
    } else {
      window.localStorage.setItem(DRAFT_KEY, text);
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
  return text;
}

function clearStoredDraft() {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function mergeById(base, extra) {
  if (!extra.length) return base;
  const seen = new Map();
  for (const item of base) seen.set(item.id, item);
  for (const item of extra) seen.set(item.id, item);
  return [...seen.values()];
}

// Where to go when one of a list is removed: the one after it, or else the one before.
function keyBeside(list, key) {
  const at = list.findIndex((entry) => entry.key === key);
  return (list[at + 1] ?? list[at - 1])?.key;
}

function describeAdded(row) {
  const name = row.name || row.heard;
  if (row.status === "ask") return `Added: ${name}. Needs an answer, ${row.choices.length} choices. Type 1 to ${row.choices.length} and press Enter to pick.`;
  if (row.status === "none") return `Added: ${name}. No match found.`;
  return `Added: ${[name, row.qty != null ? `qty ${row.qty}` : "quantity needed", row.unit_price == null && "rate needed"].filter(Boolean).join(", ")}.`;
}

export default function BillForm({
  items: initialItems,
  categories: initialCategories,
  aliases,
  customers: initialCustomers,
  initialCustomerId = null,
  fromBill = null,
  defaultDate,
}) {
  const router = useRouter();
  const baseId = useId();
  const customerInputId = `${baseId}-customer`;
  const lineInputId = `${baseId}-line`;

  const [extraItems, setExtraItems] = useState([]);
  const [extraCategories, setExtraCategories] = useState([]);
  const [extraCustomers, setExtraCustomers] = useState([]);

  const allItems = useMemo(() => mergeById(initialItems, extraItems), [initialItems, extraItems]);
  const categories = useMemo(
    () => [...new Set([...initialCategories, ...extraCategories])].sort(),
    [initialCategories, extraCategories],
  );
  const allCustomers = useMemo(
    () => mergeById(initialCustomers, extraCustomers).sort((a, b) => a.name.localeCompare(b.name, "en-IN")),
    [initialCustomers, extraCustomers],
  );

  const itemsById = useMemo(() => new Map(allItems.map((item) => [item.id, item])), [allItems]);
  const customersById = useMemo(() => new Map(allCustomers.map((c) => [c.id, c])), [allCustomers]);
  // Not on the server: a bill has no lines there yet, and this takes about 100 ms of its time.
  const index = useMemo(() => (typeof window === "undefined" ? null : buildIndex(allItems, aliases)), [allItems, aliases]);

  // Lines are added, then it ends: "settle" while something is left, "final" once nothing was.
  const [stage, setStage] = useState("add");
  const [draft, setDraft] = useState(() => ({
    save_key: "",
    customer_id: null,
    invoice_no: "",
    invoice_date: defaultDate,
    from_bill: null,
    rows: [],
  }));
  const [ready, setReady] = useState(false);
  const [restoredBanner, setRestoredBanner] = useState(false);
  const [conflict, setConflict] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [lineText, setLineText] = useState("");
  const [pickerState, setPickerState] = useState({ key: null, autoFocus: false });
  const [searching, setSearching] = useState([]); // lines, or "customer", whose open search has words in it
  const [guideKey, setGuideKey] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const [saveError, setSaveError] = useState("");
  const [errorRowIdx, setErrorRowIdx] = useState(null);
  const [savedElsewhere, setSavedElsewhere] = useState(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(0);

  // The bill as it is now. Several recordings can come back before the next render.
  const draftRef = useRef(draft);
  // Whoever last added something by voice should not get the phone's keyboard.
  const byVoiceRef = useRef(false);
  const pointerRef = useRef(null); // "touch" or "mouse" for the last press, null for a key
  const touchedAtRef = useRef(0);
  const mayScrollRef = useRef(true); // only a spoken change can be told not to
  const showKeyRef = useRef(null);
  const goOnRef = useRef(false); // Enter in a field asks for the next thing left
  const didInitRef = useRef(false);
  const readyRef = useRef(false);
  const savedRef = useRef(false);
  const storedRef = useRef(null); // the draft as this tab last stored it
  const savingRef = useRef(false);
  const askRef = useRef(null); // the question on the screen
  const announceSeqRef = useRef(0);

  const customerRef = useRef(null);
  const billDateRef = useRef(null);
  const billNoRef = useRef(null);
  const lineInputRef = useRef(null);
  const rowRefs = useRef(new Map());
  const linesRef = useRef(null);
  const finalRef = useRef(null);
  // A notice that makes the bar taller must not hide the newest line.
  const dockRef = useDock((grown) => {
    if (stage !== "final" && isEndInView(grown)) window.scrollBy(0, grown);
  });
  const resetRef = useRef(null); // Start over, or Keep once it asks
  const findFocusRef = useRef(null); // finds what gets the focus next
  const lastQuestionRef = useRef(null);
  const [inField, setInField] = useState(false);

  const change = useCallback((next) => {
    draftRef.current = next(draftRef.current);
    setDraft(draftRef.current);
    setSaveError("");
    setErrorRowIdx(null);
  }, []);
  const changeRow = useCallback((key, next) => {
    change((prev) => ({ ...prev, rows: prev.rows.map((row) => (row.key === key ? next(row) : row)) }));
  }, [change]);

  // A new item or customer changes the bill once the server has it, so a save has to wait for it.
  const whileAdding = useCallback(async (request) => {
    setAdding((n) => n + 1);
    try {
      return await request;
    } finally {
      setAdding((n) => n - 1);
    }
  }, []);

  const announce = useCallback((message) => {
    announceSeqRef.current += 1;
    setAnnouncement(announceSeqRef.current % 2 === 0 ? `${message} ` : message);
  }, []);

  const registerRowEl = useCallback((key, handle) => {
    if (handle) rowRefs.current.set(key, handle);
    else rowRefs.current.delete(key);
  }, []);

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;

    const raw = readStoredDraft();
    const restored = restoreDraft(raw, {
      itemsById,
      index,
      customersById,
      defaultDate,
      makeKey: makeUuid,
    });

    if (restored && !isDraftEmpty(restored)) {
      const conflictKind = hasDraftConflict(restored, { fromBill, initialCustomerId });
      change(() => restored);
      if (conflictKind) {
        setConflict(conflictKind);
      } else {
        setRestoredBanner(true);
      }
      announce("Restored your unfinished bill.");
    } else {
      const fresh = createDraft({
        defaultDate,
        customerId: initialCustomerId,
        saveKey: makeUuid(),
        fromBill,
        makeKey: makeRowKey,
      });
      change(() => fresh);
      if (initialCustomerId && !fromBill) {
        requestAnimationFrame(() => lineInputRef.current?.focus());
      }
    }

    readyRef.current = true;
    setReady(true);
  }, [itemsById, index, customersById, defaultDate, fromBill, initialCustomerId, announce, change]);

  const selectedCustomer = draft.customer_id != null ? customersById.get(draft.customer_id) ?? null : null;

  // The newest question comes first, until the bill has ended and guideKey takes them from the top.
  const question = activeQuestion(draft.rows, { guideKey, pickerKey: pickerState.key });
  const questionKey = question?.key ?? null;
  const charges = draft.charges ?? [];
  const summary = useMemo(() => computeBillSummary(draft.rows, draft.charges), [draft.rows, draft.charges]);

  const mayOpenKeyboard = () => !byVoiceRef.current || pointerRef.current !== "touch";
  const focusLineBox = useCallback(() => {
    if (!mayOpenKeyboard()) return;
    requestAnimationFrame(() => (lineInputRef.current ? lineInputRef.current.focus() : finalRef.current?.focus({ preventScroll: true })));
  }, []);

  // For a button that goes away with the focus on it. A tap must not open the phone's keyboard or move the page.
  const passFocus = useCallback((find) => {
    findFocusRef.current = find;
  }, []);
  // Without its last line a final bill goes back to the line box, which is only there after one more render.
  useEffect(() => {
    const el = findFocusRef.current?.();
    if (!el) return;
    findFocusRef.current = null;
    if (document.activeElement !== document.body || (pointerRef.current === "touch" && el.matches("input"))) return;
    el.focus({ preventScroll: Boolean(pointerRef.current) });
  });

  // After a tap on something in a row that then goes away.
  const focusAfter = useCallback((key) => {
    if (byVoiceRef.current) requestAnimationFrame(() => rowRefs.current.get(key)?.el?.focus({ preventScroll: true }));
    else focusLineBox();
  }, [focusLineBox]);

  // Brings the row that just changed into view once it is on the page. After an answer that is the next
  // question, which can be anywhere on a long bill.
  useEffect(() => {
    const nextKey = lastQuestionRef.current && questionKey !== lastQuestionRef.current ? questionKey : null;
    if (mayScrollRef.current) rowRefs.current.get(showKeyRef.current ?? nextKey)?.el?.scrollIntoView({ block: "nearest" });
    lastQuestionRef.current = questionKey;
    showKeyRef.current = null;
    mayScrollRef.current = true;
  }, [draft, questionKey]);

  useEffect(() => {
    const touched = (event) => {
      if (event.type === "pointerdown" || event.type === "keydown") pointerRef.current = event.pointerType ?? null;
      if (event.type === "wheel" || event.type === "touchmove" || linesRef.current?.contains(event.target)) touchedAtRef.current = Date.now();
    };
    const listeners = new AbortController();
    for (const type of ["pointerdown", "touchmove", "wheel", "keydown"]) window.addEventListener(type, touched, { passive: true, signal: listeners.signal });
    return () => listeners.abort();
  }, []);

  const isInField = () => {
    const field = document.activeElement;
    if (!field?.matches("input, select")) return false;
    return field === lineInputRef.current ? Boolean(field.value.trim()) : !dockRef.current?.contains(field);
  };

  const isEndInView = (covered = 0) => linesRef.current.getBoundingClientRect().bottom <= dockRef.current.getBoundingClientRect().top + covered + 80;

  // A new line comes into view when the end of the bill already was, or when nobody is reading further up.
  function mayScroll() {
    if (isInField() && document.activeElement !== lineInputRef.current) return false;
    return isEndInView() || Date.now() - touchedAtRef.current > READING_MS;
  }

  // The question as it is now: a customer who is still being added answers the one from when that began.
  const askedCustomer = draft.heard_customer;
  const selectCustomer = useCallback((customer) => {
    change((prev) => chooseCustomer(prev, customer, askedCustomer));
    customerRef.current?.close();
    announce(`Customer set to ${customer.name}.`);
    focusLineBox();
  }, [change, announce, focusLineBox, askedCustomer]);

  // For a typed line. Spoken ones come through useSpokenBill.
  const addLine = useCallback((text) => {
    const [added] = addLineRow(index, [], text, makeRowKey());
    if (!added) return;
    change((prev) => ({ ...prev, rows: [...prev.rows, added] }));
    setGuideKey(null);
    announce(describeAdded(added));
    showKeyRef.current = added.key;
  }, [index, change, announce]);

  const { voice, micNotice, micFailed, hideMicNotice } = useSpokenBill({
    draft,
    draftRef,
    change,
    askRef,
    where: () => ({
      index,
      customers: allCustomers,
      isPicking: (key) => pickerState.key === key || searching.includes(key),
      // An empty field is waiting to be filled, and voice can do that too.
      isTyping: (key) => Boolean(document.activeElement?.value) && [`qty-${key}`, `unit-${key}`, `rate-${key}`].includes(document.activeElement.id),
    }),
    makeKey: makeRowKey,
    disabled: !ready || saving,
    onChanges(changes) {
      byVoiceRef.current = true;
      mayScrollRef.current = mayScroll();
      const said = [];
      for (const { type, row, after, name, byHand } of changes) {
        if (type === "line") {
          setGuideKey(null);
          said.push(describeAdded(row));
        }
        if (type === "line" || type === "qty" || type === "rate") showKeyRef.current = (row ?? after).key;
        // Closes the form for a customer heard before, and one still being added no longer goes on the bill.
        if (type === "customer" || (type === "ask_customer" && !byHand)) customerRef.current?.close();
        if (type === "ask_customer") {
          said.push(`Heard customer ${name}. Choose the customer.`);
          if (!byHand && !customersFor(allCustomers, name).length) customerRef.current?.add(name, { focus: false });
        }
        if (type === "heard") said.push("Some words were not clear. They are above the line box.");
      }
      if (said.length) announce(said.join(" "));
    },
    onUndone(key) {
      announce("Undone.");
      showKeyRef.current = key;
    },
    onChangeCustomer: () => customerRef.current?.search(),
    onListen() {
      byVoiceRef.current = true;
      setStage("add");
      setGuideKey(null);
    },
    onEnd: () => setStage((now) => (now === "add" ? "settle" : now)),
  });

  // What a lone 1, 2 or 3 answers, and "pehla" by voice. A recording that failed takes the place of the
  // customer's choices, and nobody can answer what they can't see.
  const openAsk = activeAsk(draft, { customers: allCustomers, guideKey, pickerKey: pickerState.key });
  const ask = openAsk?.customer && voice.clips.some(({ status }) => status === "failed") ? null : openAsk;
  useEffect(() => {
    askRef.current = ask;
  });
  const customerQuestion = draft.heard_customer && {
    name: draft.heard_customer.name,
    choices: customersFor(allCustomers, draft.heard_customer.name),
    numbered: Boolean(ask?.customer),
  };
  const answers = ask && `1${ask.choices.length > 1 ? `–${ask.choices.length}` : ""}`;
  const answerHint = ask && `${answers} for ${ask.row ? `line ${draft.rows.indexOf(ask.row) + 1}` : "customer"}`;

  useEffect(() => {
    if (!readyRef.current || savedRef.current) return;
    storedRef.current = writeStoredDraft({ ...draft, unwritten: voice.clips.length });
  }, [draft, voice.clips.length]);

  const left = whatIsLeft(draft, { clips: voice.clips, adding: adding > 0, typed: Boolean(lineText.trim()), searching });
  const next = left[0];

  function goTo({ kind, key, field }, { focus }) {
    const row = rowRefs.current.get(key);
    const box = (el) => el?.querySelector('[data-choice], input[type="search"]');
    if (kind === "question") {
      setGuideKey(key);
      row?.el?.scrollIntoView({ block: "nearest" });
      if (!focus) return;
      // The line box takes the number; a line without choices has its own search.
      const takesNumber = lineInputRef.current && row?.el?.querySelector("[data-choice]");
      if (takesNumber && byVoiceRef.current) row.el.focus({ preventScroll: true });
      else (takesNumber ? lineInputRef.current : box(row?.el))?.focus({ preventScroll: true });
    } else if (kind === "search" && row) {
      if (!focus) return;
      box(row.el)?.scrollIntoView({ block: "nearest" });
      box(row.el)?.focus({ preventScroll: true });
    } else if (kind === "missing") {
      row?.el?.scrollIntoView({ block: "nearest" });
      if (focus) (field === "rate" ? row?.rateInput : row?.qtyInput)?.focus({ preventScroll: true });
    } else if (kind === "charge") {
      const el = finalRef.current?.querySelector(`[data-charge="${key}"]`);
      el?.scrollIntoView({ block: "nearest" });
      if (focus) el?.querySelectorAll("input")[field === "name" ? 0 : 1].focus({ preventScroll: true });
    } else if (key === "customer" && !draft.heard_customer) {
      if (focus) customerRef.current?.search();
      else customerRef.current?.show();
    } else if (kind === "typed" && focus) lineInputRef.current?.focus();
  }

  function handleDone() {
    byVoiceRef.current = false;
    setStage("settle");
    if (next) goTo(next, { focus: true });
  }

  // Goes through what is left, once the microphone is off and every recording is on the bill: until then an
  // answer can still be on its way to the question on the screen. It also waits while someone is typing in a
  // field, or the first digit of a quantity would already count as done.
  const nothingToSettle = !draft.rows.length && !left.some(({ kind }) => kind === "heard");
  const nextId = next ? `${next.kind} ${next.key} ${next.field}` : "";
  useEffect(() => {
    if (stage === "add") return;
    setInField(isInField());
    if (!voice.settled) setStage("settle");
    else if (nothingToSettle) setStage("add");
    else if (stage === "final") {
      if (next?.kind === "question") setStage("settle"); // it is answered in the line box
    } else {
      const first = left.find(({ kind }) => kind === "question");
      if (first) setGuideKey(first.key);
      if (isInField()) return;
      if (next) goTo(next, { focus: goOnRef.current });
      else setStage("final");
      goOnRef.current = false;
    }
  }, [stage, voice.settled, nextId, nothingToSettle, inField, guideKey === null]);

  useEffect(() => {
    if (stage !== "final") return;
    announce(`Final bill. Total ${formatMoney(summary.total)}.`);
    finalRef.current?.focus({ preventScroll: true });
    // The bar has changed height, and the page's scroll padding follows a frame later.
    requestAnimationFrame(() => requestAnimationFrame(() => finalRef.current?.scrollIntoView({ block: "end" })));
  }, [stage]);

  const handleTogglePicker = useCallback((key, open) => {
    setPickerState(open ? { key, autoFocus: true } : { key: null, autoFocus: false });
    if (!open) focusAfter(key);
  }, [focusAfter]);
  const handleSearching = useCallback((key, typed) => {
    setSearching((keys) => (keys.includes(key) === typed ? keys : typed ? [...keys, key] : keys.filter((other) => other !== key)));
  }, []);
  const closePicker = useCallback((key) => {
    setPickerState((prev) => (prev.key === key ? { key: null, autoFocus: false } : prev));
  }, []);

  const handleQtyChange = useCallback((key, value) => changeRow(key, (row) => editRowQty(row, value)), [changeRow]);
  const handleUnitChange = useCallback((key, value) => changeRow(key, (row) => editRowUnit(row, value)), [changeRow]);
  const handleRateChange = useCallback((key, value) => changeRow(key, (row) => editRowRate(row, value)), [changeRow]);

  const handlePickItem = useCallback((key, item) => {
    changeRow(key, (row) => pickRowItem(row, item));
    closePicker(key);
    announce(`Selected ${item.name}.`);
    focusAfter(key);
  }, [changeRow, closePicker, announce, focusAfter]);

  const handleCreateItem = useCallback((key, rawItem) => {
    const slimItem = {
      id: rawItem.id,
      name: rawItem.name,
      unit: rawItem.unit,
      sell_price: rawItem.sell_price,
    };
    setExtraItems((prev) => [...prev, slimItem]);
    if (rawItem.category) setExtraCategories((prev) => [...prev, rawItem.category]);
    if (key) handlePickItem(key, slimItem);
  }, [handlePickItem]);

  const handleUseOnce = useCallback((key, name) => {
    changeRow(key, (row) => markRowOnce(row, name));
    closePicker(key);
    announce(`Marked line for this bill only: ${String(name ?? "").trim() || "item"}.`);
    focusAfter(key);
  }, [changeRow, closePicker, announce, focusAfter]);

  const handleRemove = useCallback((key) => {
    const beside = keyBeside(draftRef.current.rows, key);
    change((prev) => ({ ...prev, rows: removeRow(prev.rows, key) }));
    closePicker(key);
    announce("Removed line.");
    passFocus(() => rowRefs.current.get(beside)?.removeButton ?? lineInputRef.current);
  }, [change, closePicker, announce, passFocus]);

  function submitLine() {
    byVoiceRef.current = false;
    hideMicNotice();
    const answer = answerFromText(ask, lineText);
    if (!answer) addLine(lineText);
    else if (ask.row) handlePickItem(ask.row.key, answer);
    else selectCustomer(answer);
    setLineText("");
    lineInputRef.current?.focus();
  }

  const setCharges = (edit) => change((prev) => ({ ...prev, charges: edit(prev.charges ?? []) }));

  function handleAddCharge() {
    const key = makeRowKey();
    setCharges((list) => [...list, { key, name: "", amount: "" }]);
    requestAnimationFrame(() => {
      finalRef.current?.querySelector(`[data-charge="${key}"] input`)?.focus({ preventScroll: true });
      finalRef.current?.scrollIntoView({ block: "end" });
    });
  }

  function handleRemoveCharge(key) {
    const beside = keyBeside(charges, key);
    setCharges((list) => list.filter((charge) => charge.key !== key));
    passFocus(() => finalRef.current?.querySelector(beside ? `[data-charge="${beside}"] button` : "[data-add-charge]") ?? lineInputRef.current);
  }

  function dismissHeard(key) {
    change((prev) => ({ ...prev, heard: prev.heard.filter((entry) => entry.key !== key) }));
    passFocus(() => lineInputRef.current);
  }

  function dismissCustomerQuestion() {
    change((prev) => ({ ...prev, heard_customer: null }));
    passFocus(() => lineInputRef.current);
  }

  function askReset(asking) {
    setConfirmReset(asking);
    passFocus(() => resetRef.current);
  }

  // Leaves nothing of the bill before: not its open forms, and not recordings still on their way.
  function startBill(fresh) {
    voice.reset();
    closeToasts();
    hideMicNotice({ atOnce: true });
    change(() => fresh);
    setStage("add");
    setRestoredBanner(false);
    setConflict(null);
    setConfirmReset(false);
    customerRef.current?.close();
    setPickerState({ key: null, autoFocus: false });
    setGuideKey(null);
    setSavedElsewhere(null);
  }

  function handleStartOver() {
    clearStoredDraft();
    startBill(createDraft({ defaultDate, customerId: null, saveKey: makeUuid(), makeKey: makeRowKey }));
    setLineText("");
    announce("Started a new empty bill.");
    if (mayOpenKeyboard()) requestAnimationFrame(() => document.getElementById(customerInputId)?.focus());
  }

  function handleAcceptConflict() {
    startBill(conflict === "from"
      ? createDraft({ defaultDate, saveKey: makeUuid(), fromBill, makeKey: makeRowKey })
      : createDraft({ defaultDate, customerId: initialCustomerId, saveKey: makeUuid(), makeKey: makeRowKey }));
    if (conflict === "customer") focusLineBox();
  }

  function focusRowProblem(idx, message) {
    setErrorRowIdx(idx);
    const handle = rowRefs.current.get(draft.rows[idx]?.key);
    if (!handle) return;
    handle.el?.scrollIntoView({ block: "center" });
    if (message.includes("quantity")) handle.qtyInput?.focus();
    else if (message.includes("rate")) handle.rateInput?.focus();
  }

  function goToNextQuestion() {
    const open = nextQuestion(draft.rows, guideKey === null ? null : questionKey);
    if (open) goTo({ kind: "question", key: open.key }, { focus: true });
  }

  async function handleSave(newSaveKey) {
    if (savingRef.current || stage !== "final" || !voice.settled) return;
    setSaveError("");
    setErrorRowIdx(null);
    setSavedElsewhere(null);

    if (next) {
      goTo(next, { focus: true });
      return;
    }

    const saveKey = newSaveKey || draft.save_key || makeUuid();
    if (saveKey !== draft.save_key) change((prev) => ({ ...prev, save_key: saveKey }));

    const payload = buildBillPayload({ ...draft, save_key: saveKey });
    const checked = validateBill(payload);
    if (checked.error) {
      setSaveError(checked.error);
      const rowIdx = findErrorRowIndex(checked.error);
      if (rowIdx !== null) focusRowProblem(rowIdx, checked.error);
      else if (checked.error.includes("date")) billDateRef.current?.focus();
      else if (checked.error.includes("number")) billNoRef.current?.focus();
      return;
    }

    // An undo from here on would change the screen but not the saved bill.
    closeToasts();
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await saveBillAction(payload);
      if (result?.error) {
        setSaveError(result.error);
        savingRef.current = false;
        setSaving(false);
        return;
      }
      if (result?.changed) {
        setSavedElsewhere(result.id);
        savingRef.current = false;
        setSaving(false);
        return;
      }
      if (result?.id) {
        savedRef.current = true;
        // Another tab may have added to it since.
        if (readStoredDraft() === storedRef.current) clearStoredDraft();
        // Replace, so Back does not reopen the filled-in form and invite a second save.
        router.replace(result.already_saved ? `/invoices/${result.id}?already=1` : `/invoices/${result.id}`);
        router.refresh(); // so Back does not show pages from before this bill
        return;
      }
      setSaveError("Could not save the bill. Try again.");
      savingRef.current = false;
      setSaving(false);
    } catch {
      setSaveError("Could not reach the server. Your bill is still here. Check your connection or sign in, then retry.");
      savingRef.current = false;
      setSaving(false);
    }
  }

  const watchField = () => requestAnimationFrame(() => setInField(isInField()));

  const conflictCustomer = initialCustomerId != null ? customersById.get(initialCustomerId) : null;
  const canStartOver = ready && !isDraftEmpty(draft);

  const banner = "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand/40 bg-brand/6 px-5 py-3.5";

  return (
    // A finger needs 44px. The bill has many small controls, so they all grow here. While it is being saved
    // nothing can change, or the change would be on neither the saved bill nor the next one.
    <div className="@container/bill flex flex-1 flex-col gap-4 max-md:[&_[data-slot=button]]:min-h-11 max-md:[&_[data-slot=input]]:min-h-11 pointer-coarse:[&_[data-slot=button]]:min-h-11 pointer-coarse:[&_[data-slot=input]]:min-h-11" onFocus={watchField} onBlur={watchField} inert={saving}>
      <Toaster className="-mb-4" />
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {conflict && (
        <div className={banner} role="region" aria-label="Unfinished bill">
          <span>
            {conflict === "from" && fromBill
              ? `You have an unfinished bill. Keep it, or start a corrected copy of bill ${fromBill.label}?`
              : `You have an unfinished bill. Keep it, or start a new bill for ${conflictCustomer?.name ?? "this customer"}?`}
          </span>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setConflict(null)}>Keep unfinished bill</Button>
            <Button onClick={handleAcceptConflict}>
              {conflict === "from" ? "Start corrected copy" : "Start new bill"}
            </Button>
          </div>
        </div>
      )}

      {!conflict && restoredBanner && (
        <div className={banner} role="region" aria-label="Restored bill">
          <span>
            Restored your unfinished bill.
            {draft.invoice_date !== defaultDate && ` Its date is ${formatBillDate(draft.invoice_date) || "empty"}.`}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {draft.invoice_date !== defaultDate && (
              <Button variant="outline" onClick={() => change((prev) => ({ ...prev, invoice_date: defaultDate }))}>Use today’s date</Button>
            )}
            {confirmReset ? (
              <>
                <span>Clear this bill?</span>
                <Button variant="destructive" onClick={handleStartOver}>Clear bill</Button>
                <Button ref={resetRef} variant="outline" onClick={() => askReset(false)}>Keep</Button>
              </>
            ) : (
              <Button ref={resetRef} variant="outline" onClick={() => askReset(true)}>Start over</Button>
            )}
          </div>
        </div>
      )}

      {draft.from_bill && (
        <div className="rounded-lg border bg-muted px-5 py-3.5" role="note">
          Corrected copy of bill {draft.from_bill.label}. Paper bill number is left empty.
        </div>
      )}

      {/* The customer list hangs out of this card, so it must not clip. */}
      <Card className="overflow-visible" role="region" aria-label="Bill details">
        <div className="grid items-start gap-4 px-5 py-1 @2xl/bill:grid-cols-[minmax(0,1.8fr)_minmax(9rem,1fr)_minmax(9rem,1fr)]">
          <CustomerField
            ref={customerRef}
            id={customerInputId}
            customer={selectedCustomer}
            customers={allCustomers}
            whileAdding={whileAdding}
            onSelect={selectCustomer}
            onEdit={() => {
              draftRef.current = markCustomer(draftRef.current);
            }}
            onAdded={(added) => setExtraCustomers((prev) => [...prev, added])}
            onTyped={handleSearching}
          />

          <Field>
            <FieldLabel htmlFor={`${baseId}-date`}>Bill date</FieldLabel>
            <Input
              ref={billDateRef}
              id={`${baseId}-date`}
              type="date"
              value={draft.invoice_date}
              onChange={(e) => change((prev) => ({ ...prev, invoice_date: e.target.value }))}
              onKeyDown={preventEnterSave}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor={`${baseId}-number`}>Paper bill number (optional)</FieldLabel>
            <Input
              ref={billNoRef}
              id={`${baseId}-number`}
              type="text"
              maxLength={40}
              placeholder="Optional"
              value={draft.invoice_no}
              onChange={(e) => change((prev) => ({ ...prev, invoice_no: e.target.value }))}
              onKeyDown={preventEnterSave}
            />
          </Field>
        </div>
      </Card>

      <Card
        ref={linesRef}
        className="gap-0 overflow-visible py-0"
        role="region"
        aria-label="Bill lines"
        onKeyDown={(e) => {
          // Enter in a quantity or rate moves on to what is left.
          if (stage !== "settle" || e.key !== "Enter" || !e.target.matches("[id^=qty-], [id^=unit-], [id^=rate-]")) return;
          goOnRef.current = true;
          e.target.blur();
        }}
      >
        <div className={cn(rowGrid, "grid rounded-t-lg border-b bg-muted px-5 py-2.5 text-xs font-medium text-muted-foreground @max-2xl/bill:hidden")} aria-hidden="true">
          <span>No.</span>
          <span>Item</span>
          <span className="text-right">Qty</span>
          <span>Unit</span>
          <span className="text-right">Rate (₹)</span>
          <span className="text-right">Amount</span>
          <span />
        </div>

        {draft.rows.length === 0 ? (
          <div className="mx-auto max-w-md px-5 py-10 text-center text-muted-foreground">
            {ready ? (
              <>
                <p className="font-medium text-foreground">No lines yet</p>
                <p className="mt-1">Tap Speak and say “party” with the customer’s name, then each item. To speak just one item, hold the button. You can also type a line below.</p>
              </>
            ) : "Loading bill…"}
          </div>
        ) : (
          <ol>
            {draft.rows.map((row, idx) => (
              <BillRow
                key={row.key}
                row={row}
                rowIndex={idx}
                isActive={questionKey === row.key}
                isShortcutTarget={ask?.row?.key === row.key}
                hasSaveError={errorRowIdx === idx}
                saveErrorText={errorRowIdx === idx ? saveError : ""}
                pickerOpen={pickerState.key === row.key}
                pickerAutoFocus={pickerState.key === row.key && pickerState.autoFocus}
                allItems={allItems}
                categories={categories}
                index={index}
                onTogglePicker={handleTogglePicker}
                onPickerTyped={handleSearching}
                onQtyChange={handleQtyChange}
                onUnitChange={handleUnitChange}
                onRateChange={handleRateChange}
                onPickItem={handlePickItem}
                onUseOnce={handleUseOnce}
                whileAdding={whileAdding}
                onCreateItem={handleCreateItem}
                onRemove={handleRemove}
                registerRowEl={registerRowEl}
              />
            ))}
          </ol>
        )}
      </Card>

      {canStartOver && !restoredBanner && stage !== "final" && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {confirmReset ? (
            <>
              <span>Clear this bill?</span>
              <Button ref={resetRef} variant="outline" onClick={() => askReset(false)}>Keep</Button>
              <Button variant="destructive" onClick={handleStartOver}>Clear bill</Button>
            </>
          ) : (
            <Button ref={resetRef} variant="ghost" className="text-muted-foreground" onClick={() => askReset(true)}>Start over</Button>
          )}
        </div>
      )}

      {(stage === "final" || charges.length > 0) && (
        <FinalBill
          ref={finalRef}
          final={stage === "final"}
          left={left}
          customer={selectedCustomer}
          summary={summary}
          charges={charges}
          onAddCharge={handleAddCharge}
          onEditCharge={(key, edit) => setCharges((list) => list.map((charge) => (charge.key === key ? { ...charge, ...edit } : charge)))}
          onRemoveCharge={handleRemoveCharge}
        />
      )}

      <div
        ref={dockRef}
        role="region"
        aria-label={stage === "final" ? "Save bill" : "Add lines"}
        // With text about twice the size it would fill the screen, so there it comes after the bill instead.
        className="sticky bottom-0 z-10 mt-auto flex flex-col gap-3 rounded-t-lg border border-input bg-card px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-xs max-md:gap-2 max-md:px-4 @max-[12rem]/bill:static"
      >
        <BillNotices
          // On the final bill the field itself says what is missing while someone is in it. A search doesn't.
          left={stage === "add" || (stage === "final" && inField && next?.kind !== "search") ? null : left}
          micNotice={micNotice}
          micFailed={micFailed}
          clips={voice.clips}
          heard={draft.heard ?? []}
          customerQuestion={customerQuestion}
          saveError={stage === "final" && errorRowIdx === null ? saveError : ""}
          savedElsewhere={stage === "final" ? savedElsewhere : null}
          saving={saving}
          onShowLeft={() => goTo(next, { focus: true })}
          onRetryClip={voice.retry}
          onDiscardClip={voice.discard}
          onAddHeard={(key, text) => {
            dismissHeard(key);
            addLine(text);
          }}
          onDismissHeard={dismissHeard}
          onPickCustomer={selectCustomer}
          onSearchCustomer={() => customerRef.current?.search()}
          onNewCustomer={() => customerRef.current?.add(draft.heard_customer.name, { focus: true })}
          onDismissCustomer={() => {
            dismissCustomerQuestion();
            if (!customerQuestion.choices.length) customerRef.current?.close(); // its form
          }}
          onRetrySave={() => handleSave()}
          onSaveSeparately={() => handleSave(makeUuid())}
        />
        {/* The mic stays the same button when the final bill opens or closes: a finger can be holding it. */}
        <div className={cn("flex flex-wrap gap-3", stage === "final" ? "items-center" : "items-stretch")}>
          <MicButton {...voice} disabled={saving || !ready} quiet={stage === "final"} />
          {stage === "final" ? (
            <FinalActions
              disabled={saving || !ready}
              saving={saving}
              onAddMore={() => {
                setStage("add");
                focusLineBox();
              }}
              onSave={() => handleSave()}
            />
          ) : (
            <LineEntry
              inputRef={lineInputRef}
              inputId={lineInputId}
              text={lineText}
              onText={setLineText}
              onSubmit={submitLine}
              onPasteLines={(lines) => lines.forEach(addLine)}
              answerHint={answerHint}
              customer={selectedCustomer}
              onCustomer={() => customerRef.current?.search()}
            />
          )}
        </div>
        {stage !== "final" && (
          <RunningTotal
            voice={voice}
            summary={summary}
            onNextQuestion={goToNextQuestion}
            onDone={stage === "add" && voice.status === "off" && draft.rows.length > 0 ? handleDone : null}
          />
        )}
      </div>
    </div>
  );
}
