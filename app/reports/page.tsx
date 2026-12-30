"use client";

import { YearReview } from "@/components/reports/year-review";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useViewParams } from "@/hooks/use-view-params";
import { ArrowUpRight } from "lucide-react";
import { MonthSelector } from "@/components/month-selector";
import { NetWorthPerformanceCard } from "@/components/accounts/net-worth-performance-card";
import { useBalanceHistory } from "@/hooks/use-balance-history";
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
  SelectItem,
} from "@/components/ui/select";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { MonthlyBarChart } from "@/components/reports/monthly-bar-chart";
import { PlanReport } from "@/components/reports/plan-report";
import {
  ReportBreakdown,
  amountChange,
} from "@/components/reports/report-breakdown";
import { EmptyBreakdown, ReportMetric } from "@/components/reports/report-ui";
import { SpendingPaceReport } from "@/components/reports/spending-pace-report";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppData } from "@/hooks/use-app-data";
import { useAuth } from "@/hooks/use-auth";
import { useMonthTransactions } from "@/hooks/use-month-transactions";
import { useTransactionHistory } from "@/hooks/use-transaction-history";
import {
  formatFullMonthKey,
  lastFullMonths,
  monthKeyOf,
  prevMonthOf,
  nextMonthOf,
} from "@/lib/date-utils";
import { formatCurrency } from "@/lib/format";

import {
  compareIncome,
  compareSpending,
  spendingPace,
} from "@/lib/lunchmoney/report-comparisons";
import {
  buildMonthlyReports,
  yearToDatePeriods,
  reportMonths,
  type MonthlyReport,
} from "@/lib/lunchmoney/reports";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const reports = [
  { value: "cash-flow", label: "Cash flow" },
  { value: "spending", label: "Spending" },
  { value: "income", label: "Income" },
  { value: "plan", label: "Budget vs. actual" },
  {
    value: "year",
    label: (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        Year in review
        <Badge className="bg-sidebar-primary/10 px-1.5 text-sidebar-primary">
          Beta
        </Badge>
      </span>
    ),
  },
  { value: "net-worth", label: "Net worth" },
] as const;
type Report = (typeof reports)[number]["value"] | "pace";

const ranges = [
  ...[1, 3, 6, 12].map((value) => {
    const label = value === 1 ? "1 month" : `${value} months`;
    return {
      value,
      ariaLabel: label,
      label: (
        <>
          <span className="sm:hidden">{value}M</span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ),
    };
  }),
  { value: "ytd", label: "YTD" },
] as const;
const wealthRanges = [...ranges, { value: "all", label: "All" }] as const;
type ReportRange = (typeof ranges)[number]["value"];

const paceRanges = [
  { value: 1, label: "Last month" },
  { value: 3, label: "3 months" },
  { value: 6, label: "6 months" },
  { value: 12, label: "12 months" },
];

function useYearToDate(
  enabled: boolean,
  year: number,
  month: number,
  day: number
) {
  return useMemo(
    () => (enabled ? yearToDatePeriods(year, month, day) : null),
    [enabled, year, month, day]
  );
}

function ytdLabel(through: string) {
  const end = new Date(through + "T00:00:00");
  return `Jan 1 – ${end.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
}

function dateRange(periods: ReturnType<typeof lastFullMonths>) {
  const names = periods.map(({ year, month }) =>
    formatFullMonthKey(monthKeyOf(year, month))
  );
  return names.length === 1 ? names[0] : `${names[0]} – ${names.at(-1)}`;
}

function MonthlyDetails({
  months,
  currency,
}: {
  months: MonthlyReport[];
  currency: string;
}) {
  const money = (value: number) => formatCurrency(value, currency, true);
  return (
    <div className="overflow-x-auto">
      <ul className="divide-y @2xl/main:hidden">
        {months.toReversed().map((m) => (
          <li key={m.key}>
            <Link
              href={`/transactions?month=${m.key}`}
              className="block py-3 tabular-nums"
            >
              <span className="flex justify-between gap-2 font-medium">
                <span className="inline-flex items-center gap-1">
                  {m.label}
                  <ArrowUpRight aria-hidden className="size-3" />
                </span>
                <span
                  className={m.saved < 0 ? "text-negative" : "text-positive"}
                >
                  {money(m.saved)}
                  {m.savingsRate !== null
                    ? " (" + m.savingsRate.toFixed(1) + "%)"
                    : ""}
                </span>
              </span>
              <span className="mt-1 flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
                <span>Income {money(m.income)}</span>
                <span>Spending {money(m.spend)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-left whitespace-nowrap tabular-nums @2xl/main:table">
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">
              Month
            </th>
            {["Income", "Spending", "Saved", "Savings rate"].map((label) => (
              <th
                key={label}
                scope="col"
                className="py-2 pl-3 text-right font-medium"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-t border-border">
          {months.toReversed().map((month) => (
            <tr
              key={month.key}
              className="cursor-pointer focus-within:bg-muted/50 hover:bg-muted/50"
              onClick={(event) => {
                if (
                  (event.target as Element).closest("a") ||
                  window.getSelection()?.isCollapsed === false
                )
                  return;
                event.currentTarget.querySelector("a")?.click();
              }}
            >
              <th scope="row" className="py-3 pr-3 font-medium">
                <Link
                  href={`/transactions?month=${month.key}`}
                  className="inline-flex items-center gap-1 rounded-sm underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {month.label}
                  <ArrowUpRight
                    className="size-3 shrink-0"
                    aria-hidden="true"
                  />
                </Link>
              </th>
              <td className="py-3 pl-3 text-right">{money(month.income)}</td>
              <td className="py-3 pl-3 text-right">{money(month.spend)}</td>
              <td
                className={cn(
                  "py-3 pl-3 text-right font-semibold",
                  month.saved < 0 ? "text-negative" : "text-positive"
                )}
              >
                {money(month.saved)}
              </td>
              <td className="pl-3 text-right">
                {month.savingsRate !== null
                  ? month.savingsRate.toFixed(1) + "%"
                  : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WealthReport({
  scope,
  range,
}: {
  scope: string | null;
  range: ReportRange | "all";
}) {
  const { accounts, primaryCurrency } = useAppData();
  const { history, error } = useBalanceHistory(scope);
  return (
    <NetWorthPerformanceCard
      reportRange={range}
      history={history}
      error={error}
      accounts={accounts}
      primaryCurrency={primaryCurrency}
    />
  );
}

export default function ReportsPage() {
  const { hasDataSource, dataScopeKey } = useAuth();
  return hasDataSource ? (
    <Suspense
      fallback={
        <Skeleton aria-label="Loading reports" className="h-72 rounded-2xl" />
      }
    >
      <ReportsWorkspace key={dataScopeKey} scope={dataScopeKey} />
    </Suspense>
  ) : (
    <ConnectionPrompt />
  );
}

function ReportsWorkspace({ scope }: { scope: string | null }) {
  const { categoryMap, catGroups, primaryCurrency, loading, error, retry } =
    useAppData();
  const { params: searchParams, replace } = useViewParams();
  const active: Report =
    searchParams.get("report") === "pace"
      ? "pace"
      : (reports.find(({ value }) => value === searchParams.get("report"))
          ?.value ?? "cash-flow");
  const wealthActive = active === "net-worth";
  const range =
    ranges.find(({ value }) => String(value) === searchParams.get("range"))
      ?.value ?? (wealthActive ? 12 : 6);
  const wealthRange = searchParams.get("range") === "all" ? "all" : range;
  const group =
    searchParams.get("group") === "merchant" ? "merchant" : "category";

  const paceRange =
    paceRanges.find(
      ({ value }) => String(value) === searchParams.get("baseline")
    )?.value ?? 3;

  function setReportParam(
    key: "report" | "range" | "group" | "baseline",
    value: string
  ) {
    replace({
      ...(key === "report" &&
      value !== "net-worth" &&
      searchParams.get("range") === "all"
        ? { range: null }
        : {}),
      [key]: value,
    });
  }
  const paceActive = active === "pace";
  const planActive = active === "plan";
  const annual = active === "year";
  const [attempt, setAttempt] = useState(0);
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth() + 1;
  const ytd = useYearToDate(
    range === "ytd" && !paceActive && !annual && !wealthActive && !planActive,
    year,
    month,
    today.getDate()
  );
  const size = range === "ytd" ? month : range;
  const count = paceActive ? paceRange : size * 2;
  const history = useTransactionHistory(
    ytd?.periods ?? count,
    annual || planActive || wealthActive ? null : scope,
    attempt
  );
  const planMonth = searchParams.get("planMonth");
  const budgetPeriod =
    planMonth &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(planMonth) &&
    planMonth <= monthKeyOf(year, month)
      ? {
          year: Number(planMonth.slice(0, 4)),
          month: Number(planMonth.slice(5)),
        }
      : prevMonthOf(year, month);
  function setBudgetPeriod(next: { year: number; month: number }) {
    replace({ planMonth: monthKeyOf(next.year, next.month) });
  }
  const currentMonth = useMonthTransactions(
    year,
    month,
    paceActive && scope !== null ? JSON.stringify([scope, attempt]) : null
  );
  const periods = ytd?.periods ?? lastFullMonths(count);
  const currentPeriods = periods.slice(-size);
  const previousPeriods = periods.slice(0, size);
  const periodLabel = ytd
    ? ytdLabel(ytd.currentThrough)
    : dateRange(currentPeriods);
  const previousLabel = ytd
    ? ytdLabel(ytd.previousThrough)
    : dateRange(previousPeriods);
  const data = (() => {
    if (!history.months || paceActive || annual || planActive || wealthActive)
      return null;
    const months = reportMonths(
      history.months,
      size,
      size,
      ytd?.currentThrough
    );
    const previous = reportMonths(
      history.months,
      0,
      size,
      ytd?.previousThrough
    );
    return {
      current: buildMonthlyReports(months, currentPeriods, categoryMap),
      previous: buildMonthlyReports(previous, previousPeriods, categoryMap),
      spending:
        active === "income"
          ? []
          : compareSpending(
              months.flat(),
              previous.flat(),
              categoryMap,
              active === "spending" ? group : "category"
            ),
      income:
        active === "income"
          ? compareIncome(months.flat(), previous.flat(), categoryMap)
          : [],
    };
  })();
  const pace =
    paceActive && history.months && !currentMonth.loading
      ? spendingPace(
          currentMonth.transactions,
          history.months.map((transactions, i) => ({
            transactions,
            period: periods[i],
          })),
          today,
          categoryMap
        )
      : null;
  const fail = history.error || (paceActive && currentMonth.error);

  return (
    <div>
      <PageHeader
        title="Reports"
        actions={
          planActive ? (
            <MonthSelector
              {...budgetPeriod}
              onSelectMonth={setBudgetPeriod}
              onToday={() => setBudgetPeriod({ year, month })}
              onPrev={() =>
                setBudgetPeriod(
                  prevMonthOf(budgetPeriod.year, budgetPeriod.month)
                )
              }
              onNext={() =>
                setBudgetPeriod(
                  nextMonthOf(budgetPeriod.year, budgetPeriod.month)
                )
              }
            />
          ) : annual || paceActive ? undefined : (
            <SegmentedControl
              label="Report period"
              options={wealthActive ? wealthRanges : ranges}
              value={wealthActive ? wealthRange : range}
              onChange={(v) => setReportParam("range", String(v))}
              className="[&_button]:px-2"
            />
          )
        }
      />
      <div className="space-y-page-gap">
        <nav
          aria-label="Reports"
          className="hidden flex-wrap gap-x-5 gap-y-2 border-b @3xl/main:flex"
        >
          {reports.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={(paceActive ? "spending" : active) === value}
              onClick={() => setReportParam("report", value)}
              className="-mb-px border-b-2 border-transparent pt-1 pb-3 text-sm font-medium text-muted-foreground hover:text-foreground aria-pressed:border-sidebar-primary aria-pressed:text-foreground"
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="@3xl/main:hidden">
          <Select
            items={[...reports]}
            value={paceActive ? "spending" : active}
            onValueChange={(v) => v && setReportParam("report", v)}
          >
            <SelectTrigger aria-label="Report" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {reports.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!annual && !planActive && !wealthActive && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {paceActive ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  Compare with
                </span>
                <SegmentedControl
                  className="[&_button]:px-1.5"
                  label="Spending pace baseline"
                  options={paceRanges}
                  value={paceRange}
                  onChange={(v) => setReportParam("baseline", String(v))}
                />
              </div>
            ) : (
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h2 className="text-sm font-medium">{periodLabel}</h2>
                <span className="text-xs text-muted-foreground">
                  compared with {previousLabel}
                </span>
              </div>
            )}
            {(active === "spending" || paceActive) && (
              <SegmentedControl
                label="Spending view"
                options={[
                  { value: "spending", label: "Breakdown" },
                  { value: "pace", label: "This month’s pace" },
                ]}
                value={active}
                onChange={(v) => setReportParam("report", v)}
              />
            )}
          </div>
        )}
        {error ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert">Couldn’t load report data.</p>
            <Button size="sm" variant="outline" onClick={retry}>
              Try again
            </Button>
          </div>
        ) : loading ? (
          <Skeleton className="h-72" />
        ) : annual ? (
          <YearReview scope={scope} />
        ) : wealthActive ? (
          <WealthReport scope={scope} range={wealthRange} />
        ) : planActive ? (
          <PlanReport
            key={monthKeyOf(budgetPeriod.year, budgetPeriod.month)}
            {...budgetPeriod}
            currency={primaryCurrency}
            scope={scope}
            categories={categoryMap}
            groups={catGroups}
          />
        ) : fail ? (
          <Card>
            <CardContent className="space-y-3">
              <p role="alert">Couldn’t load transactions for this report.</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAttempt((current) => current + 1)}
              >
                Try again
              </Button>
            </CardContent>
          </Card>
        ) : (paceActive ? !pace : !data) ? (
          <Skeleton aria-label="Loading report" className="h-72 rounded-2xl" />
        ) : paceActive && pace ? (
          <Card>
            <CardContent>
              <SpendingPaceReport
                pace={pace}
                currency={primaryCurrency}
                baselineLabel={
                  paceRange === 1
                    ? formatFullMonthKey(
                        monthKeyOf(periods[0].year, periods[0].month)
                      )
                    : undefined
                }
              />
            </CardContent>
          </Card>
        ) : (
          data && (
            <PeriodReport
              data={data}
              report={active}
              range={range}
              currency={primaryCurrency}
              key={active + group + range}
              group={group}
              onGroupChange={(value) => setReportParam("group", value)}
            />
          )
        )}
        {!annual && !planActive && !wealthActive && (
          <details className="text-xs text-muted-foreground">
            <summary className="w-fit cursor-pointer rounded-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              How these numbers are calculated
            </summary>
            <p className="mt-2 max-w-prose leading-relaxed">
              Income includes credits in income categories and uncategorized
              credits. Refunds reduce spending in their category. Amounts use
              your budget currency. Categories excluded from totals are left
              out, along with pending and deleted transactions. Saved is income
              minus spending. For payroll investments and withholding, see{" "}
              <Link href="/budget" className="underline underline-offset-2">
                Budget
              </Link>
              .
            </p>
          </details>
        )}
      </div>
    </div>
  );
}

function PeriodReport({
  data,
  report,
  range,
  currency,
  group,
  onGroupChange,
}: {
  data: {
    current: MonthlyReport[];
    previous: MonthlyReport[];
    spending: ReturnType<typeof compareSpending>;
    income: ReturnType<typeof compareIncome>;
  };
  report: Report;
  range: ReportRange;
  currency: string;
  group: "category" | "merchant";
  onGroupChange: (group: "category" | "merchant") => void;
}) {
  const { current, previous } = data;
  const income = current.reduce((sum, month) => sum + month.income, 0);
  const spend = current.reduce((sum, month) => sum + month.spend, 0);
  const saved = income - spend;
  const incomeChange =
    income - previous.reduce((sum, month) => sum + month.income, 0);
  const spendChange =
    spend - previous.reduce((sum, month) => sum + month.spend, 0);
  const savedChange = incomeChange - spendChange;
  const money = (value: number) => formatCurrency(value, currency, true);
  const isIncome = report === "income";

  const cash = report === "cash-flow";
  const amount = isIncome ? income : spend;
  const rows = isIncome ? data.income : data.spending;
  const hasActivity = current.some((m) => m.income !== 0 || m.spend !== 0);
  const rate = income > 0 ? ((saved / income) * 100).toFixed(1) + "%" : "—";
  const comparison = isIncome ? incomeChange : spendChange;
  return (
    <>
      <Card>
        <CardContent className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
            <div>
              <h2 className="text-sm font-medium text-muted-foreground">
                {cash
                  ? "Net cash flow"
                  : isIncome
                    ? "Total income"
                    : "Total spending"}
              </h2>
              <p
                className={cn(
                  "mt-1 text-3xl font-semibold tabular-nums",
                  cash && saved < 0 && "text-negative"
                )}
              >
                {money(cash ? saved : amount)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {amountChange(cash ? savedChange : comparison, currency)}
                {cash && income > 0 && (
                  <span className="block @2xl/main:hidden">
                    {rate} savings rate
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-3 @2xl/main:gap-x-8">
              {cash ? (
                <>
                  <ReportMetric
                    label="Income"
                    color="var(--sidebar-primary)"
                    value={money(income)}
                    note={amountChange(incomeChange, currency)}
                  />
                  <ReportMetric
                    label="Spending"
                    color="var(--series-1)"
                    value={money(spend)}
                    note={amountChange(spendChange, currency)}
                  />
                  <div className="hidden @2xl/main:block">
                    <ReportMetric
                      label="Savings rate"
                      color="var(--foreground)"
                      value={rate}
                    />
                  </div>
                </>
              ) : (
                <>
                  <ReportMetric
                    label="Monthly average"
                    value={money(amount / current.length)}
                  />
                  <ReportMetric
                    label={
                      isIncome
                        ? "Top source"
                        : group === "merchant"
                          ? "Top merchant"
                          : "Top category"
                    }
                    value={rows[0]?.amount > 0 ? rows[0].name : "—"}
                    note={
                      rows[0]?.amount > 0 ? money(rows[0].amount) : undefined
                    }
                  />
                </>
              )}
            </div>
          </div>
          {hasActivity &&
          (cash || current.some((m) => (isIncome ? m.income : m.spend))) ? (
            <MonthlyBarChart
              data={current}
              previous={previous}
              dataKey={cash ? "both" : isIncome ? "income" : "spend"}
              currency={currency}
            />
          ) : (
            <EmptyBreakdown>
              No {cash ? "cash flow" : isIncome ? "income" : "spending"} in this
              period.
            </EmptyBreakdown>
          )}
          {!cash && hasActivity && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                Monthly totals
              </summary>
              <MonthlyDetails months={current} currency={currency} />
            </details>
          )}
        </CardContent>
      </Card>
      {cash ? (
        <Card>
          <CardHeader>
            <CardTitle>Month by month</CardTitle>
          </CardHeader>
          <CardContent>
            <MonthlyDetails months={current} currency={currency} />
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>
            {isIncome
              ? "Income by source"
              : cash
                ? "Where your money went"
                : "Spending breakdown"}
          </CardTitle>
          {cash ? (
            <Link
              className="text-sm text-sidebar-primary hover:underline"
              href={`/reports?report=spending&range=${range}`}
            >
              Explore spending
            </Link>
          ) : (
            !isIncome && (
              <SegmentedControl
                label="Group spending by"
                value={group}
                onChange={onGroupChange}
                options={[
                  { value: "category", label: "Category" },
                  { value: "merchant", label: "Merchant" },
                ]}
              />
            )
          )}
        </CardHeader>
        <CardContent>
          <ReportBreakdown
            key={JSON.stringify([range, isIncome, cash, group])}
            rows={rows}
            currency={currency}
            periodStart={current[0].key}
            total={amount}
            kind={isIncome ? "source" : cash ? "category" : group}
          />
        </CardContent>
      </Card>
    </>
  );
}
