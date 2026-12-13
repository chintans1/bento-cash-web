"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import Link from "next/link";
import { formatCompactCurrency, formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { spendingPace } from "@/lib/lunchmoney/report-comparisons";
import { amountChange } from "./report-breakdown";
import { EmptyBreakdown, ReportMetric } from "./report-ui";

const config = {
  actual: { label: "This month", color: "var(--series-1)" },
  typical: { color: "var(--muted-foreground)" },
};

export function SpendingPaceReport({
  pace,
  currency,
  baselineLabel,
  actualLabel = config.actual.label,
  compact = false,
  comparisonStatus,
}: {
  pace: ReturnType<typeof spendingPace>;
  currency: string;
  baselineLabel?: string;
  actualLabel?: string;
  compact?: boolean;
  comparisonStatus?: "loading" | "unavailable";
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
    actual: { ...config.actual, label: actualLabel },
    typical: {
      ...config.typical,
      label: baseline,
    },
  };
  const spendingParams = new URLSearchParams({
    month: pace.throughDate.slice(0, 7),
    direction: "spending",
    through: pace.throughDate,
  });
  if (pace.view === "flexible") spendingParams.set("recurring", "exclude");
  const hasSpending = pace.days.some(
    ({ actual, typical }) => actual !== 0 || (typical ?? 0) !== 0
  );
  return (
    <div className={compact ? "space-y-4" : "space-y-5"}>
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h2 className="text-sm text-muted-foreground">
            Spent through{" "}
            {new Date(pace.throughDate + "T12:00:00").toLocaleDateString(
              "en-US",
              {
                month: compact ? "short" : "long",
                day: "numeric",
                year: compact ? undefined : "numeric",
              }
            )}
          </h2>
          <p
            className={cn(
              "mt-1 font-semibold tabular-nums",
              compact ? "text-2xl" : "text-3xl"
            )}
          >
            {money(pace.current)}
          </p>
          <p
            className="mt-1 text-xs text-muted-foreground"
            role={comparisonStatus ? "status" : undefined}
          >
            {comparisonStatus === "loading"
              ? "Loading comparison…"
              : comparisonStatus === "unavailable"
                ? "Comparison unavailable"
                : change === null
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
              note={
                compact ? undefined : "Includes typical spending after today"
              }
            />
          )}
        </div>
      </div>
      {!hasSpending ? (
        <EmptyBreakdown>No spending to show yet.</EmptyBreakdown>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <span
                className="w-5 border-t-2 border-series-1"
                aria-hidden="true"
              />{" "}
              {actualLabel}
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
            className={cn("aspect-auto w-full", compact ? "h-48" : "h-64")}
            initialDimension={{ width: 700, height: compact ? 192 : 256 }}
          >
            <LineChart
              data={pace.days}
              margin={{ right: 12 }}
              aria-label="Cumulative spending by day"
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                minTickGap={16}
                interval="preserveStartEnd"
              />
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
                    labelFormatter={(_, entries) =>
                      `Day ${entries[0].payload.day}`
                    }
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
                key={row.categoryId}
                className="flex min-h-10 items-center justify-between gap-3 py-1 text-xs"
              >
                {row.amount !== 0 ? (
                  <Link
                    className="inline-flex min-h-8 items-center rounded-sm underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    href={`/transactions?${spendingParams}&category=${row.categoryId}`}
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
