"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipFrame,
  type ChartConfig,
} from "@/components/ui/chart";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";
import { MONTH_NAMES, prevMonthOf } from "@/lib/date-utils";
import type { CumulativeSpendPoint } from "@/lib/lunchmoney/analytics";

const chartConfig = {
  current: { label: "This month", color: "var(--series-1)" },
  previous: { label: "Last month", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

type SpendView = "flexible" | "total";

/** Compact axis label: 1500 → $1.5K, 16000 → $16K */
function compact(value: number, currency: string): string {
  if (Math.abs(value) < 1000) return formatCurrency(value, currency);

  const thousands = value / 1000;
  const digits =
    Math.abs(thousands) < 10 && !Number.isInteger(thousands) ? 1 : 0;
  try {
    return `${new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    }).format(thousands)}K`;
  } catch {
    return `${thousands.toFixed(digits)}K ${currency.toUpperCase()}`;
  }
}

/**
 * Cumulative spend for the selected month drawn against the previous month, so
 * "am I running hot this month?" is answerable at a glance.
 */
export function SpendingTrendCard({
  data,
  year,
  month,
  primaryCurrency,
  loading,
  comparisonLoading,
  comparisonUnavailable,
}: {
  data: CumulativeSpendPoint[];
  year: number;
  month: number;
  primaryCurrency: string;
  loading: boolean;
  comparisonLoading: boolean;
  comparisonUnavailable: boolean;
}) {
  const [view, setView] = useState<SpendView>("flexible");
  const prev = prevMonthOf(year, month);
  const currentPoint = data.findLast((point) => point.currentTotal != null);
  const previousPoint = data.findLast(
    (point) =>
      point.day <= (currentPoint?.day ?? 0) && point.previousTotal != null
  );
  const currentFlexible = currentPoint?.currentFlexible ?? 0;
  const currentRecurring = currentPoint?.currentRecurring ?? 0;
  const currentTotal = currentPoint?.currentTotal ?? 0;
  const currentAmount = view === "flexible" ? currentFlexible : currentTotal;
  const previousAmount =
    view === "flexible"
      ? (previousPoint?.previousFlexible ?? 0)
      : (previousPoint?.previousTotal ?? 0);
  const diff = currentAmount - previousAmount;
  const chartData = useMemo(
    () =>
      data.map((point) => ({
        day: point.day,
        windowStart: point.windowStart,
        current:
          view === "flexible" ? point.currentFlexible : point.currentTotal,
        previous: comparisonUnavailable
          ? null
          : view === "flexible"
            ? point.previousFlexible
            : point.previousTotal,
      })),
    [data, view, comparisonUnavailable]
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-lg">Spending</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              3-day grouped · {MONTH_NAMES[month - 1]}
              {!comparisonUnavailable && ` vs ${MONTH_NAMES[prev.month - 1]}`}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xl font-semibold tabular-nums">
              {formatCurrency(currentAmount, primaryCurrency)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {comparisonUnavailable ? (
                "Comparison unavailable"
              ) : comparisonLoading ? (
                "Loading comparison…"
              ) : (
                <>
                  {diff >= 0 ? "+" : "−"}
                  {formatCurrency(Math.abs(diff), primaryCurrency)} vs last
                  month
                  {currentPoint ? ` through day ${currentPoint.day}` : ""}
                </>
              )}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label="Spending view"
            value={view}
            onChange={setView}
            options={[
              { value: "flexible", label: "Flexible" },
              { value: "total", label: "Total" },
            ]}
          />
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatCurrency(currentFlexible, primaryCurrency)} flexible ·{" "}
            {formatCurrency(currentRecurring, primaryCurrency)} recurring
          </p>
        </div>
      </CardHeader>
      <CardContent>
        <div className="mb-3 flex items-center gap-4 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-series-1" />
            <span className="text-muted-foreground">This month</span>
          </span>
          {!comparisonUnavailable && (
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full bg-muted-foreground" />
              <span className="text-muted-foreground">Last month</span>
            </span>
          )}
        </div>

        {loading || comparisonLoading ? (
          <Skeleton className="h-48 rounded-xl" />
        ) : (
          <ChartContainer config={chartConfig} className="h-48 w-full">
            <AreaChart
              data={chartData}
              margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
            >
              <defs>
                <linearGradient id="spend-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--series-1)"
                    stopOpacity={0.3}
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--series-1)"
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="day"
                type="number"
                domain={["dataMin", "dataMax"]}
                ticks={chartData.map((point) => point.day)}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 10 }}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={48}
                tick={{ fontSize: 10 }}
                tickFormatter={(v: number) => compact(v, primaryCurrency)}
              />
              <ChartTooltip
                cursor={{ stroke: "var(--border)" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const windowStart = Number(payload[0]?.payload?.windowStart);
                  const windowEnd = Number(label);
                  const windowLabel =
                    windowStart === windowEnd
                      ? `Day ${windowEnd}`
                      : `Days ${windowStart}–${windowEnd}`;
                  return (
                    <ChartTooltipFrame>
                      <p className="mb-1 text-muted-foreground">
                        {windowLabel}
                      </p>
                      {payload.map((entry) => (
                        <p
                          key={String(entry.dataKey)}
                          className="flex justify-between gap-4 tabular-nums"
                        >
                          <span className="text-muted-foreground">
                            {entry.dataKey === "current"
                              ? MONTH_NAMES[month - 1]
                              : MONTH_NAMES[prev.month - 1]}
                          </span>
                          <span className="font-medium">
                            {formatCurrency(
                              Number(entry.value),
                              primaryCurrency
                            )}
                          </span>
                        </p>
                      ))}
                    </ChartTooltipFrame>
                  );
                }}
              />
              {!comparisonUnavailable && (
                <Area
                  isAnimationActive={false}
                  dataKey="previous"
                  type="monotone"
                  stroke="var(--muted-foreground)"
                  strokeWidth={1.5}
                  fill="none"
                  connectNulls
                  dot={false}
                  activeDot={{ r: 3, strokeWidth: 0 }}
                />
              )}
              <Area
                isAnimationActive={false}
                dataKey="current"
                type="monotone"
                stroke="var(--series-1)"
                strokeWidth={2.5}
                fill="url(#spend-fill)"
                connectNulls
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0 }}
              />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}
