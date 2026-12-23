import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { countBills } from "./Figures.js";
import { formatBillDate, formatDays, formatMoney } from "./format.js";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const LEVELS = [
  "bg-muted text-muted-foreground",
  "bg-(--day-1) text-foreground",
  "bg-(--day-2) text-foreground",
  "bg-(--day-3) text-primary-foreground",
  "bg-(--day-4) text-primary-foreground",
];

export default function BillCalendar({ calendar, hrefFor, className }) {
  const { days, today, previous, next, bills, cancelled } = calendar;
  const most = Math.max(...days.map((day) => day.bills));
  const title = formatDays(days[0].date, days.at(-1).date);
  // Weeks start on Monday.
  const firstColumn = (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7 + 1;
  const step = (month, label, Icon) => (month ? (
    <Link href={hrefFor(month)} scroll={false} aria-label={label} title={label} className={buttonVariants({ variant: "ghost", size: "sm", className: "w-8 px-0 max-md:w-10" })}><Icon /></Link>
  ) : (
    <span className={buttonVariants({ variant: "ghost", size: "sm", className: "pointer-events-none w-8 px-0 opacity-30 max-md:w-10" })} aria-hidden="true"><Icon /></span>
  ));

  return (
    <Card className={cn("gap-0 py-0", className)}>
      <div className="flex items-start justify-between gap-3 p-5 pb-3">
        <div>
          <CardTitle>Bill calendar</CardTitle>
          <CardDescription className="mt-0.5">{countBills(bills, cancelled)}</CardDescription>
        </div>
        <div className="flex items-center rounded-md border">
          {step(previous, "Month before", ChevronLeftIcon)}
          <span className="min-w-20 text-center font-medium" aria-live="polite">{title}</span>
          {step(next, "Month after", ChevronRightIcon)}
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-between gap-4 px-5 pb-5">
        <div className="mx-auto grid w-full max-w-md grid-cols-7 text-center text-xs">
          {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((name) => <span key={name} className="pb-2 text-muted-foreground" aria-hidden="true">{name}</span>)}
          {days.map((day, i) => {
            const text = `${formatBillDate(day.date)}: ${day.bills || day.cancelled ? `${countBills(day.bills, day.cancelled)}, ${formatMoney(day.total)}` : "no bills"}`;
            const level = day.bills ? Math.ceil((day.bills / most) * 4) : 0;
            const ahead = day.date > today && !day.bills && !day.cancelled;
            const dot = (
              <span className={cn("grid size-8 place-items-center rounded-full tabular-nums", ahead ? "text-muted-foreground" : LEVELS[level], day.date === today && "outline-2 outline-offset-2 outline-foreground")}>{i + 1}</span>
            );
            const place = i === 0 ? { gridColumnStart: firstColumn } : undefined;
            if (ahead) return <span key={day.date} style={place} className="grid h-10 place-items-center @7xl/main:h-13">{dot}</span>;
            return (
              <Tooltip key={day.date}>
                <TooltipTrigger
                  style={place}
                  render={<Link href={`/invoices?from=${day.date}&to=${day.date}`} prefetch={false} aria-label={text} aria-current={day.date === today ? "date" : undefined} className="grid h-10 place-items-center rounded-md @7xl/main:h-13" />}
                >
                  {dot}
                </TooltipTrigger>
                <TooltipContent>{text}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-hidden="true">
          Fewer {LEVELS.map((level) => <span key={level} className={cn("size-2.5 rounded-full", level)} />)} More
        </p>
      </div>
    </Card>
  );
}
