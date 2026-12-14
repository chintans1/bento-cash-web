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

export function StackedBalanceChart({
  chart,
  primaryCurrency,
}: {
  chart: PortfolioChart;
  primaryCurrency: string;
}) {
  return (
    <ChartContainer config={{}} className="h-64 w-full">
      <ComposedChart
        data={chart.points}
        margin={{ top: 8, right: 14, bottom: 4, left: 4 }}
      >
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="month"
          tickFormatter={formatMonthKey}
          tickLine={false}
          axisLine={false}
          minTickGap={16}
          interval="preserveStartEnd"
        />
        <YAxis
          tickFormatter={(v: number) =>
            formatCompactCurrency(v, primaryCurrency)
          }
          tickLine={false}
          axisLine={false}
          width="auto"
        />
        <ChartTooltip
          cursor={{ stroke: "var(--muted-foreground)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const point = payload[0].payload as PortfolioPoint;
            return (
              <ChartTooltipFrame className="w-56 max-w-viewport-inset space-y-2 p-3 tabular-nums sm:w-72">
                <div className="flex justify-between gap-3 border-b pb-2 font-medium">
                  <span>{formatMonthKey(point.month)}</span>
                  {formatCurrency(point.total, primaryCurrency, true)}
                </div>
                {chart.types.map(({ id, label, color }) => {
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
        {chart.types.map(({ id, color, label }) => (
          <Area
            key={id}
            name={label}
            stackId="balance"
            dataKey={(p: PortfolioPoint) => p.balances[id] ?? 0}
            fill={color}
            fillOpacity={0.38}
            stroke="var(--card)"
            strokeWidth={1.5}
            activeDot={false}
            isAnimationActive={false}
          />
        ))}
        <Line
          dataKey="total"
          stroke="var(--foreground)"
          strokeWidth={2.5}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 0 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
