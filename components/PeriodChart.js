"use client";

import { ChartColumnIcon, TableIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceArea, Tooltip, XAxis, YAxis } from "recharts";
import { Change, Money, countBills } from "./Figures.js";
import { formatBillDate, formatDays, formatMoney, formatMoneyShort } from "./format.js";
import { Card } from "@/components/ui/card";
import { ChartContainer } from "@/components/ui/chart";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// The earlier period is hatched as well as paler, so the two never rely on colour alone.
export function Hatch({ id, colour }) {
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="5" height="5" fill={colour} opacity="0.6" />
      <rect width="2" height="5" fill={colour} />
    </pattern>
  );
}

function Swatch({ hatch }) {
  return (
    <svg className="size-2.5 shrink-0" aria-hidden="true">
      <rect width="10" height="10" rx="2" fill={hatch ? `url(#${hatch})` : "var(--chart-now)"} />
    </svg>
  );
}

function Comparison({ active, payload, hatch }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="min-w-60 rounded-md border bg-popover text-xs text-popover-foreground shadow-xs">
      <div className="flex justify-between gap-4 border-b px-3 py-2">
        <span className="font-medium">Billed</span>
        <Change now={point.total} before={point.last.total} />
      </div>
      <div className="flex flex-col gap-1.5 px-3 py-2">
        {[point, point.last].map((side, i) => (
          <div key={side.from} className="flex items-center gap-2">
            <Swatch hatch={i === 1 && hatch} />
            <span className="font-medium tabular-nums">{formatMoney(side.total)}</span>
            <span className="ml-auto pl-3 text-muted-foreground">{formatDays(side.from, side.to)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PeriodChart({ period }) {
  const [view, setView] = useState("chart");
  const [chosen, setChosen] = useState(null);
  const [scrolls, setScrolls] = useState(false);
  const plot = useRef(null);
  const hatch = `hatch-${useId().replace(/\W/g, "")}`;
  const { points, last } = period;
  const byMonth = period.key === "12m";
  const nothing = period.bills === 0 && last.bills === 0;
  const point = points.find(({ from }) => from === chosen) ?? points.at(-1);
  const tick = (date) => {
    const [day, month] = formatBillDate(date).split(" ");
    return byMonth ? month : `${day} ${month}`;
  };
  const choose = ({ activeLabel }) => activeLabel && setChosen(activeLabel);

  // Every pair keeps bars wide enough to read, so a narrow screen scrolls, starting at the newest day.
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      setScrolls(el.scrollWidth > el.clientWidth);
      el.scrollLeft = el.scrollWidth;
      setChosen(null); // the day spelled out above must be one of the bars in view
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [period.key, view]);

  return (
    <Card className="relative gap-0 py-0">
      <svg className="absolute size-0" aria-hidden="true"><defs><Hatch id={hatch} colour="var(--chart-before)" /></defs></svg>
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 p-5 pb-4 short:pt-4 short:pb-2">
        <div>
          <h2 className="font-medium">Billed amount</h2>
          <p className={cn("mt-2 leading-none font-medium tracking-tight tabular-nums @3xl/main:text-5xl short:text-4xl", formatMoney(period.total).length > 15 ? "text-2xl" : "text-4xl")}><Money value={period.total} /></p>
          <p className="mt-3 short:mt-2">
            <Change now={period.total} before={last.total}>vs {formatMoney(last.total)} in {formatDays(last.from, last.to)}</Change>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 max-md:w-full max-md:justify-between max-md:gap-x-2">
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground max-md:gap-x-3">
            <li className="flex items-center gap-2"><Swatch />This period</li>
            <li className="flex items-center gap-2"><Swatch hatch={hatch} />Period before</li>
          </ul>
          <div className="flex rounded-md border bg-muted p-0.5">
            {[["chart", "Show as a chart", ChartColumnIcon], ["table", "Show as a table", TableIcon]].map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={view === value}
                onClick={() => setView(value)}
                className="grid h-7 w-8 cursor-pointer place-items-center rounded-sm border border-transparent text-muted-foreground transition-colors duration-150 hover:text-foreground aria-pressed:border-border aria-pressed:bg-card aria-pressed:text-foreground max-md:size-10"
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {view === "chart" && (nothing ? (
        <p className="grid h-60 place-items-center border-t px-5 text-center text-muted-foreground">No bills from {formatDays(last.from, period.to)}.</p>
      ) : (
        <>
          {/* A finger covers a tooltip, so on narrow screens the tapped day is spelled out above the bars. */}
          <div className="mx-5 mb-3 grid grid-cols-2 rounded-md border text-xs @2xl/main:hidden" aria-hidden="true">
            {[point, point.last].map((side, i) => (
              <div key={side.from} className="px-3 py-2 last:border-l">
                <p className="flex items-center gap-2 text-muted-foreground"><Swatch hatch={i === 1 && hatch} />{formatDays(side.from, side.to)}</p>
                <Money value={side.total} className={cn("mt-0.5 block font-medium tabular-nums", formatMoney(side.total).length > 13 ? "text-xs leading-6" : "text-base")} />
              </div>
            ))}
          </div>
          <div ref={plot} className="overflow-x-auto px-5 pb-4 short:pb-2" {...(scrolls && { role: "region", "aria-label": "Chart, scroll for earlier days", tabIndex: 0 })}>
            <ChartContainer className="h-64 @3xl/main:h-72 short:h-52 @max-2xl/main:[&_.recharts-tooltip-wrapper]:hidden" style={{ minWidth: points.length * 26 + 50 }} aria-hidden="true">
              <BarChart data={points} accessibilityLayer={false} margin={{ top: 8, right: 0, bottom: 0, left: 10 }} barGap={points.length < 15 ? 4 : 2} barCategoryGap="14%" maxBarSize={22} onClick={choose} onMouseMove={choose}>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                <XAxis dataKey="from" tickFormatter={tick} tickLine={false} axisLine={{ stroke: "var(--border)" }} tick={{ fill: "var(--muted-foreground)" }} tickMargin={10} minTickGap={18} interval="equidistantPreserveStart" />
                <YAxis orientation="right" tickFormatter={formatMoneyShort} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)" }} tickMargin={8} width="auto" />
                <ReferenceArea x1={point.from} x2={point.from} fill="var(--accent)" fillOpacity={1} className="@2xl/main:hidden" />
                <Tooltip isAnimationActive={false} cursor={{ fill: "var(--accent)" }} content={<Comparison hatch={hatch} />} />
                <Bar dataKey={({ last: before }) => before.total} name="Period before" fill={`url(#${hatch})`} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="total" name="This period" fill="var(--chart-now)" radius={[2, 2, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartContainer>
          </div>
        </>
      ))}

      <div className={view === "table" ? "border-t" : "sr-only *:overflow-visible"}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="pl-5">{byMonth ? "Month" : "Day"}</TableHead>
              <TableHead scope="col" className="text-right">This period</TableHead>
              <TableHead scope="col" className="pr-5 text-right">Period before</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {points.map((row) => (
              <TableRow key={row.from}>
                <TableCell className="py-2 pl-5">
                  {formatDays(row.from, row.to)}
                  <div className="text-xs text-muted-foreground">vs {formatDays(row.last.from, row.last.to)}</div>
                </TableCell>
                {[row, row.last].map((side, i) => (
                  <TableCell key={side.from} className={cn("py-2 text-right tabular-nums", i === 1 && "pr-5")}>
                    <Money value={side.total} align className={i === 0 ? "font-medium" : "text-muted-foreground"} />
                    <div className="text-xs text-muted-foreground">{countBills(side.bills)}</div>
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
