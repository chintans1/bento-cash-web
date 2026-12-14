import { useId } from "react";
import { PerformanceTooltip } from "@/components/accounts/net-worth-performance-card";
import type { InvestmentGroupId } from "@/lib/accounts/investments";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipFrame,
} from "@/components/ui/chart";
import { formatMonthKey } from "@/lib/date-utils";
import { formatCurrency, formatCompactCurrency } from "@/lib/format";
import type {
  PortfolioChart,
  PortfolioPoint,
} from "@/lib/lunchmoney/net-worth-history";

export function PortfolioBalanceChart({
  chart,
  primaryCurrency,
  stacked,
  group,
  color,
}: {
  stacked: boolean;
  group: InvestmentGroupId | "investments";
  color: string;
  chart: PortfolioChart;
  primaryCurrency: string;
}) {
  const fillId = useId();
  return (
    <ChartContainer
      config={{}}
      className="@container/portfolio h-72 w-full [&_.recharts-curve.recharts-tooltip-cursor]:stroke-foreground"
    >
      <ComposedChart
        data={chart.points}
        margin={{ top: 8, right: 4, bottom: 4, left: 16 }}
      >
        <CartesianGrid
          vertical={false}
          stroke="var(--border)"
          strokeOpacity={0.7}
        />
        <XAxis
          dataKey="month"
          tickFormatter={formatMonthKey}
          tickLine={false}
          axisLine={false}
          minTickGap={30}
          tickMargin={8}
          interval="preserveStartEnd"
        />
        <YAxis
          domain={stacked ? undefined : chart.domain}
          orientation="right"
          tickCount={4}
          tickMargin={8}
          tickFormatter={(v: number) =>
            formatCompactCurrency(v, primaryCurrency)
          }
          tickLine={false}
          axisLine={false}
          width="auto"
        />
        <ChartTooltip
          cursor={{ strokeOpacity: 0.45 }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const point = payload[0].payload as PortfolioPoint;
            if (!stacked)
              return (
                <PerformanceTooltip
                  className="w-56 @2xs/portfolio:w-64 @sm/portfolio:w-80"
                  monthLabel={formatMonthKey}
                  point={point}
                  group={group}
                  currency={primaryCurrency}
                />
              );
            return (
              <ChartTooltipFrame className="w-56 max-w-viewport-inset space-y-2 p-3 tabular-nums @sm/portfolio:w-72">
                <div className="flex justify-between gap-3 border-b pb-2 font-medium">
                  <span className="text-muted-foreground">
                    {formatMonthKey(point.month)}
                  </span>
                  {formatCurrency(point.total, primaryCurrency, true)}
                </div>
                {chart.types.toReversed().map(({ id, label, color }) => {
                  const amount = point.balances[id];
                  if (amount === undefined) return null;
                  return (
                    <div key={id} className="flex items-center gap-2">
                      <span
                        className="size-2 shrink-0 rounded-xs bg-(--type-color)"
                        style={{ "--type-color": color } as React.CSSProperties}
                      />
                      <span className="flex-1">{label}</span>
                      <span className="font-medium">
                        {formatCurrency(amount, primaryCurrency, true)}
                      </span>
                    </div>
                  );
                })}
              </ChartTooltipFrame>
            );
          }}
        />
        {!stacked && (
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.18} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
        )}
        {!stacked && (
          <Area
            dataKey="total"
            fill={`url(#${fillId})`}
            fillOpacity={1}
            stroke="none"
            activeDot={false}
            isAnimationActive={false}
          />
        )}
        {stacked &&
          chart.types.map(({ id, color, label }) => (
            <Area
              key={id}
              name={label}
              stackId="balance"
              dataKey={(p: PortfolioPoint) => p.balances[id] ?? 0}
              fill={color}
              fillOpacity={0.52}
              stroke="var(--card)"
              strokeWidth={1.25}
              activeDot={false}
              isAnimationActive={false}
            />
          ))}
        <Line
          dataKey="total"
          stroke={color}
          strokeWidth={2.5}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
