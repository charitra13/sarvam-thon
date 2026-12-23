"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { updateItemAction } from "../app/actions.js";
import { Money } from "./Figures.js";
import AddItemForm from "./AddItemForm.js";
import Page from "./Page.js";
import SearchInput from "./SearchInput.js";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const MAX_VISIBLE = 100;

function ItemRow({ item, isPhone }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: item.name, unit: item.unit, sell_price: String(item.sell_price) });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const inFlight = useRef(false);
  const formId = useId();
  const editButton = useRef(null);
  const wasEditing = useRef(false);

  // The button is gone while its row is being edited, so focus goes back to it by hand.
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  function startEdit() {
    setDraft({ name: item.name, unit: item.unit, sell_price: String(item.sell_price) });
    setError("");
    setSaved(false);
    setEditing(true);
  }

  async function handleSave(event) {
    event.preventDefault();
    if (inFlight.current || pending) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const formData = new FormData(event.currentTarget);
      formData.set("id", String(item.id));
      formData.set("name", draft.name);
      formData.set("unit", draft.unit);
      formData.set("sell_price", draft.sell_price);
      const result = await updateItemAction(null, formData);
      if (result?.error) {
        setError(result.error);
      } else {
        setEditing(false);
        setSaved(true);
      }
    } catch {
      setError("Could not update the item. Check your connection, or sign in again in another tab, then retry.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const stopEdit = () => {
    setEditing(false);
    setError("");
  };
  const input = (key, label, props) => (
    <Input
      form={formId}
      name={key}
      aria-label={`${label} ${item.name}`}
      value={draft[key]}
      onChange={(event) => setDraft((prev) => ({ ...prev, [key]: event.target.value }))}
      required
      disabled={pending}
      {...props}
    />
  );
  const nameInput = (className) => input("name", "Item name for", { maxLength: 200, className, autoFocus: true });
  const unitInput = (className) => input("unit", "Unit for", { maxLength: 30, className });
  const rateInput = (className) => input("sell_price", "Rate in rupees for", { type: "number", min: "0", step: "0.01", inputMode: "decimal", className });
  const buttons = (
    <>
      <Button type="submit" form={formId} disabled={pending} aria-label={`Save ${item.name}`}>{pending ? "Saving…" : "Save"}</Button>
      <Button variant="ghost" disabled={pending} onClick={stopEdit}>Cancel</Button>
    </>
  );
  const problem = error && <p className="w-full text-destructive md:max-w-60" role="alert">{error}</p>;
  const inline = editing && !isPhone;

  return (
    <TableRow>
      <TableCell className="pl-5 whitespace-nowrap text-muted-foreground tabular-nums max-md:hidden">{item.sku}</TableCell>
      <TableCell className="max-md:pl-5">
        {inline ? nameInput("min-w-60") : <span className="font-medium wrap-anywhere">{item.name}</span>}
        <div className="text-xs text-muted-foreground md:hidden">{item.sku} · {item.unit}</div>
      </TableCell>
      <TableCell className="text-muted-foreground max-md:hidden">{item.category}</TableCell>
      <TableCell className="text-muted-foreground max-md:hidden">{inline ? unitInput("w-24") : item.unit}</TableCell>
      <TableCell className="text-right tabular-nums">
        {inline
          ? rateInput("ml-auto w-28 text-right")
          : item.sell_price === 0 ? <span className="text-muted-foreground">No rate</span> : <Money value={item.sell_price} align />}
      </TableCell>
      <TableCell className="pr-5">
        {inline ? (
          <form id={formId} onSubmit={handleSave} className="flex min-w-36 flex-wrap gap-2">{buttons}{problem}</form>
        ) : (
          <div className="-my-1.5 flex items-center justify-end gap-2 max-md:-my-2.5">
            {saved && <span className="text-muted-foreground" aria-live="polite">Saved</span>}
            <Button ref={editButton} variant="ghost" size="sm" className="-mr-2.5" onClick={startEdit} aria-label={`Edit ${item.name}`}>Edit</Button>
          </div>
        )}
        {isPhone && (
          // From the top, so the keyboard never covers Save.
          <Sheet open={editing} onOpenChange={(open) => !open && !pending && stopEdit()}>
            <SheetContent side="top" className="gap-0 rounded-b-lg" showCloseButton={false}>
              <SheetHeader className="border-b px-4 py-3">
                <SheetTitle>Edit item</SheetTitle>
                <SheetDescription>{item.sku}, {item.category}</SheetDescription>
              </SheetHeader>
              <form id={formId} onSubmit={handleSave} className="grid grid-cols-2 gap-x-3 gap-y-4 p-4">
                <label className="col-span-2 grid gap-1.5 font-medium">Name{nameInput()}</label>
                <label className="grid gap-1.5 font-medium">Unit{unitInput()}</label>
                <label className="grid gap-1.5 font-medium">Rate (₹){rateInput("text-right")}</label>
                <div className="col-span-2 flex flex-wrap gap-2">{buttons}{problem}</div>
              </form>
            </SheetContent>
          </Sheet>
        )}
      </TableCell>
    </TableRow>
  );
}

export default function InventoryTable({ items, initialSearch }) {
  const [search, setSearch] = useState(initialSearch);
  const [adding, setAdding] = useState(false);
  const isPhone = useIsMobile();
  const [category, setCategory] = useState("");

  const categories = useMemo(
    () => [...new Set(items.map((item) => item.category))].sort(),
    [items],
  );
  const indexed = useMemo(
    () =>
      items.map((item) => ({
        item,
        key: `${item.sku} ${item.name} ${item.category}`.toLocaleLowerCase("en-IN"),
      })),
    [items],
  );

  const query = search.trim().toLocaleLowerCase("en-IN");
  const matches = useMemo(
    () =>
      indexed
        .filter(({ item, key }) => (!category || item.category === category) && (!query || key.includes(query)))
        .map(({ item }) => item),
    [indexed, category, query],
  );

  const shown = matches.slice(0, MAX_VISIBLE);
  const isFiltered = Boolean(query || category);
  const statusText = matches.length > MAX_VISIBLE
    ? `Showing ${MAX_VISIBLE} of ${matches.length.toLocaleString("en-IN")}. Search to narrow it down.`
    : isFiltered
      ? `Showing ${matches.length.toLocaleString("en-IN")} of ${items.length.toLocaleString("en-IN")} items.`
      : `${items.length.toLocaleString("en-IN")} ${items.length === 1 ? "item" : "items"}.`;

  const clear = () => {
    setSearch("");
    setCategory("");
  };

  return (
    <Page
      title="Items"
      table
      description={`${items.length.toLocaleString("en-IN")} ${items.length === 1 ? "item" : "items"} in ${categories.length} ${categories.length === 1 ? "category" : "categories"}`}
      actions={<Button aria-expanded={adding} onClick={() => setAdding((open) => !open)}>{adding ? "Close" : "Add item"}</Button>}
    >
      {adding && <AddItemForm categories={categories} />}
      <section aria-label="Items">
        <Card className="gap-0 py-0">
          <div className="flex flex-wrap items-center gap-2.5 border-b px-5 py-4">
            <SearchInput
              label="Search items"
              placeholder="Item name, SKU or category"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full sm:max-w-80"
            />
            <NativeSelect aria-label="Category" className="w-full sm:max-w-60" value={category} onChange={(event) => setCategory(event.target.value)}>
              <NativeSelectOption value="">All categories</NativeSelectOption>
              {categories.map((name) => (
                <NativeSelectOption key={name} value={name}>{name}</NativeSelectOption>
              ))}
            </NativeSelect>
            {isFiltered && <Button variant="ghost" onClick={clear}>Clear</Button>}
            <p className="text-muted-foreground sm:ml-auto" role="status">{statusText}</p>
          </div>
          {shown.length ? (
            <Table label="Item list">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="pl-5 max-md:hidden">SKU</TableHead>
                  <TableHead scope="col" className="max-md:pl-5">Item name</TableHead>
                  <TableHead scope="col" className="max-md:hidden">Category</TableHead>
                  <TableHead scope="col" className="max-md:hidden">Unit</TableHead>
                  <TableHead scope="col" className="text-right">Rate</TableHead>
                  <TableHead scope="col" className="pr-5 text-right">Edit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((item) => <ItemRow key={item.id} item={item} isPhone={isPhone} />)}
              </TableBody>
            </Table>
          ) : (
            <Empty className="py-14">
              <EmptyHeader>
                <EmptyTitle>{items.length ? "Nothing matches this search" : "No items yet"}</EmptyTitle>
                <EmptyDescription>{items.length ? "Try another word or clear the filters." : "Add the first item to start billing from the list."}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {items.length
                  ? <Button variant="outline" onClick={clear}>Clear filters</Button>
                  : !adding && <Button onClick={() => setAdding(true)}>Add item</Button>}
              </EmptyContent>
            </Empty>
          )}
        </Card>
      </section>
    </Page>
  );
}
