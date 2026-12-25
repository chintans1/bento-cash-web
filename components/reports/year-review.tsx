import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useBudgetPlan } from "@/hooks/use-budget-plan";
import { useTransactionHistory } from "@/hooks/use-transaction-history";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatCurrency, formatShortDate } from "@/lib/format";
import {
  monthKeyOf,
  formatFullMonthKey,
  formatMonthKey,
} from "@/lib/date-utils";
import {
  prepareYear,
  summarizeYear,
  combineGroups,
  splitPayroll,
  type Mode,
} from "@/lib/lunchmoney/year-review";
import { ReportMetric } from "./report-ui";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { YearFlow } from "./year-flow";

export function YearReview({ scope }: { scope: string | null }) {
  const today = new Date();
  const current = today.getFullYear();
  const [year, setYear] = useState(current);
  const [attempt, setAttempt] = useState(0);
  const count = year === current ? today.getMonth() + 1 : 12;
  const through =
    year === current
      ? monthKeyOf(year, count) + "-" + String(today.getDate()).padStart(2, "0")
      : year + "-12-31";
  const { activeConnection, isDemo } = useAuth();
  const { accounts, categoryMap, tags, catGroups, primaryCurrency } =
    useAppData();
  const { plan, loadError, retry } = useBudgetPlan(
    activeConnection?.id ?? null,
    isDemo
  );
  const { months, error } = useTransactionHistory(count, scope, attempt, year);
  const data = useMemo(
    () =>
      months &&
      plan &&
      prepareYear(
        months,
        through,
        categoryMap,
        plan,
        tags,
        new Set(accounts.filter((a) => a.type === "cash").map((a) => a.id))
      ),
    [months, through, categoryMap, plan, tags, accounts]
  );
  const groups = useMemo(() => {
    const map = new Map<number, string>();
    for (const group of catGroups)
      if (group.groupName)
        for (const item of group.items) map.set(item.id, group.groupName);
    return map;
  }, [catGroups]);
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-xl font-semibold">
            {year} in review
          </h2>
          <p className="text-xs text-muted-foreground">
            Jan 1 – {formatShortDate(through)} · {primaryCurrency.toUpperCase()}
          </p>
        </div>
        <div className="flex gap-1">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Previous year"
            disabled={year <= 1900}
            onClick={() => setYear(year - 1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Next year"
            disabled={year >= current}
            onClick={() => setYear(year + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      {error || loadError ? (
        <div role="alert">
          Couldn’t load the full year.{" "}
          <Button
            variant="outline"
            onClick={() => {
              if (loadError) retry();
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : !data ? (
        <Skeleton className="h-96" aria-label="Loading year" />
      ) : (
        <Review
          key={year}
          data={data}
          groups={groups}
          currency={primaryCurrency}
        />
      )}
    </>
  );
}

function Review({
  data,
  groups,
  currency,
}: {
  data: ReturnType<typeof prepareYear>;
  groups: Map<number, string>;
  currency: string;
}) {
  const [mode, setMode] = useState<Mode>("Separate");
  const [overrides, setOverrides] = useState(new Set<number>());
  const [estimate, setEstimate] = useState(true);
  const [grouped, setGrouped] = useState(false);
  const { left, right, spent, balance, count, oneOff, monthly } = useMemo(
    () => summarizeYear(data, mode, overrides, groups),
    [data, mode, overrides, groups]
  );
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const { amount, missing, perCheck, samples } = data.estimate;
  const estimated = estimate && amount > 0;
  const invested = data.invested + (estimated ? amount : 0);
  const payroll = splitPayroll(invested, estimate ? data.weights : new Map());
  const income = data.income + invested;
  const saved = income - spent;
  const adjusted = mode === "Hide" && count > 0;
  const rate = income > 0 ? ((saved / income) * 100).toFixed(1) + "%" : null;
  const peak = monthly.reduce((a, b) => (a.spent >= b.spent ? a : b));
  const best = monthly.reduce((a, b) =>
    a.received - a.spent - a.transferred >= b.received - b.spent - b.transferred
      ? a
      : b
  );
  const scale = Math.max(
    ...monthly.map((m) => Math.abs(m.received - m.spent - m.transferred)),
    1
  );
  const [selected, setSelected] = useState<string>();
  const month =
    monthly.find((m) => m.key === selected) ??
    (best.received > best.spent + best.transferred ? best : peak);
  const rows = grouped ? combineGroups(right) : right;
  const largest = rows.find((r) => !r.kind);
  if (!income && !data.transferred && !data.purchases.length)
    return (
      <Card>
        <CardContent>No posted transactions this year.</CardContent>
      </Card>
    );
  return (
    <>
      <Card>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-2xl font-semibold tracking-tight @2xl/main:text-3xl">
                {adjusted ? "Without one-offs, " : ""}
                {saved < 0 ? (
                  <>{money(-saved)} over income</>
                ) : rate ? (
                  <>
                    {estimated ? "≈ " : ""}
                    {rate} saved
                  </>
                ) : (
                  <>Cash flow</>
                )}
              </h3>
              <div className="mt-1 text-sm text-muted-foreground tabular-nums">
                {money(income)} in ·{" "}
                {spent < 0
                  ? money(-spent) + " net refunds"
                  : money(spent) + " spent"}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Sheet>
                <SheetTrigger render={<Button variant="outline" size="sm" />}>
                  Investments
                </SheetTrigger>
                <SheetContent className="overflow-y-auto">
                  <SheetHeader>
                    <SheetTitle>
                      Investments · {money(invested + data.transferred)}
                    </SheetTitle>
                  </SheetHeader>
                  <div className="space-y-5 px-6 pb-6">
                    <div className="space-y-2">
                      <h4 className="font-semibold">From paychecks</h4>
                      {payroll.map((row) => (
                        <div
                          key={row.name}
                          className="flex justify-between gap-2"
                        >
                          <span>{row.name}</span>
                          <strong>{money(row.amount)}</strong>
                        </div>
                      ))}
                      {estimate &&
                        payroll.length > 0 &&
                        data.weights.size > 0 && (
                          <p className="text-xs text-muted-foreground">
                            Estimated split using your salary plan’s deduction
                            names and proportions. Stubs only provide the total.
                          </p>
                        )}
                    </div>
                    <div className="flex justify-between">
                      <span>Recorded</span>
                      <strong>{money(data.invested)}</strong>
                    </div>
                    {amount > 0 ? (
                      <>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={estimate}
                            onChange={(e) => setEstimate(e.target.checked)}
                          />
                          Include estimates
                          <strong className="ml-auto">{money(amount)}</strong>
                        </label>
                        <p>
                          {missing} {missing === 1 ? "payday" : "paydays"} ×{" "}
                          {money(perCheck)}.{" "}
                          {samples
                            ? `Based on ${samples === 1 ? "one recorded paycheck" : "the median of " + samples + " recorded paychecks"} this year.`
                            : "Based on your current salary and investment deductions."}{" "}
                          Actual contributions may differ.
                        </p>
                      </>
                    ) : (
                      <p>
                        No estimates added. Estimates require posted paydays and
                        a recorded contribution or salary deduction.
                      </p>
                    )}
                    {data.stubOnly > 0 && (
                      <p>
                        {money(data.stubOnly)} in net pay came from stubs in
                        months without deposits.
                      </p>
                    )}
                    {data.conflicts.length > 0 && (
                      <p>
                        Deposits and stubs differ in{" "}
                        {data.conflicts.map(formatMonthKey).join(", ")}. Cash
                        income uses deposits.
                      </p>
                    )}
                    <div className="space-y-2 border-t pt-4">
                      <h4 className="font-semibold">From cash accounts</h4>
                      {Array.from(data.transfers, ([name, n]) => (
                        <div key={name} className="flex justify-between">
                          <span>{name}</span>
                          <strong>{money(n)}</strong>
                        </div>
                      ))}
                      <p className="text-sm text-muted-foreground">
                        Tag the outgoing transfer{" "}
                        <strong>Investment: Roth IRA</strong> or{" "}
                        <strong>Investment: Brokerage</strong>. Use one tag per
                        transfer. These move cash into savings without adding
                        income.
                      </p>
                      <Link className="block underline" href="/transactions">
                        View transactions
                      </Link>
                    </div>
                    <Link className="block underline" href="/budget">
                      Review salary plan
                    </Link>
                  </div>
                </SheetContent>
              </Sheet>
              <Sheet>
                <SheetTrigger render={<Button variant="outline" size="sm" />}>
                  One-offs{count ? ` · ${count}` : ""}
                </SheetTrigger>
                <SheetContent className="overflow-y-auto data-[side=right]:w-full">
                  <SheetHeader>
                    <SheetTitle>One-offs · {money(oneOff)}</SheetTitle>
                    <SegmentedControl
                      label="One-off spending"
                      options={(["Separate", "Include", "Hide"] as const).map(
                        (value) => ({ value, label: value })
                      )}
                      value={mode}
                      onChange={setMode}
                    />
                  </SheetHeader>
                  <Purchases
                    data={data}
                    money={money}
                    overrides={overrides}
                    toggle={(id) => {
                      const next = new Set(overrides);
                      if (!next.delete(id)) next.add(id);
                      setOverrides(next);
                    }}
                  />
                </SheetContent>
              </Sheet>
            </div>
          </div>
          {estimate && invested > 0 && (estimated || data.weights.size > 0) && (
            <p className="text-xs text-muted-foreground">
              {estimated && (
                <>
                  Includes {money(amount)} estimated from{" "}
                  {samples === 1
                    ? "one pay stub"
                    : samples
                      ? samples + " pay stubs"
                      : "your salary plan"}
                  .{" "}
                </>
              )}
              {data.weights.size > 0 &&
                samples > 0 &&
                "Payroll split based on your salary plan."}
            </p>
          )}
          {adjusted && (
            <p className="text-sm">
              {money(oneOff)} hidden · Actual spending {money(spent + oneOff)}
            </p>
          )}
          {left.length || invested ? (
            <YearFlow
              left={left}
              right={rows}
              invested={invested}
              payroll={payroll}
              currency={currency}
            />
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            {groups.size > 0 && (
              <SegmentedControl
                label="Spending by"
                options={[
                  { value: "categories", label: "Categories" },
                  { value: "groups", label: "Groups" },
                ]}
                value={grouped ? "groups" : "categories"}
                onChange={(v) => setGrouped(v === "groups")}
              />
            )}
            <span className="text-sm tabular-nums">
              {money(balance)} net cash · {money(invested + data.transferred)}{" "}
              invested
            </span>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-heading text-lg font-semibold">
              {adjusted ? "Adjusted cash flow" : "Monthly cash flow"}
            </h3>
            <Link
              href={`/transactions?month=${month.key}`}
              className="text-sm underline underline-offset-4"
            >
              {formatMonthKey(month.key)} ·{" "}
              {money(month.received - month.spent - month.transferred)} ↗
            </Link>
          </div>
          <div className="flex gap-1 sm:gap-3">
            {monthly.map((m) => {
              const net = m.received - m.spent - m.transferred;
              return (
                <button
                  key={m.key}
                  title={formatMonthKey(m.key) + " · " + money(net)}
                  aria-label={formatMonthKey(m.key) + " " + money(net)}
                  aria-pressed={m === month}
                  onClick={() => setSelected(m.key)}
                  className="min-w-0 flex-1 rounded-lg py-2 text-xs hover:bg-muted aria-pressed:bg-muted"
                >
                  <svg
                    className="h-20 w-full"
                    viewBox="0 0 40 80"
                    preserveAspectRatio="none"
                    aria-hidden
                  >
                    <rect
                      x="5"
                      width="30"
                      y={40 - (Math.max(0, net) / scale) * 38}
                      height={(Math.abs(net) / scale) * 38}
                      rx="3"
                      className={net < 0 ? "fill-negative" : "fill-positive"}
                    />
                    <path d="M0 40H40" className="stroke-border" />
                  </svg>
                  <span className="sm:hidden">{formatMonthKey(m.key)[0]}</span>
                  <span className="hidden sm:inline">
                    {formatMonthKey(m.key).slice(0, 3)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-3">
            {largest && (
              <ReportMetric
                label="Top category"
                value={largest.name}
                note={money(largest.amount)}
              />
            )}
            {peak.spent > 0 && (
              <ReportMetric
                label="Peak spending"
                value={formatFullMonthKey(peak.key).split(" ")[0]}
                note={money(peak.spent)}
              />
            )}
            {best.received > best.spent + best.transferred && (
              <ReportMetric
                label="Largest surplus"
                value={formatFullMonthKey(best.key).split(" ")[0]}
                note={money(best.received - best.spent - best.transferred)}
              />
            )}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
function Purchases({
  data,
  money,
  overrides,
  toggle,
}: {
  data: ReturnType<typeof prepareYear>;
  money: (n: number) => string;
  overrides: Set<number>;

  toggle: (id: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const rows = useMemo(
    () =>
      query
        ? data.purchases.filter(({ tx, name }) =>
            [tx.payee, name, tx.date]
              .join(" ")
              .toLowerCase()
              .includes(query.toLowerCase())
          )
        : data.purchases,
    [data, query]
  );
  return (
    <div className="px-6 pb-6">
      <p className="my-2 text-xs text-muted-foreground">
        Tagged one-offs are selected. Edits last until you leave this year.
      </p>
      <input
        className="mb-2 w-full rounded-md border px-3 py-2"
        type="search"
        aria-label="Find purchases"
        placeholder="Search payee, category or date"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setPage(0);
        }}
      />
      {rows
        .slice(page * 10, page * 10 + 10)
        .map(({ tx, name, special, amount }) => (
          <label
            key={tx.id}
            className="flex cursor-pointer items-center gap-3 border-t py-2"
          >
            <input
              type="checkbox"
              checked={special !== overrides.has(tx.id)}
              onChange={() => toggle(tx.id)}
            />
            <span className="min-w-0 flex-1 truncate">
              {tx.payee || name}
              <span className="block text-xs text-muted-foreground">
                {formatShortDate(tx.date)} · {name}
              </span>
            </span>
            {money(amount)}
          </label>
        ))}
      {!rows.length
        ? "No matching transactions"
        : rows.length > 10 && (
            <div className="flex items-center justify-between">
              <Button
                size="sm"
                variant="outline"
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              {page + 1} / {Math.ceil(rows.length / 10)}
              <Button
                size="sm"
                variant="outline"
                disabled={(page + 1) * 10 >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
    </div>
  );
}
