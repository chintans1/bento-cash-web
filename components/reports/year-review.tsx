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
  type Mode,
} from "@/lib/lunchmoney/year-review";
import { ReportMetric } from "./report-ui";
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
  const { categoryMap, tags, catGroups, primaryCurrency } = useAppData();
  const { plan, loadError, retry } = useBudgetPlan(
    activeConnection?.id ?? null,
    isDemo
  );
  const { months, error } = useTransactionHistory(count, scope, attempt, year);
  const data = useMemo(
    () =>
      months && plan && prepareYear(months, through, categoryMap, plan, tags),
    [months, through, categoryMap, plan, tags]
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
  const [group, setGroup] = useState<"Category" | "Group">("Group");
  const [overrides, setOverrides] = useState(new Set<number>());
  const summary = useMemo(
    () =>
      summarizeYear(
        data,
        mode,
        overrides,
        group === "Group" && groups.size ? groups : undefined
      ),
    [data, mode, overrides, group, groups]
  );
  const { spent, balance, oneOff, count, monthly, left, right } = summary;
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const adjusted = mode === "Hide" && count > 0;
  const peak = monthly.reduce((a, b) => (b.spent > a.spent ? b : a));
  const activeMonths = monthly.filter((m) => m.received || m.spent);
  const ahead = activeMonths.filter((m) => m.received > m.spent);
  const best = ahead.reduce(
    (a, b) => (b.received - b.spent > a.received - a.spent ? b : a),
    ahead[0]
  );
  const received = data.income + data.invested;
  const kept = balance + data.invested;
  const max = Math.max(
    ...monthly.flatMap((m) => [m.received, Math.abs(m.spent)]),
    1
  );
  if (!received && !data.purchases.length && !data.conflicts.length)
    return (
      <Card>
        <CardContent>No posted activity for this year.</CardContent>
      </Card>
    );
  return (
    <>
      <Card>
        <CardContent className="space-y-4">
          {received > 0 && (
            <div className="grid items-center gap-4 border-b pb-4 @2xl/main:grid-cols-2">
              <div>
                <p className="font-heading text-2xl font-semibold tabular-nums">
                  {money(Math.abs(kept))} {kept < 0 ? "shortfall" : "retained"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {adjusted ? "Excluding one-offs · " : ""}
                  {((kept / received) * 100).toFixed(1)}% of{" "}
                  {data.invested
                    ? "cash income plus payroll investments"
                    : "cash income"}
                </p>
              </div>
              {activeMonths.length > 0 && (
                <div>
                  <p className="font-medium">
                    {adjusted ? "Adjusted spending" : "Spending"} was below
                    income in {ahead.length} of {activeMonths.length} active
                    months
                  </p>
                  <div className="my-2 flex gap-1">
                    {monthly.map((m) => (
                      <Link
                        key={m.key}
                        href={`/transactions?month=${m.key}`}
                        title={
                          formatMonthKey(m.key) +
                          " · " +
                          money(m.received - m.spent)
                        }
                        aria-label={
                          formatMonthKey(m.key) +
                          " cash flow " +
                          money(m.received - m.spent)
                        }
                        className="flex-1 text-center text-xs text-muted-foreground hover:text-foreground"
                      >
                        <span
                          className={`mb-1 block h-2 rounded-xs ${m.received > m.spent ? "bg-positive" : m.received < m.spent ? "bg-negative" : "bg-muted"}`}
                        />
                        {formatMonthKey(m.key).slice(0, 1)}
                      </Link>
                    ))}
                  </div>
                  {best && (
                    <p className="text-xs text-muted-foreground">
                      Largest cash surplus · {formatFullMonthKey(best.key)} ·{" "}
                      {money(best.received - best.spent)}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-4 @2xl/main:grid-cols-4">
            <ReportMetric
              label="Cash income"
              value={money(data.income)}
              color="var(--color-cyan-600)"
            />
            <ReportMetric
              label="Payroll investments"
              value={money(data.invested)}
              color="var(--investment-deferred)"
            />
            <ReportMetric
              label={adjusted ? "Adjusted spending" : "Net spending"}
              value={money(spent)}
            />
            <ReportMetric
              label={adjusted ? "Adjusted balance" : "Net cash flow"}
              value={money(balance)}
              tone={balance < 0 ? "negative" : "positive"}
            />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-lg font-semibold">
              Where your money went
            </h3>
            {groups.size > 0 && (
              <SegmentedControl
                label="Spending by"
                options={[
                  { value: "Category", label: "Category only" },
                  { value: "Group", label: "Group + category" },
                ]}
                value={group}
                onChange={setGroup}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Purchases
              label={
                count
                  ? `One-offs · ${count} · ${money(oneOff)}`
                  : "Choose one-offs"
              }
              data={data}
              money={money}
              overrides={overrides}
              toggle={(id) => {
                const next = new Set(overrides);
                if (!next.delete(id)) next.add(id);
                setOverrides(next);
              }}
            />
            <SegmentedControl
              label="One-off spending"
              options={(["Separate", "Include", "Hide"] as const).map(
                (value) => ({ value, label: value })
              )}
              value={mode}
              onChange={setMode}
            />
          </div>
          {adjusted && (
            <p>
              Excludes {money(oneOff)}. Actual net cash flow was{" "}
              {money(balance - oneOff)}.
            </p>
          )}
          {left.length || data.invested ? (
            <YearFlow
              left={left}
              right={right}
              invested={data.invested}
              money={money}
            />
          ) : (
            <p>No net flows to display.</p>
          )}
          {data.conflicts.length > 0 && (
            <p role="status" className="text-sm">
              Pay stubs didn’t match deposits in{" "}
              {data.conflicts.map(formatMonthKey).join(", ")}. Cash income uses
              the ledger for those months. Recorded payroll investments are
              still included.
            </p>
          )}
          {data.stubOnly > 0 && (
            <p>
              Includes {money(data.stubOnly)} in net pay from stubs without
              matching payroll deposits.
            </p>
          )}
          <details className="text-muted-foreground">
            <summary className="cursor-pointer">How the totals work</summary>
            <p className="mt-2">
              Flow percentages use cash sources plus direct payroll investments,
              shortfalls and net refunds. Posted transactions use your primary
              currency and exclude categories omitted from totals. Refunds
              offset spending. A shortfall means spending exceeded cash income.
              Payroll investments come from{" "}
              <Link className="underline" href="/budget">
                recorded paychecks
              </Link>{" "}
              and bypass cash income. Salary estimates and other payroll
              deductions are excluded.
            </p>
          </details>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-3">
          <h3 className="font-heading text-lg font-semibold">
            {peak.spent > 0
              ? formatFullMonthKey(peak.key).split(" ")[0] +
                " was your biggest spending month"
              : "Month by month"}
          </h3>
          <div className="grid grid-cols-9 text-right text-xs text-muted-foreground">
            <span />
            <span className="col-span-4">Cash income</span>
            <span className="col-span-4">
              {adjusted ? "Adjusted spending" : "Net spending"}
            </span>
          </div>
          {monthly.map((m) => (
            <Link
              key={m.key}
              href={`/transactions?month=${m.key}`}
              className="grid grid-cols-9 gap-2 text-right text-xs tabular-nums hover:underline sm:text-sm"
            >
              <span className="text-left">
                {formatMonthKey(m.key).slice(0, 3)}
              </span>
              {[m.received, m.spent].map((n, i) => (
                <span key={i} className="relative col-span-4 pb-2">
                  {money(n)}
                  <span
                    className="absolute right-0 bottom-0 h-1 w-(--portion) rounded-full bg-(--bar)"
                    style={
                      {
                        "--portion": (Math.abs(n) / max) * 100 + "%",
                        "--bar": i ? "var(--chart-3)" : "var(--color-cyan-600)",
                      } as React.CSSProperties
                    }
                  />
                </span>
              ))}
            </Link>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function Purchases({
  label,
  data,
  money,
  overrides,
  toggle,
}: {
  data: ReturnType<typeof prepareYear>;
  money: (n: number) => string;
  overrides: Set<number>;
  label: string;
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
    <details className="open:w-full">
      <summary className="cursor-pointer text-sm font-medium">{label}</summary>
      <p className="my-2 text-xs text-muted-foreground">
        One-off and One-time tags are preselected. Changes apply only while
        viewing this year. Select related refunds too.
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
    </details>
  );
}
