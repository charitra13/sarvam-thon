import { leftText } from "../lib/left.js";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";

const box = "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2";
const ask = "border-brand/40 bg-brand/6";
const wrong = "border-destructive/50 bg-destructive/8 font-medium text-destructive";

const lostText = (n) => `${n} ${n === 1 ? "recording was" : "recordings were"} lost. Say ${n === 1 ? "that line" : "those lines"} again.`;

// Everything that needs a person and has no line on the bill, kept above the line box so it stays in sight.
export default function BillNotices({
  left, micNotice, micFailed, clips, heard, customerQuestion, saveError, savedElsewhere, saving,
  onShowLeft, onRetryClip, onDiscardClip, onAddHeard, onDismissHeard, onPickCustomer, onSearchCustomer, onNewCustomer, onDismissCustomer, onRetrySave, onSaveSeparately,
}) {
  const failed = clips.filter((clip) => clip.status === "failed");
  const show = left?.length || micNotice || failed.length || heard.length || customerQuestion || saveError || savedElsewhere;
  if (!show) return null;

  return (
    <div className="-mx-1 flex max-h-[calc(var(--seen,100svh)*0.28)] min-h-14 flex-col gap-2 overflow-y-auto px-1">
      {left?.length > 0 && (
        <div className={cn(box, "shrink-0 flex-nowrap justify-between", ask)}>
          <p role="status"><span className="font-semibold">{left.length} {left.length === 1 ? "thing" : "things"} left.</span> {leftText(left[0])}</p>
          {!["writing", "failed", "heard", customerQuestion && "customer"].includes(left[0].kind) && <Button variant="outline" onClick={onShowLeft}>Show</Button>}
        </div>
      )}

      {micNotice && <p className={cn(box, "shrink-0", micFailed ? wrong : ask)} role={micFailed ? "alert" : "status"}>{micNotice}</p>}

      {failed.length > 0 && (
        <div className={cn(box, "shrink-0", wrong)} role="alert">
          <p className="min-w-0 flex-[1_1_12rem]">{failed.length} {failed.length === 1 ? "recording" : "recordings"} not written. {failed[0].error}</p>
          <div className="flex gap-2 text-foreground">
            <Button variant="outline" onClick={() => failed.forEach((clip) => onRetryClip(clip.id))}>{failed.length === 1 ? "Retry" : "Retry all"}</Button>
            <Button variant="ghost" onClick={() => onDiscardClip(failed[0].id)}>{failed.length === 1 ? "Discard" : "Discard oldest"}</Button>
          </div>
        </div>
      )}

      {customerQuestion && (
        <div className={cn(box, "shrink-0", ask)} role="group" aria-label="Which customer?">
          <p className="w-full wrap-anywhere">
            <span className="font-medium">{customerQuestion.choices.length ? "Which customer?" : "Not in your customer list."}</span> Heard “{customerQuestion.name}”
          </p>
          {customerQuestion.choices.map((choice, i) => (
            <Button key={choice.id} variant="outline" className="h-auto min-h-9 max-w-full shrink justify-start py-1.5 text-left whitespace-normal max-md:h-auto" onClick={() => onPickCustomer(choice)}>
              {customerQuestion.numbered && <span className="min-w-5 rounded-sm border border-input bg-muted px-1 text-center text-xs leading-4.5 tabular-nums" aria-hidden="true">{i + 1}</span>}
              {choice.name}
            </Button>
          ))}
          <div className="flex w-full flex-wrap gap-1.5">
            <Button variant="outline" className="max-md:px-2.5" onClick={onSearchCustomer}>Search</Button>
            <Button variant="outline" className="max-md:px-2.5" onClick={onNewCustomer}>Add new customer</Button>
            <Button variant="ghost" className="max-md:px-2.5" onClick={onDismissCustomer}>Dismiss</Button>
          </div>
        </div>
      )}

      {heard.length > 0 && (
        <ul className="flex shrink-0 flex-col gap-2" aria-label="Words that were not clear">
          {heard.map(({ key, text, lost }) => (
            <li key={key} className={cn(box, "justify-between", ask)}>
              <p className="min-w-0 flex-[1_1_12rem] wrap-anywhere">{lost ? lostText(lost) : <><span className="font-medium">Not clear.</span> Heard “{text}”</>}</p>
              <div className="flex gap-2">
                {!lost && <Button variant="outline" onClick={() => onAddHeard(key, text)}>Add as a line</Button>}
                <Button variant="ghost" onClick={() => onDismissHeard(key)}>Dismiss</Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {savedElsewhere && (
        <div className={cn(box, "shrink-0 justify-between", wrong)} role="alert">
          <span>This bill was already saved as Bill {savedElsewhere}, and what is on screen is different. It has not been saved.</span>
          <a className={buttonVariants({ variant: "outline", className: "text-foreground" })} href={`/invoices/${savedElsewhere}`} target="_blank" rel="noreferrer">Open Bill {savedElsewhere}</a>
          <Button onClick={onSaveSeparately}>Save this as a separate bill</Button>
        </div>
      )}

      {saveError && (
        <div className={cn(box, "shrink-0 justify-between", wrong)} role="alert">
          <span>{saveError}</span>
          <Button variant="outline" className="text-foreground" onClick={onRetrySave} disabled={saving}>Retry</Button>
        </div>
      )}
    </div>
  );
}
