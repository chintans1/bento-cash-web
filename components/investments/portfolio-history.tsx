"use client";

import { useMemo } from "react";
import {
  ChangeValue,
  HISTORY_RANGES,
} from "@/components/accounts/net-worth-performance-card";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectItem,
  SelectContent,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { INVESTMENT_GROUPS } from "@/lib/accounts/investments";
import type { groupAccounts } from "@/lib/accounts/groups";
import { sumBalances, type NormalizedAccount } from "@/lib/accounts/normalize";
import type { BalanceHistoryAccount } from "@/lib/lunchmoney/client";
import { PortfolioBalanceChart } from "./portfolio-balance-chart";
import {
  computePortfolioHistory,
  type PortfolioChart,
} from "@/lib/lunchmoney/net-worth-history";
import { formatCurrency } from "@/lib/format";
import { formatMonthKey } from "@/lib/date-utils";

export function PortfolioHistory({
  groups,
  selected,
  selection,
  onSelect,
  chart: portfolioChart,
  range,
  onRangeChange,
  accounts: visible,
  history,
  error,
  primaryCurrency,
}: {
  selected: ReturnType<typeof groupAccounts>[number] | undefined;
  selection: string;
  onSelect: (id: string) => void;
  chart: PortfolioChart | null;
  range: number;
  onRangeChange: (range: number) => void;
  groups: ReturnType<typeof groupAccounts>;
  accounts: NormalizedAccount[];
  history: BalanceHistoryAccount[] | null;
  error: string | null;
  primaryCurrency: string;
}) {
  const bucket = INVESTMENT_GROUPS.find((g) => g.id === selected?.id);
  const group = bucket?.id ?? "investments";
  const validCount = visible.filter((a) => a.balanceValid).length;
  const canStack = portfolioChart?.canStack && portfolioChart.points.length > 1;
  const stacked = canStack && selection === "stacked";
  const options = [
    ...(canStack
      ? [{ value: "stacked", label: "All investments by type" }]
      : []),
    { value: "investments", label: "Total balance" },
    ...groups.map((g) => ({ value: g.id, label: g.label })),
  ];
  const chart = useMemo(() => {
    if (!selected || !history) return portfolioChart;
    return computePortfolioHistory(history, visible, range);
  }, [visible, history, range, selected, portfolioChart]);
  const first = chart?.points[0];
  const last = chart?.points.at(-1);
  const change =
    first && last && first !== last ? last.total - first.total : null;
  return (
    <Card className="gap-4">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{selected?.label ?? "Portfolio balance"}</CardTitle>
          <SegmentedControl
            label="History period"
            options={HISTORY_RANGES}
            value={range}
            onChange={onRangeChange}
          />
        </div>
        <div className="space-y-1">
          <p className="font-heading text-3xl font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-4xl">
            {validCount
              ? formatCurrency(sumBalances(visible), primaryCurrency, true)
              : "Unavailable"}
          </p>
          <p className="text-xs text-muted-foreground">
            {primaryCurrency.toUpperCase()} · {visible.length}{" "}
            {visible.length === 1 ? "account" : "accounts"}
            {validCount < visible.length &&
              ` · ${visible.length - validCount} unavailable`}
          </p>
          {change !== null && first && last && (
            <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground tabular-nums [&_span_span]:ml-1 [&_span_span]:inline">
              <ChangeValue
                currency={primaryCurrency}
                value={change}
                percent={
                  first.total ? (change / Math.abs(first.total)) * 100 : null
                }
                debt={false}
              />
              {formatMonthKey(first.month)} – {formatMonthKey(last.month)}
            </p>
          )}
        </div>
        {groups.length > 1 && (
          <Select
            items={options}
            value={stacked ? "stacked" : group}
            onValueChange={(v) => v && onSelect(v)}
          >
            <SelectTrigger
              size="sm"
              aria-label="Balance view"
              className="w-full text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {options.map((o) => (
                <SelectItem
                  key={o.value}
                  value={o.value}
                  className="text-xs *:data-[slot=select-item-text]:whitespace-normal"
                >
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </CardHeader>
      <CardContent className="px-2 sm:px-4">
        {error ? (
          <p role="alert" className="p-4 text-sm text-negative">
            {error}
          </p>
        ) : !chart ? (
          <Skeleton className="h-72 rounded-xl" />
        ) : chart.points.length < 2 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            The chart needs balances from at least two months.
          </p>
        ) : (
          <PortfolioBalanceChart
            chart={chart}
            primaryCurrency={primaryCurrency}
            stacked={!!stacked}
            group={group}
            color={
              bucket?.color ??
              (stacked ? "var(--foreground)" : "var(--series-1)")
            }
          />
        )}
        {change !== null && (
          <p className="px-2 text-xs text-pretty text-muted-foreground">
            Balance changes include deposits and withdrawals as well as
            investment gains and losses.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
