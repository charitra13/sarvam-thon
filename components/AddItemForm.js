"use client";

import { useId, useRef, useState } from "react";
import { addItemAction } from "../app/actions.js";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export default function AddItemForm({ categories = [] }) {
  const defaultCategory = categories[0] || "Uncategorized";
  const [name, setName] = useState("");
  const [category, setCategory] = useState(defaultCategory);
  const [unit, setUnit] = useState("pc");
  const [rate, setRate] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [savedName, setSavedName] = useState("");
  const inFlight = useRef(false);
  const id = useId();

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current || pending) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    setSavedName("");
    try {
      const formData = new FormData(event.currentTarget);
      formData.set("name", name);
      formData.set("category", category);
      formData.set("unit", unit);
      formData.set("sell_price", rate);
      const result = await addItemAction(null, formData);
      if (result?.error) {
        setError(result.error);
      } else if (result?.ok) {
        setSavedName(result.item.name);
        setName("");
        setUnit("pc");
        setRate("");
      } else {
        setError("Could not add the item.");
      }
    } catch {
      setError("Could not add the item. Check your connection, or sign in again in another tab, then retry.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const field = (name, label, input) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <Input id={`${id}-${name}`} name={name} required disabled={pending} {...input} />
    </Field>
  );

  return (
    <Card className="py-0">
      <form onSubmit={handleSubmit} aria-label="Add an item" className="grid items-end gap-4 p-5 @2xl/main:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        {field("name", "Item name", {
          value: name,
          onChange: (event) => setName(event.target.value),
          maxLength: 200,
          placeholder: "e.g. Classmate ruled notebook, 172 pages",
          autoFocus: true,
        })}
        {field("category", "Category", {
          list: `${id}-categories`,
          value: category,
          onChange: (event) => setCategory(event.target.value),
          maxLength: 100,
        })}
        <datalist id={`${id}-categories`}>
          {categories.map((item) => <option key={item} value={item} />)}
        </datalist>
        {field("unit", "Unit", {
          value: unit,
          onChange: (event) => setUnit(event.target.value),
          placeholder: "pc, pack, box",
          maxLength: 30,
        })}
        {field("sell_price", "Rate (₹)", {
          type: "number",
          min: "0",
          step: "0.01",
          value: rate,
          onChange: (event) => setRate(event.target.value),
          placeholder: "0",
          inputMode: "decimal",
          className: "tabular-nums",
        })}
        <div className="flex flex-wrap items-center gap-3 @2xl/main:col-span-4">
          <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add item"}</Button>
          <div aria-live="polite" aria-atomic="true">
            {error && <span className="text-destructive" role="alert">{error}</span>}
            {savedName && <span role="status">Added {savedName}.</span>}
            {!error && !savedName && <span className="text-muted-foreground">The SKU is assigned for you. Enter 0 if there is no saved rate yet.</span>}
          </div>
        </div>
      </form>
    </Card>
  );
}
