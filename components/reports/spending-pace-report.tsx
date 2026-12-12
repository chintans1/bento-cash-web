"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import Link from "next/link";
import { formatCompactCurrency, formatCurrency } from "@/lib/format";
import type { spendingPace } from "@/lib/lunchmoney/report-comparisons";
import { amountChange } from "./report-breakdown";
import { EmptyBreakdown, ReportMetric } from "./report-ui";

const config = {
  actual: { label: "This month", color: "var(--series-1)" },
  typical: {
    label: "Recent months average",
    color: "var(--muted-foreground)",
  },
};

export function SpendingPaceReport({
  pace,
  currency,
  today,
  baselineLabel,
}: {
  pace: ReturnType<typeof spendingPace>;
  currency: string;
  today: string;
  baselineLabel?: string;
}) {
  const money = (value: number) => formatCurrency(value, currency, true);
  const change = pace.typical === null ? null : pace.current - pace.typical;
  const baseline =
    baselineLabel ??
    (pace.baselineCount === 1
      ? "Previous active month"
      : `${pace.baselineCount}-month average`);
  const chartConfig = {
    ...config,
    typical: {
      ...config.typical,
      label: baselineLabel ?? config.typical.label,
    },
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h2 className="text-sm text-muted-foreground">
            Spent through{" "}
            {new Date(today + "T12:00:00").toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </h2>
          <p className="mt-1 text-3xl font-semibold tabular-nums">
            {money(pace.current)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {change === null
              ? "No comparison data"
              : amountChange(change, currency)}
          </p>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          {pace.typical !== null && (
            <ReportMetric
              label="By the same day"
              value={money(pace.typical)}
              note={baseline}
            />
          )}
          {pace.projected !== null && (
            <ReportMetric
              label="Projected month end"
              value={money(pace.projected)}
              note="Includes typical spending after today"
            />
          )}
        </div>
      </div>
      {pace.current === 0 && !pace.typical ? (
        <EmptyBreakdown>No spending to show yet.</EmptyBreakdown>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <span
                className="w-5 border-t-2 border-series-1"
                aria-hidden="true"
              />{" "}
              This month
            </span>
            {pace.typical !== null && (
              <span className="flex items-center gap-2">
                <span
                  className="w-5 border-t-2 border-dashed border-muted-foreground"
                  aria-hidden="true"
                />{" "}
                {chartConfig.typical.label}
              </span>
            )}
          </div>
          <ChartContainer
            config={chartConfig}
            className="aspect-auto h-64 w-full"
            initialDimension={{ width: 700, height: 256 }}
          >
            <LineChart data={pace.days} margin={{ right: 12 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="day" tickLine={false} axisLine={false} />
              <YAxis
                tickLine={false}
                axisLine={false}
                width="auto"
                tickFormatter={(value: number) =>
                  formatCompactCurrency(value, currency)
                }
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(day) => `Day ${day}`}
                    formatter={(value, name) => (
                      <div className="flex w-full justify-between gap-4">
                        <span>
                          {chartConfig[name as keyof typeof chartConfig]?.label}
                        </span>
                        <strong>{money(Number(value))}</strong>
                      </div>
                    )}
                  />
                }
              />
              <Line
                type="linear"
                dataKey="typical"
                stroke="var(--color-typical)"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={pace.days.length === 1}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="actual"
                stroke="var(--color-actual)"
                strokeWidth={3}
                dot={pace.days.length === 1}
                isAnimationActive={false}
              />
            </LineChart>
          </ChartContainer>
        </>
      )}
      {pace.typical !== null && pace.drivers.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">
            What’s driving the difference
          </h3>
          <ul className="divide-y divide-border">
            {pace.drivers.slice(0, 3).map((row) => (
              <li
                key={row.key}
                className="flex items-center justify-between gap-3 py-2 text-xs"
              >
                {row.amount > 0 ? (
                  <Link
                    className="underline underline-offset-2"
                    href={`/transactions?month=${today.slice(0, 7)}&direction=spending&category=${row.categoryId}&through=${today}`}
                  >
                    {row.name}
                  </Link>
                ) : (
                  <span>{row.name}</span>
                )}
                <span className="shrink-0 tabular-nums">
                  {amountChange(row.amount - row.previous, currency)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
