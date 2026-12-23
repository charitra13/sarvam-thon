"use client"

import { ResponsiveContainer } from "recharts"
import { cn } from "cn"

// The first size is only for the server's HTML, before the real width is known.
const INITIAL_DIMENSION = { width: 320, height: 200 }

function ChartContainer({
  className,
  children,
  ...props
}) {
  return (
    <div
      data-slot="chart"
      className={cn("text-xs [&_.recharts-layer]:outline-hidden [&_.recharts-sector]:outline-hidden [&_.recharts-surface]:outline-hidden", className)}
      {...props}
    >
      <ResponsiveContainer initialDimension={INITIAL_DIMENSION}>{children}</ResponsiveContainer>
    </div>
  )
}

export { ChartContainer }
