"use client";

import { formatFullMonthKey } from "@/lib/date-utils";
import { useViewParams } from "@/hooks/use-view-params";
import { useId, useMemo } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, XAxis, YAxis } from "recharts";
import type { NormalizedAccount } from "@/lib/accounts/normalize";
import { INVESTMENT_GROUPS } from "@/lib/accounts/investments";
import type { BalanceHistoryAccount } from "@/lib/lunchmoney/client";
import {
  computeNetWorthPerformance,
  type AccountGroup,
  type NetWorthPerformancePoint,
  type NetWorthPerformance,
} from "@/lib/lunchmoney/net-worth-history";
import { formatCompactCurrency, formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipFrame,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type GroupOption = { value: AccountGroup; label: string };

const CASH_OPTIONS: GroupOption[] = [
  { value: "all", label: "All" },
  { value: "checking", label: "Checking" },
  { value: "savings", label: "Savings" },
  { value: "other-cash", label: "Other cash" },
];
const ALL_INVESTMENTS: GroupOption = {
  value: "investments",
  label: "All investments",
};
const INVESTMENT_OPTIONS = INVESTMENT_GROUPS.map(({ id, label }) => ({
  value: id,
  label,
}));
const OTHER_OPTIONS: GroupOption[] = [
  { value: "debt", label: "Debt" },
  { value: "other", label: "Other" },
];
const GROUPS = [
  ...CASH_OPTIONS,
  ALL_INVESTMENTS,
  ...INVESTMENT_OPTIONS,
  ...OTHER_OPTIONS,
];
const OPTION_CLASS = "h-8 rounded-lg py-0 text-xs";

export const HISTORY_RANGES = [
  { value: 3, label: "3M" },
  { value: 6, label: "6M" },
  { value: 12, label: "1Y" },
  { value: 0, label: "All" },
];

export function useHistoryRange() {
  const { params, replace } = useViewParams();
  const range =
    HISTORY_RANGES.find((item) => String(item.value) === params.get("history"))
      ?.value ?? 12;
  function setRange(value: number) {
    replace({ history: value === 12 ? null : String(value) });
  }
  return { range, setRange };
}

const CHART_CONFIG = {};

function compactMonthLabel(month: string) {
  const [year, value] = month.split("-").map(Number);
  return new Date(year, value - 1).toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
  });
}

export function ChangeValue({
  percent,
  value,
  currency,
  debt,
}: {
  percent?: number | null;
  value: number | null;
  currency: string;
  debt: boolean;
}) {
  if (value === null || (value === 0 && percent == null)) {
    return <span className="text-muted-foreground">—</span>;
  }

  const improving = debt ? value < 0 : value > 0;
  return (
    <span
      className={cn(
        "text-right tabular-nums",
        value === 0
          ? "text-muted-foreground"
          : improving
            ? "text-positive"
            : "text-negative"
      )}
    >
      {value === 0 ? "" : value > 0 ? "+" : "−"}
      {formatCurrency(Math.abs(value), currency, true)}
      {percent != null && (
        <span className="block text-xs sm:ml-1 sm:inline">
          ({percent === 0 ? "" : percent > 0 ? "+" : "−"}
          {Math.abs(percent).toFixed(1)}%)
        </span>
      )}
    </span>
  );
}

export function PerformanceTooltip({
  className,
  monthLabel,
  point,
  group,
  currency,
}: {
  className?: string;
  monthLabel: (key: string) => string;
  point: NetWorthPerformancePoint;
  group: AccountGroup;
  currency: string;
}) {
  const label =
    group === "all"
      ? "Net worth"
      : GROUPS.find((item) => item.value === group)?.label;

  return (
    <ChartTooltipFrame
      className={cn("w-80 max-w-viewport-inset px-3 py-2.5", className)}
    >
      <p className="text-muted-foreground">{monthLabel(point.month)}</p>
      <div className="mt-0.5 flex items-baseline justify-between gap-4 font-medium">
        <span>{label}</span>
        <span className="tabular-nums">
          {formatCurrency(point.total, currency, true)}
        </span>
      </div>
      {point.previousMonth && (
        <div className="mt-0.5 flex flex-wrap justify-between gap-x-2 text-muted-foreground">
          <span>from {monthLabel(point.previousMonth)}</span>
          <ChangeValue
            value={point.change}
            percent={point.changePercent}
            currency={currency}
            debt={group === "debt"}
          />
        </div>
      )}

      {point.breakdown.length > 0 && (
        <div className="mt-2 space-y-1.5 border-t border-border pt-2">
          {point.breakdown.map((account) => (
            <div
              key={account.key}
              className="grid grid-cols-performance items-baseline gap-x-3"
            >
              <span className="truncate">{account.name}</span>
              <span className="tabular-nums">
                {formatCurrency(account.balance, currency, true)}
              </span>
              <ChangeValue
                value={account.change}
                currency={currency}
                debt={group === "debt"}
              />
            </div>
          ))}
        </div>
      )}
    </ChartTooltipFrame>
  );
}

export function NetWorthPerformanceCard({
  history,
  error,
  accounts,
  primaryCurrency,
  compact = false,
  reportRange,
}: {
  reportRange?: number | "ytd" | "all";
  history: BalanceHistoryAccount[] | null;
  error?: string | null;
  accounts: NormalizedAccount[];
  primaryCurrency: string;
  compact?: boolean;
}) {
  const monthLabel = compact ? compactMonthLabel : formatFullMonthKey;
  const { params, replace } = useViewParams();
  const group =
    GROUPS.find((item) => item.value === params.get("balance"))?.value ?? "all";
  const { range: localRange, setRange } = useHistoryRange();
  const range = reportRange ?? localRange;

  const chart = useMemo(() => {
    if (!history) return null;
    return computeNetWorthPerformance(history, accounts, group, range);
  }, [history, accounts, group, range]);

  const first = chart?.points[0]?.total;
  const latest = chart?.points.at(-1)?.total;
  const change =
    first !== undefined && latest !== undefined ? latest - first : null;
  const changePct =
    change !== null && first ? (change / Math.abs(first)) * 100 : null;
  const improving =
    change !== null && (group === "debt" ? change <= 0 : change >= 0);
  const Arrow = change !== null && change < 0 ? ArrowDownRight : ArrowUpRight;

  return (
    <Card
      size={compact ? "sm" : "default"}
      className={compact ? "gap-3" : "mb-6 gap-4"}
    >
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className={compact ? "text-sm font-semibold" : "text-lg"}>
            {compact ? "Balance history" : "Net worth history"}
          </CardTitle>
          {reportRange === undefined && (
            <SegmentedControl
              label="History period"
              options={HISTORY_RANGES}
              value={localRange}
              onChange={setRange}
              className="grid auto-cols-fr grid-flow-col"
            />
          )}
        </div>
        <Select
          items={GROUPS}
          value={group}
          onValueChange={(value) =>
            value && replace({ balance: value === "all" ? null : value })
          }
        >
          <SelectTrigger
            aria-label="Account group"
            size="sm"
            className={cn("w-full text-xs", !compact && "sm:w-56")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent
            alignItemWithTrigger={false}
            className="rounded-xl p-1"
          >
            {CASH_OPTIONS.map(({ value, label }) => (
              <SelectItem key={value} value={value} className={OPTION_CLASS}>
                {label}
              </SelectItem>
            ))}
            <SelectSeparator className="mx-1 my-1" />
            <SelectGroup aria-label="Investments" className="p-0">
              <SelectItem
                value={ALL_INVESTMENTS.value}
                className={cn(OPTION_CLASS, "font-semibold")}
              >
                {ALL_INVESTMENTS.label}
              </SelectItem>
              <div className="ms-3 border-s border-border ps-1">
                {INVESTMENT_OPTIONS.map(({ value, label }) => (
                  <SelectItem
                    key={value}
                    value={value}
                    className={OPTION_CLASS}
                  >
                    {label}
                  </SelectItem>
                ))}
              </div>
            </SelectGroup>
            <SelectSeparator className="mx-1 my-1" />
            {OTHER_OPTIONS.map(({ value, label }) => (
              <SelectItem key={value} value={value} className={OPTION_CLASS}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>

      {error ? (
        <CardContent>
          <p role="alert" className="text-sm text-negative">
            {error}
          </p>
        </CardContent>
      ) : history === null ? (
        <CardContent>
          <Skeleton className={cn("h-64 rounded-xl", compact && "h-40")} />
        </CardContent>
      ) : !chart || chart.points.length < 2 || latest === undefined ? (
        <CardContent className="py-14 text-center text-muted-foreground">
          No balance history for this account type.
        </CardContent>
      ) : (
        <>
          <CardContent className="flex flex-wrap items-end gap-x-4 gap-y-1">
            <p
              className={cn(
                "font-heading text-3xl font-semibold tabular-nums",
                compact && "text-2xl"
              )}
            >
              {formatCurrency(latest, primaryCurrency, true)}
            </p>
            {change !== null && changePct !== null && (
              <p
                className={cn(
                  "mb-1 flex items-center gap-1 text-sm font-medium tabular-nums",
                  compact && "text-xs",
                  improving ? "text-positive" : "text-negative"
                )}
              >
                <Arrow className="size-4" />
                {change >= 0 ? "+" : "−"}
                {formatCurrency(Math.abs(change), primaryCurrency, true)} (
                {changePct >= 0 ? "+" : "−"}
                {Math.abs(changePct).toFixed(1)}%)
              </p>
            )}
          </CardContent>

          <CardContent className="px-2 sm:px-4">
            <BalanceChart
              chart={chart}
              group={group}
              primaryCurrency={primaryCurrency}
              compact={compact}
            />
          </CardContent>
          {!compact && (
            <CardContent className="overflow-x-auto">
              <table className="w-full text-right text-xs whitespace-nowrap tabular-nums sm:text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th className="pb-2 text-left font-medium">Month</th>
                    <th className="pb-2 font-medium">Balance</th>
                    <th className="pb-2 font-medium">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {chart.points.toReversed().map((point) => (
                    <tr key={point.month} className="border-t">
                      <th scope="row" className="py-2.5 text-left font-medium">
                        {monthLabel(point.month)}
                      </th>
                      <td className="pl-3">
                        {formatCurrency(point.total, primaryCurrency, true)}
                      </td>
                      <td className="pl-3">
                        <ChangeValue
                          value={point.change}
                          percent={point.changePercent}
                          currency={primaryCurrency}
                          debt={group === "debt"}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          )}
        </>
      )}
    </Card>
  );
}

export function BalanceChart({
  chart,
  group,
  primaryCurrency,
  compact = false,
  color = "var(--series-1)",
}: {
  chart: NetWorthPerformance;
  group: AccountGroup;
  primaryCurrency: string;
  compact?: boolean;
  color?: string;
}) {
  const fillId = useId();
  const monthLabel = compact ? compactMonthLabel : formatFullMonthKey;
  return (
    <ChartContainer
      config={CHART_CONFIG}
      className={cn("h-64 w-full", compact && "h-40")}
    >
      <ComposedChart
        data={chart.points}
        margin={{ top: 8, right: 14, bottom: 4, left: 4 }}
      >
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="month"
          tickFormatter={monthLabel}
          tickLine={false}
          axisLine={false}
          minTickGap={compact ? 28 : 12}
          interval={compact ? "preserveEnd" : "preserveStartEnd"}
        />
        <YAxis
          domain={chart.domain}
          tickFormatter={(value: number) =>
            formatCompactCurrency(value, primaryCurrency)
          }
          tickLine={false}
          axisLine={false}
          width="auto"
        />
        <ChartTooltip
          cursor={{ stroke: "var(--border)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            return (
              <PerformanceTooltip
                monthLabel={monthLabel}
                point={payload[0].payload as NetWorthPerformancePoint}
                group={group}
                currency={primaryCurrency}
              />
            );
          }}
        />
        <Area
          dataKey="total"
          type="monotone"
          stroke={color}
          strokeWidth={2.5}
          fill={`url(#${fillId})`}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 0 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
