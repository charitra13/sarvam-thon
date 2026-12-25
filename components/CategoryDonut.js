"use client";

import { useId, useState } from "react";
import { Cell, Pie, PieChart } from "recharts";
import { Money } from "./Figures.js";
import { Hatch } from "./PeriodChart.js";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer } from "@/components/ui/chart";
import { cn } from "@/lib/utils";

export default function CategoryDonut({ parts, total, when, className }) {
  const [active, setActive] = useState(null);
  const hatch = `one-off-${useId().replace(/\W/g, "")}`;
  const colour = (part, i) => ({
    category: `var(--chart-${i + 1})`,
    other: "var(--chart-other)",
    "one-off": `url(#${hatch})`,
    charges: "var(--chart-one-off)",
    "round-off": "transparent",
    rounding: "transparent",
  })[part.kind];
  const shown = parts.find((part) => part.name === active);

  return (
    <Card className={cn("@container/donut gap-0 py-0", className)}>
      <CardHeader className="p-5 pb-0"><CardTitle>Billed by category</CardTitle><CardDescription>{when}</CardDescription></CardHeader>
      {parts.length === 0 ? (
        <p className="grid flex-1 place-items-center p-10 text-center text-muted-foreground">No bills in this period.</p>
      ) : (
        <div className="grid flex-1 items-center gap-5 p-5 @md/donut:grid-cols-[auto_1fr] @md/donut:gap-8 @xl/donut:gap-12 @xl/donut:px-8">
          <svg className="absolute size-0" aria-hidden="true"><defs><Hatch id={hatch} colour="var(--chart-one-off)" /></defs></svg>
          <div className="relative mx-auto size-44 @xl/donut:size-52">
            <ChartContainer className="size-full" aria-hidden="true">
              <PieChart accessibilityLayer={false}>
                <Pie rootTabIndex={-1} data={parts.filter((part) => part.total > 0)} dataKey="total" nameKey="name" innerRadius="84%" outerRadius="100%" startAngle={90} endAngle={-270} paddingAngle={parts.length > 1 ? 1.5 : 0} stroke="none" isAnimationActive={false} onMouseEnter={(part) => setActive(part.name)} onMouseLeave={() => setActive(null)}>
                  {parts.map((part, i) => part.total > 0 && (
                    <Cell key={part.name} fill={colour(part, i)} opacity={active && active !== part.name ? 0.25 : 1} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
            <div className="pointer-events-none absolute inset-0 grid place-content-center px-6 text-center">
              <span className="text-xs leading-tight text-muted-foreground">{shown?.name ?? "Total"}</span>
              <Money value={shown?.total ?? total} className={cn("mt-0.5 font-medium tracking-tight tabular-nums", total < 1e8 ? "text-lg" : "text-sm")} />
            </div>
          </div>
          <ul className="flex min-w-0 flex-col">
            {parts.map((part, i) => (
              <li
                key={part.name}
                className={cn("flex items-baseline gap-2.5 border-b border-dashed py-1.5 transition-opacity duration-150 last:border-0", active && active !== part.name && "opacity-45")}
                onMouseEnter={() => setActive(part.name)}
                onMouseLeave={() => setActive(null)}
              >
                <svg className="size-2.5 shrink-0" aria-hidden="true"><rect width="10" height="10" rx="2" fill={colour(part, i)} /></svg>
                <span className="min-w-0 flex-1 leading-snug">{part.name}</span>
                <Money value={part.total} align className="font-medium tabular-nums" />
                <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{share(part.total, total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function share(part, total) {
  if (part <= 0 || total <= 0) return "";
  const percent = (part / total) * 100;
  return percent < 1 ? "<1%" : `${Math.round(percent)}%`;
}
