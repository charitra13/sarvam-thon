"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { addCustomerAction } from "../app/actions.js";
import { customerDetail } from "./format.js";
import { normText } from "./RowPicker.js";
import { useActiveInView } from "./useActiveInView.js";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const digitsOnly = (value) => String(value ?? "").replace(/\D+/g, "");
const option = "flex min-h-9 cursor-pointer flex-wrap items-baseline justify-between gap-x-3 rounded-md px-3 py-2 max-md:min-h-11 pointer-coarse:min-h-11";

// Search for a customer, or add one. `ref` opens either from elsewhere on the page. `onEdit` says that someone
// is busy here, and `onTyped` whether there are words in the search or the form.
export default function CustomerField({ ref, id, customer, customers, whileAdding, onEdit, onSelect, onAdded, onTyped }) {
  const listId = `${id}-list`;
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const fieldRef = useRef(null);
  const inputRef = useRef(null);
  const nameRef = useRef(null);
  const phoneRef = useRef(null);
  const changeRef = useRef(null);
  const requestRef = useRef(null); // the customer being added, until someone chooses otherwise
  const listRef = useActiveInView(activeIdx, query);

  const matches = useMemo(() => {
    const q = normText(query);
    if (!q) return customers.slice(0, 25);
    const qDigits = /\p{L}/u.test(q) ? "" : digitsOnly(q); // "Sector 10" is a name
    const list = [];
    for (const c of customers) {
      const nameMatch = normText(c.name).includes(q);
      const phoneRaw = String(c.phone ?? "").toLowerCase();
      const phoneMatch = phoneRaw.includes(q) || (qDigits.length >= 2 && digitsOnly(phoneRaw).includes(qDigits));
      if (nameMatch || phoneMatch) {
        list.push(c);
        if (list.length >= 25) break;
      }
    }
    return list;
  }, [customers, query]);

  const typedName = query.trim().replace(/\s+/g, " ");
  const offerAdd = Boolean(typedName) && !customers.some((c) => normText(c.name) === normText(typedName));
  const optionCount = matches.length + (offerAdd ? 1 : 0);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const typed = Boolean(typedName || (showAdd && newName.trim()));
  useEffect(() => onTyped("customer", typed), [typed]);

  function close() {
    setQuery("");
    setEditing(false);
    setListOpen(false);
    setShowAdd(false);
    forgetRequest();
  }

  // Back to the customer who was there.
  function cancel() {
    close();
    requestAnimationFrame(() => document.activeElement === document.body && changeRef.current?.focus());
  }

  function forgetRequest() {
    requestRef.current = null;
    setAdding(false);
    setAddError("");
  }

  function search() {
    setEditing(true);
    setListOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function openAdd(name) {
    setNewName(name);
    setNewPhone("");
    forgetRequest();
    setListOpen(false);
    setShowAdd(true);
  }

  useImperativeHandle(ref, () => ({
    close,
    search,
    // A heard name can be a customer who is already there, so the search stays open above the form.
    add(name, { focus }) {
      openAdd(name);
      setEditing(true);
      if (focus) requestAnimationFrame(() => nameRef.current?.focus());
    },
    show: () => fieldRef.current?.scrollIntoView({ block: "nearest" }),
  }));

  function select(picked) {
    close();
    onSelect(picked);
  }

  async function handleAddSubmit(e) {
    e.preventDefault();
    if (adding) return;
    setAddError("");
    const name = newName.trim().replace(/\s+/g, " ");
    const phone = newPhone.trim();
    if (!name) {
      setAddError("Enter the customer name.");
      return;
    }

    onEdit();
    const request = (requestRef.current = {});
    const isNewest = () => requestRef.current === request;
    setAdding(true);
    try {
      const result = await whileAdding(addCustomerAction({ name, phone: phone || null }));
      if (result?.customer) {
        const added = {
          id: result.customer.id,
          name: result.customer.name,
          phone: result.customer.phone ?? null,
          address: result.customer.address ?? null,
        };
        onAdded(added);
        if (isNewest()) select(added);
      } else if (isNewest()) {
        setAddError(result?.error ?? "Could not add the customer.");
      }
    } catch {
      if (isNewest()) setAddError("Could not reach the server. Check your connection or sign in, then try again.");
    } finally {
      if (isNewest()) setAdding(false);
    }
  }

  function handleKeyDown(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!listOpen) {
        setListOpen(true);
        return;
      }
      if (optionCount > 0) setActiveIdx((prev) => (prev + 1) % optionCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!listOpen) {
        setListOpen(true);
        return;
      }
      if (optionCount > 0) setActiveIdx((prev) => (prev - 1 + optionCount) % optionCount);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!listOpen) {
        setListOpen(true);
        return;
      }
      if (activeIdx < matches.length) select(matches[activeIdx]);
      else if (offerAdd) addTyped();
    } else if (e.key === "Escape") {
      if (listOpen) {
        e.preventDefault();
        setListOpen(false);
      } else if (editing && customer) {
        e.preventDefault();
        cancel();
      }
    }
  }

  function addTyped() {
    openAdd(typedName);
    requestAnimationFrame(() => phoneRef.current?.focus());
  }

  return (
    <Field ref={fieldRef} onFocus={onEdit} onChange={onEdit}>
      <FieldLabel htmlFor={id}>Customer</FieldLabel>
      {!customer || editing ? (
        <div className="relative flex gap-2">
          <Input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-expanded={listOpen}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={listOpen && optionCount > 0 ? `${listId}-opt-${activeIdx}` : undefined}
            placeholder="Search name or phone"
            autoComplete="off"
            value={query}
            onFocus={() => setListOpen(true)}
            onBlur={() => setListOpen(false)}
            onChange={(e) => {
              setQuery(e.target.value);
              setListOpen(true);
            }}
            onKeyDown={handleKeyDown}
          />
          {customer && <Button variant="ghost" onClick={cancel}>Close</Button>}
          {listOpen && (
            <ul ref={listRef} id={listId} role="listbox" aria-label="Customers" className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-input bg-popover p-1 shadow-xs">
              {matches.map((c, idx) => (
                <li
                  key={c.id}
                  id={`${listId}-opt-${idx}`}
                  role="option"
                  aria-selected={activeIdx === idx}
                  className={cn(option, activeIdx === idx && "bg-accent outline-2 -outline-offset-2 outline-ring")}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(c)}
                >
                  <span>{c.name}</span>
                  <span className="text-muted-foreground tabular-nums wrap-anywhere">{customerDetail(c)}</span>
                </li>
              ))}
              {offerAdd && (
                <li
                  id={`${listId}-opt-${matches.length}`}
                  role="option"
                  aria-selected={activeIdx === matches.length}
                  className={cn(option, "font-medium text-brand", activeIdx === matches.length && "bg-accent outline-2 -outline-offset-2 outline-ring")}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={addTyped}
                >
                  Add &ldquo;{typedName}&rdquo; as a new customer
                </li>
              )}
              {!matches.length && !offerAdd && (
                <li className="px-3 py-2 text-muted-foreground" role="presentation">No customers found.</li>
              )}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex min-h-9 items-center justify-between gap-3 rounded-lg border bg-muted pl-3 max-md:min-h-10">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 py-1">
            <span className="font-semibold wrap-anywhere">{customer.name}</span>
            <span className="text-muted-foreground tabular-nums wrap-anywhere">{customerDetail(customer)}</span>
          </div>
          <Button ref={changeRef} variant="ghost" size="sm" className="text-brand" onClick={search}>Change</Button>
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleAddSubmit} className="mt-1 flex flex-col gap-3 rounded-lg border p-3">
          <p className="font-medium">New customer</p>
          <div className="grid gap-3 @xl/bill:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-new-name`}>Customer name</FieldLabel>
              <Input
                ref={nameRef}
                id={`${id}-new-name`}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                maxLength={200}
                disabled={adding}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-new-phone`}>Phone (optional)</FieldLabel>
              <Input
                ref={phoneRef}
                id={`${id}-new-phone`}
                type="tel"
                inputMode="tel"
                maxLength={40}
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                disabled={adding}
              />
            </Field>
          </div>
          {addError && <div className="text-destructive" role="alert">{addError}</div>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={adding}>
              {adding ? "Adding…" : "Add customer"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setShowAdd(false);
                setAddError("");
                requestAnimationFrame(() => inputRef.current?.focus());
              }}
              disabled={adding}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Field>
  );
}
