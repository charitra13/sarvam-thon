import { MinusIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import { formatChange, formatMoney } from "./format.js";
import { cn } from "@/lib/utils";

export const countBills = (n, cancelled = 0) => (
  // "3 bills, 2 cancelled" would leave it open whether the 2 are among the 3.
  cancelled ? `${n.toLocaleString("en-IN")} saved, ${cancelled.toLocaleString("en-IN")} cancelled` : `${n.toLocaleString("en-IN")} ${n === 1 ? "bill" : "bills"}`
);

// In a column of amounts, `align` keeps room for paise so the decimal points line up.
export function Money({ value, align, className }) {
  const [, rupees, paise] = /^(.*?)(\.\d\d)?$/.exec(formatMoney(value));
  return (
    <span className={cn("whitespace-nowrap", className)}>
      {rupees}
      {paise ? <span className="text-muted-foreground">{paise}</span> : align && <span className="invisible" aria-hidden="true">.00</span>}
    </span>
  );
}

const directions = {
  up: [TrendingUpIcon, "text-success"],
  down: [TrendingDownIcon, "text-destructive"],
  same: [MinusIcon, "text-muted-foreground"],
};

export function Change({ now, before, children }) {
  const change = formatChange(now, before);
  if (!change) return <span className="text-muted-foreground">No bills to compare</span>;
  const [Icon, colour] = directions[change.direction];
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span className={cn("inline-flex items-center gap-1 font-medium tabular-nums", colour)}>
        <Icon className="size-3.5" aria-hidden="true" />
        {change.text}
      </span>
      {children && <span className="text-muted-foreground">{children}</span>}
    </span>
  );
}

export function Status({ cancelled }) {
  return (
    <span className={cn("flex items-center gap-2 font-medium whitespace-nowrap", cancelled ? "text-destructive" : "text-success")}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {cancelled ? "Cancelled" : "Saved"}
    </span>
  );
}
