import { ChevronDownIcon } from "lucide-react";
import MicButton from "./MicButton.js";
import { Money } from "./Figures.js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// The bottom of the bar while a bill is being written: mic, line box, customer and running subtotal.
export function LineEntry({ voice, disabled, inputRef, inputId, text, onText, onSubmit, onPasteLines, answerHint, customer, onCustomer, summary, onNextQuestion, onDone }) {
  return (
    <>
      <div className="flex items-stretch gap-3">
        <MicButton {...voice} disabled={disabled} />
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
          <div className="flex min-h-6 items-center justify-between gap-3">
            <button
              type="button"
              onClick={onCustomer}
              className="-my-3 flex min-w-0 cursor-pointer items-center gap-1 py-3 text-left font-medium underline-offset-4 hover:underline"
              aria-label={customer ? `Customer: ${customer.name}. Change` : "Choose customer"}
            >
              <span className={customer ? "truncate" : "truncate text-brand"}>{customer?.name ?? "Choose customer"}</span>
              <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
            {answerHint && <span id={`${inputId}-answer`} className="sr-only">Answer with {answerHint}</span>}
          </div>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor={inputId}>Add a line</label>
            <Input
              ref={inputRef}
              id={inputId}
              type="text"
              maxLength={500}
              placeholder={answerHint || "sau rubber doms"}
              aria-describedby={answerHint ? `${inputId}-answer` : undefined}
              autoComplete="off"
              enterKeyHint="done"
              value={text}
              onChange={(e) => onText(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.key !== "Enter") return;
                e.preventDefault();
                onSubmit();
              }}
              onPaste={(e) => {
                const lines = e.clipboardData.getData("text").split(/\r?\n/).filter((line) => line.trim());
                if (lines.length < 2) return;
                e.preventDefault();
                onPasteLines(lines);
              }}
            />
            <Button variant="outline" onClick={onSubmit}>Add</Button>
          </div>
        </div>
      </div>

      <div className="flex min-h-9 items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <span className="text-muted-foreground max-md:sr-only">Subtotal</span>
          <span className="text-xl leading-tight font-medium tracking-tight whitespace-nowrap tabular-nums"><Money value={summary.subtotal} /></span>
          <span className="text-muted-foreground max-md:text-xs">
            {summary.lineCount} {summary.lineCount === 1 ? "line" : "lines"}
            {summary.unresolvedCount > 0 && (
              <> · <button type="button" onClick={onNextQuestion} className="-my-3.5 cursor-pointer py-3.5 font-medium text-brand underline underline-offset-4">
                {summary.unresolvedCount} {summary.unresolvedCount === 1 ? "needs an answer" : "need answers"}
              </button></>
            )}
            {summary.incompleteCount > 0 && <> · <span className="font-medium text-destructive">{summary.incompleteCount} missing qty/rate</span></>}
          </span>
        </div>
        {voice.gesture === "tap" && voice.status === "listening" && (
          <p className="shrink-0 text-right text-xs leading-4 text-muted-foreground">Tap or say “bill poora”<br className="md:hidden" /> to finish</p>
        )}
        {onDone && <Button className="min-w-24" onClick={onDone}>Done</Button>}
      </div>
    </>
  );
}

// The bottom of the bar once the bill has ended.
export function FinalActions({ voice, disabled, saving, onAddMore, onSave }) {
  return (
    <div className="flex items-center gap-3">
      <MicButton {...voice} disabled={disabled} quiet />
      <div className="ml-auto flex flex-1 justify-end gap-2">
        <Button variant="outline" className="max-md:flex-1" onClick={onAddMore} disabled={saving}>Add more</Button>
        <Button className="max-md:flex-1 md:min-w-32" onClick={onSave} disabled={disabled}>{saving ? "Saving…" : "Save bill"}</Button>
      </div>
    </div>
  );
}
