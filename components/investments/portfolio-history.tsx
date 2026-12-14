"use client";

import { useMemo, useState } from "react";
import {
  BalanceChart,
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
import { computePortfolioHistory } from "@/lib/lunchmoney/net-worth-history";
import { formatCurrency } from "@/lib/format";
import { formatMonthKey } from "@/lib/date-utils";

export function PortfolioHistory({
  groups,
  accounts,
  history,
  error,
  primaryCurrency,
}: {
  groups: ReturnType<typeof groupAccounts>;
  accounts: NormalizedAccount[];
  history: BalanceHistoryAccount[] | null;
  error: string | null;
  primaryCurrency: string;
}) {
  const [range, setRange] = useState(12);
  const [selection, setSelection] = useState("investments");
  const selected = groups.find((g) => g.id === selection);
  const bucket = INVESTMENT_GROUPS.find((g) => g.id === selected?.id);
  const group = bucket?.id ?? "investments";
  const visible = selected?.accounts ?? accounts;
  const options = [
    { value: "investments", label: "All investments" },
    ...groups.map((g) => ({ value: g.id, label: g.label })),
  ];
  const chart = useMemo(() => {
    if (!history) return null;
    return computePortfolioHistory(history, visible, range);
  }, [visible, history, range]);
  const first = chart?.points[0];
  const last = chart?.points.at(-1);
  const change =
    first && last && first !== last ? last.total - first.total : null;
  return (
    <Card className="gap-4">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Portfolio balance</CardTitle>
          <SegmentedControl
            label="History period"
            options={HISTORY_RANGES}
            value={range}
            onChange={setRange}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-heading text-3xl font-semibold tabular-nums">
            {visible.some((a) => a.balanceValid)
              ? formatCurrency(sumBalances(visible), primaryCurrency, true)
              : "Unavailable"}
          </p>
          {groups.length > 1 && (
            <Select
              items={options}
              value={group}
              onValueChange={(v) => v && setSelection(v)}
            >
              <SelectTrigger
                size="sm"
                aria-label="Investment type"
                className="max-w-full text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {options.map((o) => (
                  <SelectItem key={o.value} value={o.value} className="text-xs">
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {change !== null && first && last && (
          <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground tabular-nums">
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
      </CardHeader>
      <CardContent className="px-2 sm:px-4">
        {error ? (
          <p role="alert" className="p-4 text-sm text-negative">
            {error}
          </p>
        ) : !chart ? (
          <Skeleton className="h-64 rounded-xl" />
        ) : chart.points.length < 2 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            No balance history yet.
          </p>
        ) : (
          <BalanceChart
            chart={chart}
            group={group}
            primaryCurrency={primaryCurrency}
            color={bucket?.color}
          />
        )}
      </CardContent>
    </Card>
  );
}
