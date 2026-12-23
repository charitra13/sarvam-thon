import { APP_NAME } from "../lib/app.js";
import { cn } from "@/lib/utils";

export function Mark({ className }) {
  return (
    <span className={cn("grid size-7 shrink-0 place-items-center rounded-md bg-logo text-[1.05rem] leading-none font-bold text-white", className)} aria-hidden="true">
      {APP_NAME[0]}
    </span>
  );
}

// Set in type rather than drawn, so it follows APP_NAME. The square full stop is the mark in miniature.
export function Wordmark({ className }) {
  return (
    <span className={cn("inline-flex items-baseline text-lg leading-none font-bold tracking-[-0.045em]", className)}>
      {APP_NAME}
      <span className="ml-[0.1em] size-[0.17em] rounded-[0.03em] bg-logo" aria-hidden="true" />
    </span>
  );
}
