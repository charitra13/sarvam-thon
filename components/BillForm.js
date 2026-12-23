"use client";

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addCustomerAction, addItemAction, saveBillAction } from "../app/actions.js";
import { lineTotal, validateBill } from "../lib/bill.js";
import { buildIndex, findCandidates } from "../lib/catalog.js";
import {
  DRAFT_KEY,
  addLineRow,
  answerFromText,
  buildBillPayload,
  computeBillSummary,
  createDraft,
  editRowQty,
  editRowRate,
  editRowUnit,
  findErrorRowIndex,
  hasDraftConflict,
  isDraftEmpty,
  pickRowItem,
  removeRow,
  restoreDraft,
  serializeDraft,
  markRowOnce,
} from "../lib/draft.js";
import { formatBillDate, formatMoney } from "./format.js";
import styles from "./BillForm.module.css";

const normText = (value) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const digitsOnly = (value) => String(value ?? "").replace(/\D+/g, "");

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
  try {
    if (isDraftEmpty(draft)) {
      window.localStorage.removeItem(DRAFT_KEY);
    } else {
      window.localStorage.setItem(DRAFT_KEY, serializeDraft(draft));
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function clearStoredDraft() {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function stopWheel(e) {
  e.currentTarget.blur();
}

function preventEnterSave(e) {
  if (e.key === "Enter") e.preventDefault();
}

function mergeById(base, extra) {
  if (!extra.length) return base;
  const seen = new Map();
  for (const item of base) seen.set(item.id, item);
  for (const item of extra) seen.set(item.id, item);
  return [...seen.values()];
}

function RowPicker({
  row,
  rowIndex,
  allItems,
  categories,
  index,
  autoFocusSearch,
  onPickItem,
  onUseOnce,
  onCreateItem,
  onCancel,
}) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(-1);
  const [showAddForm, setShowAddForm] = useState(false);
  const [itemName, setItemName] = useState(row.name || row.heard || "");
  const [itemCategory, setItemCategory] = useState(categories[0] || "Uncategorized");
  const [itemUnit, setItemUnit] = useState(row.unit || "pc");
  const [itemRate, setItemRate] = useState(row.unit_price != null ? String(row.unit_price) : "");
  const [itemError, setItemError] = useState("");
  const [itemSaving, setItemSaving] = useState(false);
  const [onceName, setOnceName] = useState(row.name || row.heard || "");
  const searchRef = useRef(null);

  useEffect(() => {
    if (autoFocusSearch) searchRef.current?.focus();
  }, [autoFocusSearch]);

  const matches = useMemo(() => {
    const q = normText(query);
    if (!q) {
      return findCandidates(index, row.name || row.heard || "").candidates.map((c) => c.item);
    }
    const terms = q.split(" ");
    const direct = [];
    for (const item of allItems) {
      const hay = item.name.toLowerCase();
      if (terms.every((t) => hay.includes(t))) {
        direct.push(item);
        if (direct.length >= 25) break;
      }
    }
    if (direct.length > 0) return direct;
    return findCandidates(index, query).candidates.map((c) => c.item);
  }, [query, allItems, index, row.name, row.heard]);

  // With nothing typed, Enter must not pick an item by accident.
  useEffect(() => {
    setActiveIdx(query.trim() ? 0 : -1);
  }, [query]);

  async function handleAddItemSubmit(e) {
    e.preventDefault();
    if (itemSaving) return;
    setItemError("");
    const fd = new FormData();
    fd.set("name", itemName);
    fd.set("category", itemCategory);
    fd.set("unit", itemUnit);
    fd.set("sell_price", itemRate);

    setItemSaving(true);
    try {
      const result = await addItemAction(null, fd);
      if (result?.error) {
        setItemError(result.error);
        return;
      }
      if (result?.ok && result.item) {
        onCreateItem(row.key, result.item);
      } else {
        setItemError("Could not add the item.");
      }
    } catch {
      setItemError("Could not reach the server. Check your connection or sign in, then try again.");
    } finally {
      setItemSaving(false);
    }
  }

  function handleSearchKeyDown(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (matches.length) setActiveIdx((prev) => (prev + 1) % matches.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (matches.length) setActiveIdx((prev) => (prev <= 0 ? matches.length : prev) - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const picked = matches[activeIdx];
      if (picked) onPickItem(row.key, picked);
    } else if (e.key === "Escape" && row.status !== "none") {
      e.preventDefault();
      onCancel(row.key);
    }
  }

  return (
    <div className={styles.pickerBox} role="region" aria-label={`Choose item for line ${rowIndex + 1}`}>
      <div>
        <label className="field">
          Search all items
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Type item name to search"
            autoComplete="off"
          />
        </label>
        {matches.length > 0 ? (
          <ul className={styles.pickerResults} aria-label={`Matching items for line ${rowIndex + 1}`}>
            {matches.map((item, i) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`${styles.pickerItemBtn} ${i === activeIdx ? styles.pickerItemBtnActive : ""}`}
                  onClick={() => onPickItem(row.key, item)}
                >
                  <span>{item.name}</span>
                  <span className={styles.choiceMeta}>
                    {item.unit} · {Number(item.sell_price) > 0 ? formatMoney(Number(item.sell_price)) : "no rate"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.optionEmpty}>{query.trim() ? "No matching items." : "Nothing similar found. Search, or add it below."}</p>
        )}
      </div>

      <div className={styles.pickerDivider}>
        <div className={styles.inlineActions}>
          <button
            type="button"
            className={`btn ${styles.smallBtn}`}
            aria-expanded={showAddForm}
            onClick={() => setShowAddForm((open) => !open)}
          >
            {showAddForm ? "Hide new item form" : "Add as a new item"}
          </button>
          {row.status !== "none" && (
            <button type="button" className={`btn btn--ghost ${styles.smallBtn}`} onClick={() => onCancel(row.key)}>
              Cancel
            </button>
          )}
        </div>

        {showAddForm && (
          <form onSubmit={handleAddItemSubmit} className={styles.inlinePanel}>
            <p className={styles.inlinePanelTitle}>Add as a new item</p>
            <div className={styles.inlineFormGrid}>
              <label className="field">
                Item name
                <input
                  name="name"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  required
                  maxLength={200}
                  disabled={itemSaving}
                />
              </label>
              <label className="field">
                Category
                <select
                  name="category"
                  value={itemCategory}
                  onChange={(e) => setItemCategory(e.target.value)}
                  disabled={itemSaving}
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  {!categories.length && <option value="Uncategorized">Uncategorized</option>}
                </select>
              </label>
              <label className="field">
                Unit
                <input
                  name="unit"
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.target.value)}
                  required
                  maxLength={30}
                  disabled={itemSaving}
                />
              </label>
              <label className="field">
                Rate (₹)
                <input
                  name="sell_price"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={itemRate}
                  onChange={(e) => setItemRate(e.target.value)}
                  onWheel={stopWheel}
                  required
                  disabled={itemSaving}
                />
              </label>
            </div>
            {itemError && <div className="error" role="alert">{itemError}</div>}
            <div className={styles.inlineActions}>
              <button type="submit" className={`btn btn--red ${styles.smallBtn}`} disabled={itemSaving}>
                {itemSaving ? "Adding…" : "Save new item"}
              </button>
              <button type="button" className={`btn btn--ghost ${styles.smallBtn}`} onClick={() => setShowAddForm(false)} disabled={itemSaving}>
                Close
              </button>
            </div>
          </form>
        )}
      </div>

      <div className={styles.pickerDivider}>
        <div className={styles.onceRow}>
          <label className={`field ${styles.onceInputWrap}`}>
            Name for this bill only
            <input
              type="text"
              value={onceName}
              onChange={(e) => setOnceName(e.target.value)}
              onKeyDown={preventEnterSave}
              maxLength={200}
              placeholder="Item name"
            />
          </label>
          <button
            type="button"
            className={`btn ${styles.smallBtn}`}
            disabled={!onceName.trim()}
            onClick={() => onUseOnce(row.key, onceName)}
          >
            Use on this bill only
          </button>
        </div>
      </div>
    </div>
  );
}

const BillRow = memo(function BillRow({
  row,
  rowIndex,
  isShortcutTarget,
  hasSaveError,
  saveErrorText,
  pickerOpen,
  pickerAutoFocus,
  allItems,
  categories,
  index,
  onTogglePicker,
  onQtyChange,
  onUnitChange,
  onRateChange,
  onPickItem,
  onUseOnce,
  onCreateItem,
  onRemove,
  registerRowEl,
}) {
  const [qtyText, setQtyText] = useState(row.qty == null ? "" : String(row.qty));
  const [rateText, setRateText] = useState(row.unit_price == null ? "" : String(row.unit_price));
  const qtyFocusedRef = useRef(false);
  const rateFocusedRef = useRef(false);
  const qtyInputRef = useRef(null);
  const rateInputRef = useRef(null);
  const rowElRef = useRef(null);

  useEffect(() => {
    registerRowEl(row.key, {
      el: rowElRef.current,
      qtyInput: qtyInputRef.current,
      rateInput: rateInputRef.current,
    });
    return () => registerRowEl(row.key, null);
  }, [row.key, registerRowEl]);

  useEffect(() => {
    if (!qtyFocusedRef.current) setQtyText(row.qty == null ? "" : String(row.qty));
  }, [row.qty]);

  useEffect(() => {
    if (!rateFocusedRef.current) setRateText(row.unit_price == null ? "" : String(row.unit_price));
  }, [row.unit_price]);

  const amount = lineTotal(row);
  const needsQty = row.qty == null;
  const needsRate = row.unit_price == null;
  const showPicker = row.status === "none" || pickerOpen;
  const showAskChoices = row.status === "ask" && !pickerOpen;

  const rowClasses = [
    styles.row,
    row.status === "ask" ? styles.rowAsk : "",
    row.status === "none" ? styles.rowNone : "",
    row.status === "once" ? styles.rowOnce : "",
    hasSaveError ? styles.rowError : "",
  ].filter(Boolean).join(" ");

  const lineTitle = row.name || row.heard || "Unnamed line";

  return (
    <li ref={rowElRef} className={rowClasses} data-row-index={rowIndex}>
      <div className={styles.rowMain}>
        <div className={styles.rowNum}>{rowIndex + 1}</div>

        <div className={styles.rowItem}>
          <div className={styles.rowTitleLine}>
            <span className={styles.mobileRowNum}>#{rowIndex + 1}</span>
            <span className={styles.rowName}>{lineTitle}</span>
            {row.status === "ask" && <span className={`${styles.badge} ${styles.badgeAsk}`}>Needs answer</span>}
            {row.status === "none" && <span className={`${styles.badge} ${styles.badgeNone}`}>No match</span>}
            {row.status === "once" && <span className={`${styles.badge} ${styles.badgeOnce}`}>This bill only</span>}
          </div>
          <div className={styles.rowMetaLine}>
            {row.heard && <span className={styles.heard}>Typed: {row.heard}</span>}
            {(row.status === "sure" || row.status === "once") && !pickerOpen && (
              <button
                type="button"
                className={`btn btn--ghost ${styles.smallBtn}`}
                onClick={() => onTogglePicker(row.key, true)}
              >
                Change item
              </button>
            )}
          </div>
        </div>

        <div className={styles.cell}>
          <label className={styles.cellLabel} htmlFor={`qty-${row.key}`}>Qty</label>
          <input
            ref={qtyInputRef}
            id={`qty-${row.key}`}
            className={`input ${styles.numInput} ${needsQty ? styles.inputNeeded : ""}`}
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            aria-label={`Quantity for line ${rowIndex + 1}`}
            aria-invalid={needsQty || undefined}
            placeholder="Qty"
            value={qtyText}
            onFocus={() => { qtyFocusedRef.current = true; }}
            onBlur={() => {
              qtyFocusedRef.current = false;
              setQtyText(row.qty == null ? "" : String(row.qty));
            }}
            onChange={(e) => {
              setQtyText(e.target.value);
              onQtyChange(row.key, e.target.value);
            }}
            onWheel={stopWheel}
            onKeyDown={preventEnterSave}
          />
          {needsQty && <span className={styles.needMark}>Enter qty</span>}
        </div>

        <div className={styles.cell}>
          <label className={styles.cellLabel} htmlFor={`unit-${row.key}`}>Unit</label>
          <input
            id={`unit-${row.key}`}
            className="input"
            type="text"
            maxLength={30}
            aria-label={`Unit for line ${rowIndex + 1}`}
            placeholder="Unit"
            value={row.unit ?? ""}
            onChange={(e) => onUnitChange(row.key, e.target.value)}
            onKeyDown={preventEnterSave}
          />
        </div>

        <div className={styles.cell}>
          <label className={styles.cellLabel} htmlFor={`rate-${row.key}`}>Rate (₹)</label>
          <input
            ref={rateInputRef}
            id={`rate-${row.key}`}
            className={`input ${styles.numInput} ${needsRate ? styles.inputNeeded : ""}`}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            aria-label={`Rate for line ${rowIndex + 1}`}
            aria-invalid={needsRate || undefined}
            placeholder="Rate"
            value={rateText}
            onFocus={() => { rateFocusedRef.current = true; }}
            onBlur={() => {
              rateFocusedRef.current = false;
              setRateText(row.unit_price == null ? "" : String(row.unit_price));
            }}
            onChange={(e) => {
              setRateText(e.target.value);
              onRateChange(row.key, e.target.value);
            }}
            onWheel={stopWheel}
            onKeyDown={preventEnterSave}
          />
          {row.rate_from === "saved" && <span className={styles.savedMark}>saved rate</span>}
          {needsRate && <span className={styles.needMark}>Enter rate</span>}
        </div>

        <div className={styles.amount}>
          <span className={styles.amountLabel}>Amount</span>
          <span>{amount !== null ? formatMoney(amount) : "—"}</span>
        </div>

        <button
          type="button"
          className={styles.removeBtn}
          aria-label={`Remove line ${rowIndex + 1}: ${lineTitle}`}
          onClick={() => onRemove(row.key)}
        >
          ×
        </button>
      </div>

      {hasSaveError && saveErrorText && (
        <div className={styles.rowErrorMsg} role="alert">{saveErrorText}</div>
      )}

      {showAskChoices && (
        <div className={styles.askBox} role="group" aria-label={`Choices for line ${rowIndex + 1}`}>
          <div className={styles.askHead}>
            <span>Did you mean</span>
            {isShortcutTarget && (
              <span className={styles.askHint}>Type 1–{row.choices.length} below and press Enter</span>
            )}
          </div>
          <div className={styles.choices}>
            {row.choices.map((choice, idx) => (
              <button
                key={choice.id}
                type="button"
                className={styles.choiceBtn}
                onClick={() => onPickItem(row.key, choice)}
              >
                {isShortcutTarget && <span className={styles.keyCap} aria-hidden="true">{idx + 1}</span>}
                <span>{choice.name}</span>
                <span className={styles.choiceMeta}>
                  {choice.unit} · {Number(choice.sell_price) > 0 ? formatMoney(Number(choice.sell_price)) : "no rate"}
                </span>
              </button>
            ))}
            <button
              type="button"
              className={`btn btn--ghost ${styles.smallBtn}`}
              onClick={() => onTogglePicker(row.key, true)}
            >
              Something else
            </button>
          </div>
        </div>
      )}

      {showPicker && (
        <RowPicker
          row={row}
          rowIndex={rowIndex}
          allItems={allItems}
          categories={categories}
          index={index}
          autoFocusSearch={pickerAutoFocus}
          onPickItem={onPickItem}
          onUseOnce={onUseOnce}
          onCreateItem={onCreateItem}
          onCancel={(key) => onTogglePicker(key, false)}
        />
      )}
    </li>
  );
});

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
  const customerListId = `${baseId}-customer-list`;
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
  const index = useMemo(() => buildIndex(allItems, aliases), [allItems, aliases]);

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

  const [customerQuery, setCustomerQuery] = useState("");
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [customerListOpen, setCustomerListOpen] = useState(false);
  const [activeCustomerIdx, setActiveCustomerIdx] = useState(0);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [addCustomerError, setAddCustomerError] = useState("");
  const [addingCustomer, setAddingCustomer] = useState(false);

  const [lineText, setLineText] = useState("");
  const [pickerState, setPickerState] = useState({ key: null, autoFocus: false });
  const [announcement, setAnnouncement] = useState("");
  const [saveError, setSaveError] = useState("");
  const [errorRowIdx, setErrorRowIdx] = useState(null);
  const [savedElsewhere, setSavedElsewhere] = useState(null);
  const [saving, setSaving] = useState(false);

  const didInitRef = useRef(false);
  const readyRef = useRef(false);
  const savedRef = useRef(false);
  const savingRef = useRef(false);
  const announceSeqRef = useRef(0);

  const customerInputRef = useRef(null);
  const newCustomerPhoneRef = useRef(null);
  const billDateRef = useRef(null);
  const billNoRef = useRef(null);
  const lineInputRef = useRef(null);
  const rowRefs = useRef(new Map());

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
      setDraft(restored);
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
      setDraft(fresh);
      if (initialCustomerId && !fromBill) {
        requestAnimationFrame(() => lineInputRef.current?.focus());
      }
    }

    readyRef.current = true;
    setReady(true);
  }, [itemsById, index, customersById, defaultDate, fromBill, initialCustomerId, announce]);

  useEffect(() => {
    if (!readyRef.current || savedRef.current) return;
    writeStoredDraft(draft);
  }, [draft]);

  const selectedCustomer = draft.customer_id != null ? customersById.get(draft.customer_id) ?? null : null;
  const showCustomerInput = !selectedCustomer || editingCustomer;

  const customerMatches = useMemo(() => {
    const q = normText(customerQuery);
    if (!q) return allCustomers.slice(0, 25);
    const qDigits = digitsOnly(q);
    const list = [];
    for (const c of allCustomers) {
      const nameMatch = normText(c.name).includes(q);
      const phoneRaw = String(c.phone ?? "").toLowerCase();
      const phoneMatch = phoneRaw.includes(q) || (qDigits.length >= 2 && digitsOnly(phoneRaw).includes(qDigits));
      if (nameMatch || phoneMatch) {
        list.push(c);
        if (list.length >= 25) break;
      }
    }
    return list;
  }, [allCustomers, customerQuery]);

  const trimmedCustomerQuery = customerQuery.trim().replace(/\s+/g, " ");
  const hasExactCustomer = trimmedCustomerQuery
    ? allCustomers.some((c) => normText(c.name) === normText(trimmedCustomerQuery))
    : true;
  const offerAddCustomer = Boolean(trimmedCustomerQuery) && !hasExactCustomer;
  const totalCustomerOptions = customerMatches.length + (offerAddCustomer ? 1 : 0);

  useEffect(() => {
    setActiveCustomerIdx(0);
  }, [customerQuery]);

  const activeAskRow = useMemo(() => {
    for (let i = draft.rows.length - 1; i >= 0; i--) {
      const r = draft.rows[i];
      if (r.status === "ask" && r.choices.length > 0 && pickerState.key !== r.key) {
        return r;
      }
    }
    return null;
  }, [draft.rows, pickerState.key]);

  const summary = useMemo(() => computeBillSummary(draft.rows), [draft.rows]);

  const focusLineBox = useCallback(() => {
    requestAnimationFrame(() => lineInputRef.current?.focus());
  }, []);

  const selectCustomer = useCallback((customer) => {
    setDraft((prev) => ({ ...prev, customer_id: customer.id }));
    setCustomerQuery("");
    setEditingCustomer(false);
    setCustomerListOpen(false);
    setShowAddCustomer(false);
    setAddCustomerError("");
    setSaveError("");
    announce(`Customer set to ${customer.name}.`);
    focusLineBox();
  }, [announce, focusLineBox]);

  const openAddCustomer = useCallback(() => {
    setNewCustomerName(trimmedCustomerQuery);
    setNewCustomerPhone("");
    setAddCustomerError("");
    setCustomerListOpen(false);
    setShowAddCustomer(true);
    requestAnimationFrame(() => newCustomerPhoneRef.current?.focus());
  }, [trimmedCustomerQuery]);

  async function handleAddCustomerSubmit(e) {
    e.preventDefault();
    if (addingCustomer) return;
    setAddCustomerError("");
    const name = newCustomerName.trim().replace(/\s+/g, " ");
    const phone = newCustomerPhone.trim();
    if (!name) {
      setAddCustomerError("Enter the customer name.");
      return;
    }

    setAddingCustomer(true);
    try {
      const result = await addCustomerAction({ name, phone: phone || null });
      if (result?.error) {
        setAddCustomerError(result.error);
        return;
      }
      if (result?.customer) {
        const added = {
          id: result.customer.id,
          name: result.customer.name,
          phone: result.customer.phone ?? null,
        };
        setExtraCustomers((prev) => [...prev, added]);
        selectCustomer(added);
      } else {
        setAddCustomerError("Could not add the customer.");
      }
    } catch {
      setAddCustomerError("Could not reach the server. Check your connection or sign in, then try again.");
    } finally {
      setAddingCustomer(false);
    }
  }

  function handleCustomerKeyDown(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!customerListOpen) {
        setCustomerListOpen(true);
        return;
      }
      if (totalCustomerOptions > 0) {
        setActiveCustomerIdx((prev) => (prev + 1) % totalCustomerOptions);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!customerListOpen) {
        setCustomerListOpen(true);
        return;
      }
      if (totalCustomerOptions > 0) {
        setActiveCustomerIdx((prev) => (prev - 1 + totalCustomerOptions) % totalCustomerOptions);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!customerListOpen) {
        setCustomerListOpen(true);
        return;
      }
      if (activeCustomerIdx < customerMatches.length) {
        selectCustomer(customerMatches[activeCustomerIdx]);
      } else if (offerAddCustomer) {
        openAddCustomer();
      }
    } else if (e.key === "Escape") {
      if (customerListOpen) {
        e.preventDefault();
        setCustomerListOpen(false);
      } else if (editingCustomer && selectedCustomer) {
        e.preventDefault();
        setEditingCustomer(false);
        setCustomerQuery("");
      }
    }
  }

  // Single entry point for adding a typed (or later spoken) bill line.
  const addLine = useCallback((text) => {
    const trimmed = String(text ?? "").trim();
    if (!trimmed) return null;
    const key = makeRowKey();
    const [added] = addLineRow(index, [], trimmed, key);
    if (!added) return null;

    setDraft((prev) => ({ ...prev, rows: [...prev.rows, added] }));
    setSaveError("");
    setErrorRowIdx(null);

    if (added.status === "sure") {
      const bits = [added.name];
      bits.push(added.qty != null ? `qty ${added.qty}` : "quantity needed");
      if (added.unit_price == null) bits.push("rate needed");
      announce(`Added: ${bits.join(", ")}.`);
    } else if (added.status === "ask") {
      announce(`Added: ${added.name || added.heard}. Needs an answer, ${added.choices.length} choices. Type 1 to ${added.choices.length} and press Enter to pick.`);
    } else {
      announce(`Added: ${added.name || added.heard}. No match found.`);
    }

    requestAnimationFrame(() => {
      rowRefs.current.get(key)?.el?.scrollIntoView({ block: "nearest" });
    });
    return added;
  }, [index, announce]);

  const handleTogglePicker = useCallback((key, open) => {
    setPickerState(open ? { key, autoFocus: true } : { key: null, autoFocus: false });
  }, []);

  const handleQtyChange = useCallback((key, value) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.key === key ? editRowQty(r, value) : r)),
    }));
    setSaveError("");
    setErrorRowIdx(null);
  }, []);

  const handleUnitChange = useCallback((key, value) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.key === key ? editRowUnit(r, value) : r)),
    }));
  }, []);

  const handleRateChange = useCallback((key, value) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.key === key ? editRowRate(r, value) : r)),
    }));
    setSaveError("");
    setErrorRowIdx(null);
  }, []);

  const handlePickItem = useCallback((key, item) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.key === key ? pickRowItem(r, item) : r)),
    }));
    setPickerState((prev) => (prev.key === key ? { key: null, autoFocus: false } : prev));
    setSaveError("");
    setErrorRowIdx(null);
    announce(`Selected ${item.name}.`);
    focusLineBox();
  }, [announce, focusLineBox]);

  const handleCreateItem = useCallback((key, rawItem) => {
    const slimItem = {
      id: rawItem.id,
      name: rawItem.name,
      unit: rawItem.unit,
      sell_price: rawItem.sell_price,
    };
    setExtraItems((prev) => [...prev, slimItem]);
    if (rawItem.category) setExtraCategories((prev) => [...prev, rawItem.category]);
    handlePickItem(key, slimItem);
  }, [handlePickItem]);

  const handleUseOnce = useCallback((key, name) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.key === key ? markRowOnce(r, name) : r)),
    }));
    setPickerState((prev) => (prev.key === key ? { key: null, autoFocus: false } : prev));
    setSaveError("");
    setErrorRowIdx(null);
    announce(`Marked line for this bill only: ${String(name ?? "").trim() || "item"}.`);
    focusLineBox();
  }, [announce, focusLineBox]);

  const handleRemove = useCallback((key) => {
    setDraft((prev) => ({ ...prev, rows: removeRow(prev.rows, key) }));
    setPickerState((prev) => (prev.key === key ? { key: null, autoFocus: false } : prev));
    setSaveError("");
    setErrorRowIdx(null);
    announce("Removed line.");
  }, [announce]);

  function submitLine() {
    const answer = answerFromText(activeAskRow, lineText);
    if (answer) handlePickItem(activeAskRow.key, answer);
    else addLine(lineText);
    setLineText("");
    lineInputRef.current?.focus();
  }

  function handleLineKeyDown(e) {
    if (e.nativeEvent.isComposing || e.key !== "Enter") return;
    e.preventDefault();
    submitLine();
  }

  function handleStartOver() {
    clearStoredDraft();
    setDraft(createDraft({ defaultDate, customerId: null, saveKey: makeUuid(), makeKey: makeRowKey }));
    setRestoredBanner(false);
    setConflict(null);
    setConfirmReset(false);
    setEditingCustomer(false);
    setShowAddCustomer(false);
    setCustomerQuery("");
    setLineText("");
    setPickerState({ key: null, autoFocus: false });
    setSaveError("");
    setErrorRowIdx(null);
    announce("Started a new empty bill.");
    requestAnimationFrame(() => customerInputRef.current?.focus());
  }

  function handleAcceptConflict() {
    const fresh = conflict === "from"
      ? createDraft({ defaultDate, saveKey: makeUuid(), fromBill, makeKey: makeRowKey })
      : createDraft({ defaultDate, customerId: initialCustomerId, saveKey: makeUuid(), makeKey: makeRowKey });
    setDraft(fresh);
    setConflict(null);
    setRestoredBanner(false);
    setConfirmReset(false);
    setEditingCustomer(false);
    setShowAddCustomer(false);
    setCustomerQuery("");
    setPickerState({ key: null, autoFocus: false });
    setSaveError("");
    setErrorRowIdx(null);
    if (conflict === "customer") focusLineBox();
  }

  function focusRowProblem(idx, message) {
    setErrorRowIdx(idx);
    const row = draft.rows[idx];
    if (!row) return;
    const handle = rowRefs.current.get(row.key);
    if (!handle) return;
    handle.el?.scrollIntoView({ block: "center" });
    if (message.includes("pick an item")) {
      const target = handle.el?.querySelector(`.${styles.choiceBtn}, input[type="search"]`);
      target?.focus();
    } else if (message.includes("quantity")) handle.qtyInput?.focus();
    else if (message.includes("rate")) handle.rateInput?.focus();
  }

  async function handleSave(newSaveKey) {
    if (savingRef.current) return;
    setSaveError("");
    setErrorRowIdx(null);
    setSavedElsewhere(null);

    if (lineText.trim()) {
      setSaveError("One line is typed but not added. Add it or clear it, then save.");
      lineInputRef.current?.focus();
      return;
    }

    const unresolvedIdx = draft.rows.findIndex((r) => r.status === "ask" || r.status === "none");
    if (unresolvedIdx >= 0) {
      const msg = `Line ${unresolvedIdx + 1}: pick an item or use it on this bill only.`;
      setSaveError(msg);
      focusRowProblem(unresolvedIdx, msg);
      return;
    }

    const saveKey = newSaveKey || draft.save_key || makeUuid();
    if (saveKey !== draft.save_key) {
      setDraft((prev) => ({ ...prev, save_key: saveKey }));
    }

    const payload = buildBillPayload({ ...draft, save_key: saveKey });
    const checked = validateBill(payload);
    if (checked.error) {
      setSaveError(checked.error);
      const rowIdx = findErrorRowIndex(checked.error);
      if (rowIdx !== null) {
        focusRowProblem(rowIdx, checked.error);
      } else if (checked.error.includes("customer")) {
        setEditingCustomer(true);
        requestAnimationFrame(() => customerInputRef.current?.focus());
      } else if (checked.error.includes("date")) {
        billDateRef.current?.focus();
      } else if (checked.error.includes("number")) {
        billNoRef.current?.focus();
      } else if (checked.error.includes("at least one item")) {
        lineInputRef.current?.focus();
      }
      return;
    }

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
        clearStoredDraft();
        // Replace, so Back does not reopen the filled-in form and invite a second save.
        router.replace(result.already_saved ? `/invoices/${result.id}?already=1` : `/invoices/${result.id}`);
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

  const activeDescendant = customerListOpen && totalCustomerOptions > 0
    ? `${customerListId}-opt-${activeCustomerIdx}`
    : undefined;
  const conflictCustomer = initialCustomerId != null ? customersById.get(initialCustomerId) : null;
  const canStartOver = ready && !isDraftEmpty(draft);
  const countParts = [`${summary.lineCount} ${summary.lineCount === 1 ? "line" : "lines"}`];
  if (summary.unresolvedCount > 0) {
    countParts.push(`${summary.unresolvedCount} need ${summary.unresolvedCount === 1 ? "an answer" : "answers"}`);
  }
  if (summary.incompleteCount > 0) {
    countParts.push(`${summary.incompleteCount} missing qty/rate`);
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.srOnly} aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {conflict && (
        <div className={styles.banner} role="region" aria-label="Unfinished bill">
          <span>
            {conflict === "from" && fromBill
              ? `You have an unfinished bill. Keep it, or start a corrected copy of bill ${fromBill.label}?`
              : `You have an unfinished bill. Keep it, or start a new bill for ${conflictCustomer?.name ?? "this customer"}?`}
          </span>
          <div className={styles.bannerActions}>
            <button type="button" className="btn" onClick={() => setConflict(null)}>
              Keep unfinished bill
            </button>
            <button type="button" className="btn btn--red" onClick={handleAcceptConflict}>
              {conflict === "from" ? "Start corrected copy" : "Start new bill"}
            </button>
          </div>
        </div>
      )}

      {!conflict && restoredBanner && (
        <div className={styles.banner} role="region" aria-label="Restored bill">
          <span>
            Restored your unfinished bill.
            {draft.invoice_date !== defaultDate && ` Its date is ${formatBillDate(draft.invoice_date) || "empty"}.`}
          </span>
          <div className={styles.bannerActions}>
            {draft.invoice_date !== defaultDate && (
              <button type="button" className="btn" onClick={() => setDraft((prev) => ({ ...prev, invoice_date: defaultDate }))}>Use today’s date</button>
            )}
            {confirmReset ? (
              <>
                <span>Clear everything typed?</span>
                <button type="button" className="btn btn--red" onClick={handleStartOver}>Yes, start over</button>
                <button type="button" className="btn" onClick={() => setConfirmReset(false)}>Keep editing</button>
              </>
            ) : (
              <button type="button" className="btn" onClick={() => setConfirmReset(true)}>Start over</button>
            )}
          </div>
        </div>
      )}

      {draft.from_bill && (
        <div className={`${styles.banner} ${styles.bannerNote}`} role="note">
          <span>Corrected copy of bill {draft.from_bill.label}. Paper bill number is left empty.</span>
        </div>
      )}

      <section className={`sheet ${styles.sheetTop}`} aria-label="Bill details">
        <div className={styles.topGrid}>
          <div className={styles.customerWrap}>
            <label className={styles.label} htmlFor={customerInputId}>Customer</label>
            {showCustomerInput ? (
              <div className={styles.combobox}>
                <input
                  ref={customerInputRef}
                  id={customerInputId}
                  className="input"
                  type="text"
                  role="combobox"
                  aria-expanded={customerListOpen}
                  aria-controls={customerListId}
                  aria-autocomplete="list"
                  aria-activedescendant={activeDescendant}
                  placeholder="Search name or phone"
                  autoComplete="off"
                  value={customerQuery}
                  onFocus={() => setCustomerListOpen(true)}
                  onBlur={() => setCustomerListOpen(false)}
                  onChange={(e) => {
                    setCustomerQuery(e.target.value);
                    setCustomerListOpen(true);
                  }}
                  onKeyDown={handleCustomerKeyDown}
                />
                {customerListOpen && (
                  <ul id={customerListId} role="listbox" aria-label="Customers" className={styles.listbox}>
                    {customerMatches.map((c, idx) => (
                      <li
                        key={c.id}
                        id={`${customerListId}-opt-${idx}`}
                        role="option"
                        aria-selected={activeCustomerIdx === idx}
                        className={`${styles.option} ${activeCustomerIdx === idx ? styles.optionActive : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => selectCustomer(c)}
                      >
                        <span>{c.name}</span>
                        {c.phone && <span className={styles.optionPhone}>{c.phone}</span>}
                      </li>
                    ))}
                    {offerAddCustomer && (
                      <li
                        id={`${customerListId}-opt-${customerMatches.length}`}
                        role="option"
                        aria-selected={activeCustomerIdx === customerMatches.length}
                        className={`${styles.option} ${styles.optionAdd} ${activeCustomerIdx === customerMatches.length ? styles.optionActive : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={openAddCustomer}
                      >
                        Add &ldquo;{trimmedCustomerQuery}&rdquo; as a new customer
                      </li>
                    )}
                    {!customerMatches.length && !offerAddCustomer && (
                      <li className={styles.optionEmpty} role="presentation">No customers found.</li>
                    )}
                  </ul>
                )}
              </div>
            ) : (
              <div className={styles.selectedCustomer}>
                <div className={styles.selectedCustomerInfo}>
                  <span className={styles.selectedCustomerName}>{selectedCustomer.name}</span>
                  {selectedCustomer.phone && <span className={styles.selectedCustomerPhone}>{selectedCustomer.phone}</span>}
                </div>
                <button
                  type="button"
                  className={`btn btn--ghost ${styles.smallBtn}`}
                  onClick={() => {
                    setEditingCustomer(true);
                    setCustomerListOpen(true);
                    requestAnimationFrame(() => customerInputRef.current?.focus());
                  }}
                >
                  Change
                </button>
              </div>
            )}

            {showAddCustomer && (
              <form onSubmit={handleAddCustomerSubmit} className={styles.inlinePanel}>
                <p className={styles.inlinePanelTitle}>New customer</p>
                <div className={styles.inlineFormGrid}>
                  <label className="field">
                    Customer name
                    <input
                      value={newCustomerName}
                      onChange={(e) => setNewCustomerName(e.target.value)}
                      required
                      maxLength={200}
                      disabled={addingCustomer}
                    />
                  </label>
                  <label className="field">
                    Phone (optional)
                    <input
                      ref={newCustomerPhoneRef}
                      type="tel"
                      inputMode="tel"
                      maxLength={40}
                      value={newCustomerPhone}
                      onChange={(e) => setNewCustomerPhone(e.target.value)}
                      disabled={addingCustomer}
                    />
                  </label>
                </div>
                {addCustomerError && <div className="error" role="alert">{addCustomerError}</div>}
                <div className={styles.inlineActions}>
                  <button type="submit" className={`btn btn--red ${styles.smallBtn}`} disabled={addingCustomer}>
                    {addingCustomer ? "Adding…" : "Add customer"}
                  </button>
                  <button
                    type="button"
                    className={`btn btn--ghost ${styles.smallBtn}`}
                    onClick={() => {
                      setShowAddCustomer(false);
                      setAddCustomerError("");
                      requestAnimationFrame(() => customerInputRef.current?.focus());
                    }}
                    disabled={addingCustomer}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          <label className="field">
            <span className={styles.label}>Bill date</span>
            <input
              ref={billDateRef}
              type="date"
              value={draft.invoice_date}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, invoice_date: e.target.value }));
                setSaveError("");
              }}
              onKeyDown={preventEnterSave}
            />
          </label>

          <label className="field">
            <span className={styles.label}>Paper bill number (optional)</span>
            <input
              ref={billNoRef}
              type="text"
              maxLength={40}
              placeholder="Optional"
              value={draft.invoice_no}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, invoice_no: e.target.value }));
                setSaveError("");
              }}
              onKeyDown={preventEnterSave}
            />
          </label>
        </div>
      </section>

      <section className={`sheet ${styles.rowsSheet}`} aria-label="Bill lines">
        <div className={styles.headRow} aria-hidden="true">
          <span>#</span>
          <span>Item</span>
          <span className={styles.headNum}>Qty</span>
          <span>Unit</span>
          <span className={styles.headNum}>Rate (₹)</span>
          <span className={styles.headNum}>Amount</span>
          <span />
        </div>

        {draft.rows.length === 0 ? (
          <div className={styles.emptyRows}>
            {ready ? "No lines yet. Type a line below and press Enter." : "Loading bill…"}
          </div>
        ) : (
          <ol className={styles.rowList}>
            {draft.rows.map((row, idx) => (
              <BillRow
                key={row.key}
                row={row}
                rowIndex={idx}
                isShortcutTarget={activeAskRow?.key === row.key}
                hasSaveError={errorRowIdx === idx}
                saveErrorText={errorRowIdx === idx ? saveError : ""}
                pickerOpen={pickerState.key === row.key}
                pickerAutoFocus={pickerState.key === row.key && pickerState.autoFocus}
                allItems={allItems}
                categories={categories}
                index={index}
                onTogglePicker={handleTogglePicker}
                onQtyChange={handleQtyChange}
                onUnitChange={handleUnitChange}
                onRateChange={handleRateChange}
                onPickItem={handlePickItem}
                onUseOnce={handleUseOnce}
                onCreateItem={handleCreateItem}
                onRemove={handleRemove}
                registerRowEl={registerRowEl}
              />
            ))}
          </ol>
        )}
      </section>

      <div className={styles.dock} role="region" aria-label="Add line and save bill">
        <div className={styles.entryRow}>
          <label className="field" htmlFor={lineInputId}>
            <span className={styles.label}>Add a line</span>
            <input
              ref={lineInputRef}
              id={lineInputId}
              type="text"
              maxLength={500}
              placeholder="sau rubber doms paanch wala"
              autoComplete="off"
              value={lineText}
              onChange={(e) => setLineText(e.target.value)}
              onKeyDown={handleLineKeyDown}
              onPaste={(e) => {
                const lines = e.clipboardData.getData("text").split(/\r?\n/).filter((line) => line.trim());
                if (lines.length < 2) return;
                e.preventDefault();
                lines.forEach(addLine);
              }}
            />
          </label>
          <button
            type="button"
            className="btn"
            onClick={submitLine}
          >
            Add
          </button>
        </div>

        {savedElsewhere && (
          <div className={styles.saveError} role="alert">
            <span>This bill was already saved as Bill {savedElsewhere}, and what is on screen is different. It has not been saved.</span>
            <a className="btn" href={`/invoices/${savedElsewhere}`} target="_blank" rel="noreferrer">Open Bill {savedElsewhere}</a>
            <button type="button" className="btn btn--red" onClick={() => handleSave(makeUuid())}>Save this as a separate bill</button>
          </div>
        )}

        {saveError && errorRowIdx === null && (
          <div className={styles.saveError} role="alert">
            <span>{saveError}</span>
            <button type="button" className="btn" onClick={() => handleSave()} disabled={saving}>
              Retry
            </button>
          </div>
        )}

        <div className={styles.summaryRow}>
          <div className={styles.summaryStats}>
            <span className={styles.totalLabel}>Total</span>
            <span className={styles.totalValue}>{formatMoney(summary.total)}</span>
            <span className={`${styles.counts} ${(summary.unresolvedCount > 0 || summary.incompleteCount > 0) ? styles.countsWarn : ""}`}>
              {countParts.join(" · ")}
            </span>
          </div>

          <div className={styles.saveGroup}>
            {canStartOver && !restoredBanner && (
              confirmReset ? (
                <>
                  <button type="button" className="btn" onClick={() => setConfirmReset(false)}>Keep</button>
                  <button type="button" className="btn btn--red" onClick={handleStartOver}>Clear bill</button>
                </>
              ) : (
                <button type="button" className="btn btn--ghost" onClick={() => setConfirmReset(true)}>
                  Start over
                </button>
              )
            )}
            <button
              type="button"
              className={`btn btn--red ${styles.saveBtn}`}
              onClick={() => handleSave()}
              disabled={saving || !ready}
            >
              {saving ? "Saving…" : "Save bill"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
