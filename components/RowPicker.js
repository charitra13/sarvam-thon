"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { addItemAction } from "../app/actions.js";
import { findCandidates } from "../lib/catalog.js";
import { formatMoney } from "./format.js";
import { useActiveInView } from "./useActiveInView.js";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export const normText = (value) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export function stopWheel(e) {
  e.currentTarget.blur();
}

export function preventEnterSave(e) {
  if (e.key === "Enter") e.preventDefault();
}

export function ItemRate({ item }) {
  return (
    <span className="text-muted-foreground tabular-nums">
      {item.unit} · {Number(item.sell_price) > 0 ? formatMoney(Number(item.sell_price)) : "no rate"}
    </span>
  );
}

export default function RowPicker({
  row,
  rowIndex,
  allItems,
  categories,
  index,
  autoFocusSearch,
  onTyped,
  onPickItem,
  onUseOnce,
  whileAdding,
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
  const [itemTyped, setItemTyped] = useState(false);
  const [startName] = useState(row.name || row.heard || "");
  const [onceName, setOnceName] = useState(startName);
  const searchRef = useRef(null);
  const isOpenRef = useRef(false);
  const listRef = useActiveInView(activeIdx, query);
  const id = useId();

  useEffect(() => {
    if (autoFocusSearch) searchRef.current?.focus();
  }, [autoFocusSearch]);

  useEffect(() => {
    isOpenRef.current = true;
    return () => {
      isOpenRef.current = false;
      onTyped(row.key, false);
    };
  }, []);

  const typed = Boolean(query.trim()) || onceName !== startName || (showAddForm && itemTyped);
  useEffect(() => onTyped(row.key, typed), [typed]);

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
      const result = await whileAdding(addItemAction(null, fd));
      if (result?.error) {
        setItemError(result.error);
        return;
      }
      if (result?.ok && result.item) {
        // Closed by now means another item was picked, or the line is gone.
        onCreateItem(isOpenRef.current ? row.key : null, result.item);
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

  const newItemField = (name, label, control) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      {control({ id: `${id}-${name}`, name, disabled: itemSaving })}
    </Field>
  );

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg border bg-card p-4" role="region" aria-label={`Choose item for line ${rowIndex + 1}`}>
      <Field>
        <FieldLabel htmlFor={`${id}-search`}>Search all items</FieldLabel>
        <Input
          ref={searchRef}
          id={`${id}-search`}
          type="search"
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={matches[activeIdx] && `${id}-option-${activeIdx}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          placeholder="Type item name to search"
          autoComplete="off"
        />
        {matches.length > 0 ? (
          <ul ref={listRef} id={`${id}-list`} role="listbox" className="relative max-h-56 divide-y overflow-y-auto rounded-lg border" aria-label={`Matching items for line ${rowIndex + 1}`}>
            {matches.map((item, i) => (
              <li key={item.id} role="none">
                <button
                  type="button"
                  role="option"
                  id={`${id}-option-${i}`}
                  aria-selected={i === activeIdx}
                  tabIndex={-1}
                  className={cn(
                    "flex min-h-9 w-full cursor-pointer flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-left -outline-offset-2 hover:bg-accent max-md:min-h-11 pointer-coarse:min-h-11",
                    i === activeIdx && "bg-accent outline-2 outline-ring",
                  )}
                  onClick={() => onPickItem(row.key, item)}
                >
                  <span>{item.name}</span>
                  <ItemRate item={item} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{query.trim() ? "No matching items." : "Nothing similar found. Search, or add it below."}</p>
        )}
      </Field>

      <div className="flex flex-col gap-3 border-t pt-3">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-expanded={showAddForm}
            onClick={() => setShowAddForm((open) => !open)}
          >
            {showAddForm ? "Hide new item form" : "Add as a new item"}
          </Button>
          {row.status !== "none" && (
            <Button variant="ghost" size="sm" onClick={() => onCancel(row.key)}>Cancel</Button>
          )}
        </div>

        {showAddForm && (
          <form onSubmit={handleAddItemSubmit} onChange={() => setItemTyped(true)} className="flex flex-col gap-3 rounded-lg border p-3">
            <p className="font-medium">Add as a new item</p>
            <div className="grid gap-3 @xl/bill:grid-cols-2">
              {newItemField("name", "Item name", (props) => (
                <Input {...props} value={itemName} onChange={(e) => setItemName(e.target.value)} required maxLength={200} />
              ))}
              {newItemField("category", "Category", (props) => (
                <NativeSelect {...props} className="w-full" value={itemCategory} onChange={(e) => setItemCategory(e.target.value)}>
                  {categories.map((cat) => (
                    <NativeSelectOption key={cat} value={cat}>{cat}</NativeSelectOption>
                  ))}
                  {!categories.length && <NativeSelectOption value="Uncategorized">Uncategorized</NativeSelectOption>}
                </NativeSelect>
              ))}
              {newItemField("unit", "Unit", (props) => (
                <Input {...props} value={itemUnit} onChange={(e) => setItemUnit(e.target.value)} required maxLength={30} />
              ))}
              {newItemField("sell_price", "Rate (₹)", (props) => (
                <Input
                  {...props}
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={itemRate}
                  onChange={(e) => setItemRate(e.target.value)}
                  onWheel={stopWheel}
                  required
                />
              ))}
            </div>
            {itemError && <div className="text-destructive" role="alert">{itemError}</div>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={itemSaving}>
                {itemSaving ? "Adding…" : "Save new item"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setShowAddForm(false)} disabled={itemSaving}>Close</Button>
            </div>
          </form>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-2 border-t pt-3">
        <Field className="min-w-0 flex-[1_1_12rem]">
          <FieldLabel htmlFor={`${id}-once`}>Name for this bill only</FieldLabel>
          <Input
            id={`${id}-once`}
            type="text"
            value={onceName}
            onChange={(e) => setOnceName(e.target.value)}
            onKeyDown={preventEnterSave}
            maxLength={200}
            placeholder="Item name"
          />
        </Field>
        <Button variant="outline" disabled={!onceName.trim()} onClick={() => onUseOnce(row.key, onceName)}>
          Use on this bill only
        </Button>
      </div>
    </div>
  );
}
