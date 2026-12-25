"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { Money } from "./Figures.js";
import { customerDetail } from "./format.js";
import { preventEnterSave, stopWheel } from "./RowPicker.js";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const MAX_CHARGES = 10;

// Extra charges, round-off and the total, below the lines. While lines are still being added only the
// charges show, and only when there are any, as in a corrected copy of a bill that had some.
export default function FinalBill({ ref, final, left, customer, summary, charges, onAddCharge, onEditCharge, onRemoveCharge }) {
  const settled = !left.length;
  const line = "flex items-baseline justify-between gap-6";
  return (
    <Card ref={ref} tabIndex={-1} role="region" aria-label={final ? "Final bill" : "Extra charges"} className="gap-3 px-5 outline-none">
      {final && (
        <div className="border-b pb-3">
          <p className="text-xs text-muted-foreground">{settled ? "Final bill for" : "Bill for"}</p>
          <h2 className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere">{customer?.name ?? "No customer yet"}</h2>
          {customer && <p className="text-muted-foreground tabular-nums wrap-anywhere">{customerDetail(customer)}</p>}
        </div>
      )}

      {!final && <h2 className="font-medium">Extra charges</h2>}
      {final && (
        <div className={line}>
          <span>Items <span className="text-muted-foreground">({summary.lineCount} {summary.lineCount === 1 ? "line" : "lines"})</span></span>
          <Money value={summary.subtotal} align={summary.round_off !== 0} className="tabular-nums" />
        </div>
      )}

      {charges.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Extra charges">
          {charges.map((charge, i) => {
            const named = Boolean(charge.name.trim());
            const missing = left.find((thing) => thing.key === charge.key)?.field;
            const noAmount = missing === "amount";
            const noName = missing === "name" && Boolean(charge.amount); // not yet, on a charge just added
            return (
              <li key={charge.key} data-charge={charge.key}>
                <div className="flex items-center gap-2">
                  <Input
                    className="max-w-80 flex-1"
                    aria-label={`Name of extra charge ${i + 1}`}
                    aria-invalid={noName || undefined}
                    placeholder="Packing"
                    maxLength={60}
                    autoComplete="off"
                    value={charge.name}
                    onChange={(e) => onEditCharge(charge.key, { name: e.target.value })}
                    onKeyDown={preventEnterSave}
                  />
                  <Input
                    className="ml-auto w-28 shrink-0 text-right tabular-nums"
                    aria-label={`Amount of extra charge ${i + 1}`}
                    aria-invalid={noAmount || undefined}
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="Amount"
                    value={charge.amount ?? ""}
                    onChange={(e) => onEditCharge(charge.key, { amount: e.target.value })}
                    onWheel={stopWheel}
                    onKeyDown={preventEnterSave}
                  />
                  <Button variant="ghost" size="icon" className="-mr-3 text-muted-foreground max-md:w-11 pointer-coarse:w-11" aria-label={`Remove extra charge ${i + 1}${named ? `: ${charge.name}` : ""}`} onClick={() => onRemoveCharge(charge.key)}>
                    <XIcon />
                  </Button>
                </div>
                {(noAmount || noName) && <p className={cn("text-xs font-medium text-destructive", noAmount && "pr-9 text-right")}>{noAmount ? "Enter amount" : "Enter name"}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {charges.length < MAX_CHARGES && (
        <Button variant="outline" className="self-start" data-add-charge onClick={onAddCharge}><PlusIcon />Add extra charge</Button>
      )}

      {final && summary.round_off !== 0 && (
        <div className={line}>
          <span>Round off</span>
          <Money value={summary.round_off} align className="tabular-nums" />
        </div>
      )}

      {final && (
        <div className={cn(line, "border-t-2 border-foreground pt-3")}>
          <span className="text-base font-semibold">{settled ? "Final total" : "Total so far"}</span>
          <Money value={summary.total} className="text-3xl leading-tight font-semibold tracking-tight tabular-nums" />
        </div>
      )}
    </Card>
  );
}
