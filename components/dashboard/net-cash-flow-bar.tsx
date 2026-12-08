"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { formatCompactCurrency, formatCurrency } from "@/lib/format";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipFrame,
  type ChartConfig,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import type { MonthTotals } from "@/lib/lunchmoney/analytics";
import type { CashFlowMonthPoint } from "@/hooks/use-dashboard-data";

const chartConfig = {
  income: { label: "Income", color: "var(--positive)" },
  spend: { label: "Spend", color: "var(--negative)" },
} satisfies ChartConfig;

/**
 * Change against the same figure last month. `goodWhenUp` differs by row —
 * more income is good news, more spend isn't — so the color can't be derived
 * from the direction alone.
 */
function Delta({
  current,
  previous,
  goodWhenUp,
}: {
  current: number;
  previous: number;
  goodWhenUp: boolean;
}) {
  if (previous <= 0) return null;

  const pct = ((current - previous) / previous) * 100;
  if (Math.abs(pct) < 1) return null;

  const up = pct > 0;
  const good = up === goodWhenUp;
  const Arrow = up ? ArrowUp : ArrowDown;

  return (
    <span
      className={cn(
        "flex items-center gap-0.5 text-(length:--text-caption) tabular-nums",
        good ? "text-positive" : "text-negative"
      )}
    >
      <Arrow className="size-3" />
      {Math.abs(pct).toFixed(0)}%
    </span>
  );
}

/**
 * Income vs. spend for the month: the surplus/deficit headline, MoM deltas,
 * and a 3-month grouped bar chart ending at (and including) the selected month.
 */
export function NetCashFlowBar({
  income,
  spend,
  previous,
  history,
  historyLoading,
  primaryCurrency,
}: {
  income: number;
  spend: number;
  previous: MonthTotals;
  history: CashFlowMonthPoint[];
  historyLoading?: boolean;
  primaryCurrency: string;
}) {
  const surplus = income - spend;
  const isPositive = surplus >= 0;
  const savingsRate = income > 0 ? (surplus / income) * 100 : null;

  // What we want instead is a cashflow of 3 months prior (including)
  // Bar graph essentially
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="text-lg">Cash flow</CardTitle>
        <CardAction>
          <Link
            href="/reports?report=cash-flow"
            className="pointer-press -my-2 inline-flex min-h-10 items-center pl-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            Reports →
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <p
          className={cn(
            "font-heading text-3xl font-semibold tabular-nums",
            isPositive ? "text-positive" : "text-negative"
          )}
        >
          {isPositive ? "+" : "−"}
          {formatCurrency(Math.abs(surplus), primaryCurrency)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {isPositive ? "left over" : "overspent"}
          {savingsRate !== null &&
            ` · ${savingsRate.toFixed(0)}% of income ${isPositive ? "saved" : "over"}`}
        </p>

        <dl className="mt-5 flex flex-col gap-2.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <span className="size-2 rounded-full bg-positive" />
              Income
            </dt>
            <dd className="flex items-center gap-2">
              <Delta
                current={income}
                previous={previous.income}
                goodWhenUp={true}
              />
              <span className="font-mono tabular-nums">
                {formatCurrency(income, primaryCurrency)}
              </span>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <span className="size-2 rounded-full bg-negative" />
              Spend
            </dt>
            <dd className="flex items-center gap-2">
              <Delta
                current={spend}
                previous={previous.spend}
                goodWhenUp={false}
              />
              <span className="font-mono tabular-nums">
                {formatCurrency(spend, primaryCurrency)}
              </span>
            </dd>
          </div>
        </dl>

        <div className="mt-auto pt-5">
          {historyLoading ? (
            <Skeleton className="h-36 w-full rounded-xl" />
          ) : (
            <ChartContainer
              config={chartConfig}
              className="aspect-auto h-36 w-full"
            >
              <BarChart
                data={history}
                margin={{ top: 6, right: 4, left: -8, bottom: 0 }}
                barGap={4}
                barCategoryGap="24%"
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={6}
                  className="text-xs"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickCount={4}
                  tickFormatter={(value: number) =>
                    formatCompactCurrency(value, primaryCurrency)
                  }
                />
                <ChartTooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as
                      | CashFlowMonthPoint
                      | undefined;
                    if (!active || !point) return null;
                    const positive = point.net >= 0;
                    return (
                      <ChartTooltipFrame className="space-y-1">
                        <p className="font-medium text-foreground">
                          {point.fullLabel}
                        </p>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-muted-foreground">
                            <span className="size-2 rounded-full bg-positive" />
                            Income
                          </span>
                          <span className="font-mono font-medium tabular-nums">
                            {formatCurrency(point.income, primaryCurrency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-muted-foreground">
                            <span className="size-2 rounded-full bg-negative" />
                            Spend
                          </span>
                          <span className="font-mono font-medium tabular-nums">
                            {formatCurrency(point.spend, primaryCurrency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 border-t border-border pt-1">
                          <span className="text-muted-foreground">Net</span>
                          <span
                            className={cn(
                              "font-mono font-medium tabular-nums",
                              positive ? "text-positive" : "text-negative"
                            )}
                          >
                            {positive ? "+" : "−"}
                            {formatCurrency(
                              Math.abs(point.net),
                              primaryCurrency
                            )}
                          </span>
                        </div>
                      </ChartTooltipFrame>
                    );
                  }}
                />
                <Bar
                  dataKey="income"
                  fill="var(--color-income)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="spend"
                  fill="var(--color-spend)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
              </BarChart>
            </ChartContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
