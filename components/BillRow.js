"use client";

import { XIcon } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { lineTotal } from "../lib/bill.js";
import { editRowQty, editRowRate } from "../lib/draft.js";
import RowPicker, { ItemRate, preventEnterSave, stopWheel } from "./RowPicker.js";
import { Money } from "./Figures.js";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Shared with the heading row so the columns line up. Narrow screens stack instead.
export const rowGrid = "gap-2 @2xl/bill:grid-cols-[1.75rem_minmax(0,1fr)_5rem_5rem_6.5rem_7rem_2rem] @2xl/bill:gap-3";
// On a narrow screen the label sits inside the box, which saves a line of height on every row.
const cellLabel = "pointer-events-none absolute top-0 left-2 text-xs leading-10 text-muted-foreground max-md:leading-11 pointer-coarse:leading-11 @2xl/bill:hidden";
const cellInput = "h-8 px-2 @max-2xl/bill:h-10 @max-2xl/bill:pl-9 @max-2xl/bill:text-right @max-2xl/bill:placeholder:text-transparent";
const cellNote = "mt-0.5 block text-right text-[0.6875rem] leading-3";

const BillRow = memo(function BillRow({
  row,
  rowIndex,
  isActive,
  isShortcutTarget,
  hasSaveError,
  saveErrorText,
  pickerOpen,
  pickerAutoFocus,
  allItems,
  categories,
  index,
  onTogglePicker,
  onPickerTyped,
  onQtyChange,
  onUnitChange,
  onRateChange,
  onPickItem,
  onUseOnce,
  whileAdding,
  onCreateItem,
  onRemove,
  registerRowEl,
}) {
  const [qtyText, setQtyText] = useState(row.qty == null ? "" : String(row.qty));
  const [rateText, setRateText] = useState(row.unit_price == null ? "" : String(row.unit_price));
  const qtyInputRef = useRef(null);
  const rateInputRef = useRef(null);
  const removeButtonRef = useRef(null);
  const rowElRef = useRef(null);

  useEffect(() => {
    registerRowEl(row.key, {
      el: rowElRef.current,
      qtyInput: qtyInputRef.current,
      rateInput: rateInputRef.current,
      removeButton: removeButtonRef.current,
    });
    return () => registerRowEl(row.key, null);
  }, [row.key, registerRowEl]);

  // What is typed stays as it is, such as "2.", unless the bill says something else after an answer or an undo.
  useEffect(() => {
    if (editRowQty(row, qtyText).qty !== row.qty) setQtyText(row.qty == null ? "" : String(row.qty));
  }, [row.qty]);

  useEffect(() => {
    if (editRowRate(row, rateText).unit_price !== row.unit_price) setRateText(row.unit_price == null ? "" : String(row.unit_price));
  }, [row.unit_price]);

  const amount = lineTotal(row);
  const needsQty = row.qty == null;
  const isQuestion = row.status === "ask" || row.status === "none";
  // Picking an item can bring its saved rate, so an open question is not yet missing one.
  const needsRate = row.unit_price == null && !isQuestion;
  const showPicker = row.status === "none" || pickerOpen;
  const showAskChoices = row.status === "ask" && !pickerOpen;

  const lineTitle = row.name || row.heard || "Unnamed line";

  const showTyped = isQuestion || pickerOpen;

  return (
    <li
      ref={rowElRef}
      tabIndex={-1}
      className={cn(
        "relative border-b px-4 py-2.5 transition-colors duration-150 last:rounded-b-lg last:border-b-0 @2xl/bill:px-5 @2xl/bill:py-2",
        row.status === "ask" && "bg-brand/4",
        row.status === "none" && "bg-destructive/4",
        isActive && "outline-2 -outline-offset-2 outline-ring",
        hasSaveError && !isQuestion && "outline-2 -outline-offset-2 outline-destructive",
      )}
      data-row-index={rowIndex}
    >
      <div className={cn(rowGrid, "grid grid-cols-[1fr_1fr_1.35fr] items-start @md/bill:@max-2xl/bill:grid-cols-4 @2xl/bill:min-h-10")}>
        <div className="leading-8 text-muted-foreground tabular-nums @max-2xl/bill:hidden">{rowIndex + 1}</div>

        <div className="min-w-0 @max-2xl/bill:col-span-full @max-2xl/bill:pr-11">
          <div className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 leading-5">
            <span className="font-medium wrap-anywhere">
              <span className="font-normal text-muted-foreground tabular-nums @2xl/bill:hidden">{rowIndex + 1}. </span>
              {lineTitle}
            </span>
            {row.status === "ask" && <Badge>Needs answer</Badge>}
            {row.status === "none" && <Badge variant="destructive">No match</Badge>}
            {row.status === "once" && <Badge variant="outline">This bill only</Badge>}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-xs leading-4 text-muted-foreground">
            {row.heard && (showTyped
              ? <span className="wrap-anywhere">Entered: {row.heard}</span>
              : <span className="min-w-0 truncate" title={`Entered: ${row.heard}`}>{row.heard}</span>)}
            {!showTyped && (
              <button
                type="button"
                className="-my-3.5 shrink-0 cursor-pointer py-3.5 text-brand underline-offset-4 hover:underline"
                onClick={() => onTogglePicker(row.key, true)}
              >
                Change item
              </button>
            )}
            <span className="ml-auto text-sm leading-4 font-medium text-foreground tabular-nums @md/bill:hidden">
              {amount !== null ? <Money value={amount} /> : "—"}
            </span>
          </div>
        </div>

        <div className="relative min-w-0">
          <label className={cellLabel} htmlFor={`qty-${row.key}`}>Qty</label>
          <Input
            ref={qtyInputRef}
            id={`qty-${row.key}`}
            className={cn(cellInput, "text-right tabular-nums")}
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            aria-label={`Quantity for line ${rowIndex + 1}`}
            aria-invalid={needsQty || undefined}
            placeholder="Qty"
            value={qtyText}
            onBlur={() => setQtyText(row.qty == null ? "" : String(row.qty))}
            onChange={(e) => {
              setQtyText(e.target.value);
              onQtyChange(row.key, e.target.value);
            }}
            onWheel={stopWheel}
            onKeyDown={preventEnterSave}
          />
          {needsQty && <span className={cn(cellNote, "font-medium text-destructive")}>Enter qty</span>}
        </div>

        <div className="relative min-w-0">
          <label className={cellLabel} htmlFor={`unit-${row.key}`}>Unit</label>
          <Input
            id={`unit-${row.key}`}
            className={cellInput}
            type="text"
            maxLength={30}
            aria-label={`Unit for line ${rowIndex + 1}`}
            placeholder="Unit"
            value={row.unit ?? ""}
            onChange={(e) => onUnitChange(row.key, e.target.value)}
            onKeyDown={preventEnterSave}
          />
        </div>

        <div className="relative min-w-0">
          <label className={cellLabel} htmlFor={`rate-${row.key}`}>Rate</label>
          <Input
            ref={rateInputRef}
            id={`rate-${row.key}`}
            className={cn(cellInput, "text-right tabular-nums")}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            aria-label={`Rate for line ${rowIndex + 1}`}
            aria-invalid={needsRate || undefined}
            placeholder="Rate"
            value={rateText}
            onBlur={() => setRateText(row.unit_price == null ? "" : String(row.unit_price))}
            onChange={(e) => {
              setRateText(e.target.value);
              onRateChange(row.key, e.target.value);
            }}
            onWheel={stopWheel}
            onKeyDown={preventEnterSave}
          />
          {row.rate_from === "saved" && <span className={cn(cellNote, "text-muted-foreground")}>saved rate</span>}
          {needsRate && <span className={cn(cellNote, "font-medium text-destructive")}>Enter rate</span>}
        </div>

        <div className="relative text-right leading-8 font-medium whitespace-nowrap tabular-nums @max-md/bill:hidden @max-2xl/bill:leading-10 max-md:leading-11 pointer-coarse:leading-11">
          <span className={cn(cellLabel, "font-normal")} aria-hidden="true">Amount</span>
          {amount !== null ? <Money value={amount} align /> : "—"}
        </div>

        <Button
          ref={removeButtonRef}
          variant="ghost"
          size="icon"
          // Touch browsers snap a tap to a button up to 16px away, so on a narrow screen it keeps that far from the amount.
          className="text-muted-foreground @max-2xl/bill:absolute @max-2xl/bill:top-1 @max-2xl/bill:right-0 @max-2xl/bill:h-12 @max-2xl/bill:w-11 @2xl/bill:size-8 @2xl/bill:pointer-coarse:-mx-1.5 @2xl/bill:pointer-coarse:w-11"
          aria-label={`Remove line ${rowIndex + 1}: ${lineTitle}`}
          onClick={() => onRemove(row.key)}
        >
          <XIcon />
        </Button>
      </div>

      {hasSaveError && saveErrorText && (
        <div className={cn("mt-2 font-medium", isQuestion ? "text-brand" : "text-destructive")} role="alert">{saveErrorText}</div>
      )}

      {showAskChoices && (
        <div className="mt-3 flex flex-col gap-2 border-t pt-3" role="group" aria-label={`Choices for line ${rowIndex + 1}`}>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-medium">Did you mean</span>
            {isShortcutTarget && (
              <span className="text-muted-foreground">Say “pehla”, or type 1{row.choices.length > 1 && `–${row.choices.length}`} below</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {row.choices.map((choice, idx) => (
              <Button
                key={choice.id}
                variant="outline"
                className="h-auto min-h-9 max-w-full shrink flex-wrap justify-start gap-x-2 py-1.5 text-left whitespace-normal max-md:h-auto max-md:min-h-10"
                data-choice
                onClick={() => onPickItem(row.key, choice)}
              >
                {isShortcutTarget && <span className="min-w-5 rounded-sm border border-input bg-muted px-1 text-center text-xs leading-4.5 tabular-nums" aria-hidden="true">{idx + 1}</span>}
                <span>{choice.name}</span>
                <ItemRate item={choice} />
              </Button>
            ))}
            <Button variant="ghost" onClick={() => onTogglePicker(row.key, true)}>Something else</Button>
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
          onTyped={onPickerTyped}
          onPickItem={onPickItem}
          onUseOnce={onUseOnce}
          whileAdding={whileAdding}
          onCreateItem={onCreateItem}
          onCancel={(key) => onTogglePicker(key, false)}
        />
      )}
    </li>
  );
});

export default BillRow;
