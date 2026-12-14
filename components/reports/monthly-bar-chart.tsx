"use client";

import {
  Bar,
  ComposedChart,
  Curve,
  ReferenceLine,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import { cashFlowAxes } from "./cash-flow-axes";
import type { MonthlyReport } from "@/lib/lunchmoney/reports";
import { formatCompactCurrency, formatCurrency } from "@/lib/format";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

const config = {
  savingsRate: { label: "Savings rate", color: "var(--foreground)" },
  income: { label: "Income", color: "var(--sidebar-primary)" },
  spend: { label: "Spending", color: "var(--series-1)" },
  previous: { label: "Previous period", color: "var(--muted-foreground)" },
};

export function MonthlyBarChart({
  data,
  previous,
  dataKey,
  currency,
}: {
  data: MonthlyReport[];
  previous: MonthlyReport[];
  dataKey: "both" | "income" | "spend";
  currency: string;
}) {
  const both = dataKey === "both";
  const points = both
    ? data.length === 1
      ? [...previous, ...data]
      : data
    : data.map((m, i) => ({
        ...m,
        previous: previous[i][dataKey],
        previousLabel: previous[i].label,
      }));
  const showRate = both && points.some((m) => m.savingsRate !== null);
  const axes = showRate ? cashFlowAxes(points) : null;
  const keys = both
    ? (["income", "spend"] as const)
    : ([dataKey, "previous"] as const);
  return (
    <div className="space-y-3">
      {!both && (
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          {keys.map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span
                className="size-2 rounded-xs bg-(--swatch) data-[previous=true]:opacity-45"
                style={
                  {
                    "--swatch": config[k].color,
                  } as React.CSSProperties
                }
                data-previous={k === "previous"}
              />
              {config[k].label}
            </span>
          ))}
        </div>
      )}
      <ChartContainer
        config={config}
        className="aspect-auto h-56 w-full sm:h-64"
        initialDimension={{ width: 900, height: 256 }}
      >
        <ComposedChart
          data={points}
          barGap={3}
          barCategoryGap="22%"
          margin={{ left: 0, right: 6, top: 6 }}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="label"
            tickFormatter={
              both && points.length > 3
                ? (label: string) => label.slice(0, 3)
                : undefined
            }
            tickLine={false}
            axisLine={false}
            minTickGap={16}
            tickMargin={10}
            interval="preserveStartEnd"
          />
          <YAxis
            {...axes?.money}
            axisLine={false}
            tickLine={false}
            tickMargin={8}
            width="auto"
            tickFormatter={(v: number) => formatCompactCurrency(v, currency)}
          />
          {showRate && (
            <YAxis
              yAxisId="rate"
              orientation="right"
              {...axes?.rate}
              axisLine={false}
              tickLine={false}
              tickMargin={8}
              width="auto"
              tickFormatter={(value: number) => value + "%"}
            />
          )}
          {showRate && <ReferenceLine y={0} stroke="var(--muted-foreground)" />}
          <ChartTooltip
            filterNull={!showRate}
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={
              <ChartTooltipContent
                formatter={(v, name, item) => {
                  return (
                    <div className="flex w-full justify-between gap-5">
                      <span>
                        {name === "previous"
                          ? item.payload.previousLabel
                          : config[name as keyof typeof config].label}
                      </span>
                      <strong className="tabular-nums">
                        {name === "savingsRate"
                          ? v == null
                            ? "—"
                            : Number(v).toFixed(1) + "%"
                          : formatCurrency(Number(v), currency, true)}
                      </strong>
                    </div>
                  );
                }}
              />
            }
          />
          {keys.map((k) => (
            <Bar
              key={k}
              isAnimationActive={false}
              dataKey={k}
              fill={config[k].color}
              fillOpacity={k === "previous" ? 0.45 : 1}
              radius={[4, 4, 0, 0]}
              maxBarSize={54}
            />
          ))}
          {showRate && (
            <Line
              yAxisId="rate"
              dataKey="savingsRate"
              isAnimationActive={false}
              stroke={config.savingsRate.color}
              strokeWidth={3}
              shape={(props) => (
                <>
                  <Curve {...props} stroke="var(--card)" strokeWidth={6} />
                  <Curve {...props} />
                </>
              )}
              dot={{
                r: 4,
                fill: config.savingsRate.color,
                stroke: "var(--card)",
                strokeWidth: 2,
              }}
              activeDot={{ r: 5, stroke: "var(--card)" }}
            />
          )}
        </ComposedChart>
      </ChartContainer>
    </div>
  );
}
