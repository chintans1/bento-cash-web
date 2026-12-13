"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { SpendingPaceReport } from "@/components/reports/spending-pace-report";
import { formatFullMonthKey, monthKeyOf, prevMonthOf } from "@/lib/date-utils";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import type { Transaction } from "@/lib/lunchmoney/client";
import {
  spendingPace,
  type SpendingView,
} from "@/lib/lunchmoney/report-comparisons";

export function SpendingTrendCard({
  transactions,
  previousTransactions,
  categoryMap,
  year,
  month,
  primaryCurrency,
  loading,
  comparisonLoading,
  comparisonUnavailable,
  error,
}: {
  transactions: Transaction[];
  previousTransactions: Transaction[];
  categoryMap: Map<number, CategoryInfo>;
  year: number;
  month: number;
  primaryCurrency: string;
  loading: boolean;
  comparisonLoading: boolean;
  comparisonUnavailable: boolean;
  error: boolean;
}) {
  const [view, setView] = useState<SpendingView>("total");
  const now = new Date();
  const currentMonth =
    year === now.getFullYear() && month === now.getMonth() + 1;
  const day = currentMonth ? now.getDate() : new Date(year, month, 0).getDate();
  const previous = prevMonthOf(year, month);
  const pace = useMemo(
    () =>
      loading || error
        ? null
        : spendingPace(
            transactions,
            [
              {
                period: prevMonthOf(year, month),
                transactions: previousTransactions,
              },
            ],
            new Date(year, month - 1, day),
            categoryMap,
            view
          ),
    [
      loading,
      error,
      transactions,
      previousTransactions,
      year,
      month,
      day,
      categoryMap,
      view,
    ]
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Spending</CardTitle>
        {currentMonth && (
          <CardAction>
            <Link
              href="/reports?report=pace&baseline=1"
              className="pointer-press -my-2 inline-flex min-h-10 items-center pl-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Spending report →
            </Link>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <Skeleton aria-label="Loading spending" className="h-64 rounded-xl" />
        ) : !pace ? (
          <p className="text-sm text-muted-foreground" role="status">
            Couldn’t load spending for this month.
          </p>
        ) : (
          <>
            <SegmentedControl
              label="Spending view"
              value={view}
              onChange={setView}
              options={[
                { value: "total", label: "Total" },
                {
                  value: "flexible",
                  label: "Flexible",
                  ariaLabel:
                    "Flexible spending, excluding recurring transactions",
                },
              ]}
            />
            <SpendingPaceReport
              pace={pace}
              currency={primaryCurrency}
              compact
              actualLabel={
                currentMonth
                  ? "This month"
                  : formatFullMonthKey(monthKeyOf(year, month))
              }
              baselineLabel={formatFullMonthKey(
                monthKeyOf(previous.year, previous.month)
              )}
              comparisonStatus={
                comparisonLoading
                  ? "loading"
                  : comparisonUnavailable
                    ? "unavailable"
                    : undefined
              }
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
