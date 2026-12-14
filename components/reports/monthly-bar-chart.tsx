"use client";

import {
  Bar,
  BarChart,
  ReferenceLine,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyBreakdown } from "./report-ui";
import type { MonthlyReport } from "@/lib/lunchmoney/reports";
import { formatCompactCurrency, formatCurrency } from "@/lib/format";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

const config = {
  savingsRate: { label: "Savings rate", color: "var(--sidebar-primary)" },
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
  dataKey: "both" | "savingsRate" | "income" | "spend";
  currency: string;
}) {
  const both = dataKey === "both";
  const rate = dataKey === "savingsRate";
  const points =
    both || rate
      ? data.length === 1
        ? [...previous, ...data]
        : data
      : data.map((m, i) => ({
          ...m,
          previous: previous[i][dataKey],
          previousLabel: previous[i].label,
        }));
  if (rate && points.every((m) => m.savingsRate === null)) {
    return (
      <EmptyBreakdown>
        Savings rate needs a month with positive income.
      </EmptyBreakdown>
    );
  }
  const keys = rate
    ? (["savingsRate"] as const)
    : both
      ? (["income", "spend"] as const)
      : ([dataKey, "previous"] as const);
  return (
    <div className="space-y-3">
      {rate && points.some((m) => m.savingsRate === null) && (
        <p className="text-xs text-muted-foreground">
          Months without positive income have no savings rate.
        </p>
      )}
      {!both && !rate && (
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
        <BarChart
          data={points}
          barGap={3}
          barCategoryGap="22%"
          margin={{ left: 0, right: 6, top: 6 }}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="label"
            tickFormatter={
              rate && points.length > 6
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
            axisLine={false}
            tickLine={false}
            tickMargin={8}
            width="auto"
            tickFormatter={(v: number) =>
              rate ? v + "%" : formatCompactCurrency(v, currency)
            }
          />
          {rate && <ReferenceLine y={0} stroke="var(--muted-foreground)" />}
          <ChartTooltip
            filterNull={!rate}
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={
              <ChartTooltipContent
                formatter={(v, name, item) => {
                  if (rate) {
                    const month: MonthlyReport = item.payload;
                    return (
                      <div className="grid w-full grid-cols-2 gap-x-5 gap-y-1 tabular-nums">
                        <span>Savings rate</span>
                        <strong className="text-right">
                          {month.savingsRate === null
                            ? "—"
                            : month.savingsRate.toFixed(1) + "%"}
                        </strong>
                        <span>Income</span>
                        <span className="text-right">
                          {formatCurrency(month.income, currency, true)}
                        </span>
                        <span>Spending</span>
                        <span className="text-right">
                          {formatCurrency(month.spend, currency, true)}
                        </span>
                        <span>Saved</span>
                        <span className="text-right">
                          {formatCurrency(month.saved, currency, true)}
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div className="flex w-full justify-between gap-5">
                      <span>
                        {name === "previous"
                          ? item.payload.previousLabel
                          : config[name as keyof typeof config].label}
                      </span>
                      <strong className="tabular-nums">
                        {formatCurrency(Number(v), currency, true)}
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
        </BarChart>
      </ChartContainer>
    </div>
  );
}
