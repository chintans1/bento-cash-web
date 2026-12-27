import { useViewParams } from "@/hooks/use-view-params";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, ChevronLeft, ChevronRight } from "lucide-react";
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
import { openFlowExport } from "./flow-export";
import { buildBranches } from "./flow-layout";
import { YearFlow } from "./year-flow";

export function YearReview({ scope }: { scope: string | null }) {
  const today = new Date();
  const current = today.getFullYear();
  const { params, replace } = useViewParams();
  const requested = Number(params.get("year"));
  const year =
    Number.isInteger(requested) && requested >= 1900 && requested <= current
      ? requested
      : current;
  function setYear(value: number) {
    replace({ year: value === current ? null : String(value) });
  }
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
        new Set(accounts.filter((a) => a.type === "cash").map((a) => a.id)),
        primaryCurrency
      ),
    [months, through, categoryMap, plan, tags, accounts, primaryCurrency]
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
            Jan 1 – {formatShortDate(through)}{" "}
            <span className="ml-2">{primaryCurrency.toUpperCase()}</span>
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
          through={through}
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
  through,
  data,
  groups,
  currency,
}: {
  through: string;
  data: ReturnType<typeof prepareYear>;
  groups: Map<number, string>;
  currency: string;
}) {
  const [mode, setMode] = useState<Mode>("Separate");
  const [overrides, setOverrides] = useState(new Set<number>());
  const [estimate, setEstimate] = useState(true);
  const { params, replace } = useViewParams();
  const grouped = params.get("flow") !== "categories";
  const { left, right, spent, count, oneOff, monthly } = useMemo(
    () => summarizeYear(data, mode, overrides, groups),
    [data, mode, overrides, groups]
  );
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const { amount, missing, perCheck, samples } = data.estimate;
  const estimated = estimate && amount > 0;
  const invested = data.invested + (estimated ? amount : 0);
  const payroll = estimate ? data.payroll : splitPayroll(invested, new Map());
  const model = {
    left,
    right,
    invested,
    payroll,
    grouped: grouped && groups.size > 0,
  };
  const [blocked, setBlocked] = useState(false);
  const income = data.income + invested;
  const saved = income - spent;
  const adjusted = mode === "Hide" && count > 0;
  const rate = income > 0 ? ((saved / income) * 100).toFixed(1) + "%" : null;
  function exportChart() {
    const { sources, sections } = buildBranches(model, true);
    const notes = [
      estimated
        ? money(amount) + " estimated payroll contributions"
        : estimate && invested > 0 && data.weights.size > 0
          ? "Estimated payroll split"
          : null,
      adjusted && money(oneOff) + " in one-offs excluded",
    ]
      .filter(Boolean)
      .join(" · ");
    setBlocked(!openFlowExport(sources, sections, currency, through, notes));
  }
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

  const largest = right.find((r) => !r.kind);
  if (!income && !data.transferred && !data.purchases.length)
    return (
      <Card>
        <CardContent>No posted transactions this year.</CardContent>
      </Card>
    );
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @2xl/main:grid-cols-4">
        {[
          { label: "Income", value: money(income), tone: "text-positive" },
          {
            label: adjusted ? "Adjusted spending" : "Spending",
            value: money(spent),
            tone: "text-series-1",
          },
          {
            label: adjusted ? "Adjusted savings" : "Savings",
            value: money(saved),
          },
          { label: "Savings rate", value: rate ?? "—" },
        ].map(({ label, value, tone }) => (
          <div key={label} className="flex min-w-0 flex-col gap-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {label}
            </dt>
            <dd
              className={`font-heading text-lg font-semibold wrap-anywhere tabular-nums @4xl/main:text-2xl ${tone ?? ""}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <Card>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-base font-medium @3xl/main:mr-auto">
              Cash flow
            </h3>

            {groups.size > 0 && (
              <SegmentedControl
                label="Spending by"
                options={[
                  {
                    value: "groups",
                    label: (
                      <>
                        Groups
                        <span className="hidden @3xl/main:inline">
                          {" "}
                          + categories
                        </span>
                      </>
                    ),
                  },
                  { value: "categories", label: "Categories" },
                ]}
                value={grouped ? "groups" : "categories"}
                onChange={(v) =>
                  replace({ flow: v === "groups" ? null : "categories" })
                }
              />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Sheet>
                <SheetTrigger render={<Button variant="outline" size="sm" />}>
                  Investments
                  {estimated && (
                    <span className="text-xs text-muted-foreground">Est.</span>
                  )}
                </SheetTrigger>
                <SheetContent className="overflow-y-auto">
                  <SheetHeader>
                    <SheetTitle>
                      Investments{" "}
                      <span className="ml-2 tabular-nums">
                        {money(invested + data.transferred)}
                      </span>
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
                            Estimated split by salary deduction.
                          </p>
                        )}
                    </div>
                    <div className="flex justify-between">
                      <span>Recorded</span>
                      <strong>{money(data.invested)}</strong>
                    </div>
                    {amount > 0 || data.deferralLimit ? (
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
                        {estimate && data.deferralLimit ? (
                          <p className="text-xs text-muted-foreground">
                            Traditional and Roth 401(k) estimates share the{" "}
                            {money(data.deferralLimit)} standard limit for{" "}
                            {data.monthly[0].key.slice(0, 4)}.
                          </p>
                        ) : (
                          estimate && (
                            <p className="text-xs text-muted-foreground">
                              {missing} {missing === 1 ? "payday" : "paydays"} ×{" "}
                              {money(perCheck)}{" "}
                              {samples === 1
                                ? "from one stub"
                                : samples
                                  ? `based on the median of ${samples} stubs`
                                  : "from your salary plan"}
                            </p>
                          )
                        )}
                      </>
                    ) : null}
                    {data.stubOnly > 0 && (
                      <p>{money(data.stubOnly)} from stubs without deposits.</p>
                    )}
                    {data.conflicts.length > 0 && (
                      <p>
                        Using deposits for{" "}
                        {data.conflicts.map(formatMonthKey).join(", ")}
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
                        Tag outgoing transfers{" "}
                        <strong>Investment: Roth IRA</strong> or{" "}
                        <strong>Investment: Brokerage</strong>.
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
                  One-offs{adjusted ? " hidden" : count ? ` (${count})` : ""}
                </SheetTrigger>
                <SheetContent className="overflow-y-auto data-[side=right]:w-full">
                  <SheetHeader>
                    <SheetTitle>
                      One-offs{" "}
                      <span className="ml-2 tabular-nums">{money(oneOff)}</span>
                    </SheetTitle>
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
              {(left.length > 0 || invested > 0) && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Open full chart in a new tab to export"
                  onClick={exportChart}
                >
                  <ExternalLink aria-hidden />
                  Export
                </Button>
              )}
            </div>
          </div>
          {blocked && (
            <p role="alert" className="text-sm text-negative">
              Allow pop-ups to open the full chart.
            </p>
          )}
          {left.length || invested ? (
            <YearFlow
              model={model}
              estimated={estimated ? amount : 0}
              cash={{
                income: data.income,
                spent,
                transferred: data.transferred,
              }}
              stubOnly={data.stubOnly}
              currency={currency}
            />
          ) : null}
          {(estimated ||
            adjusted ||
            (estimate && invested > 0 && data.weights.size > 0)) && (
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              {estimated ? (
                <span>{money(amount)} estimated payroll contributions</span>
              ) : estimate && invested > 0 && data.weights.size > 0 ? (
                <span>Estimated payroll split</span>
              ) : null}
              {adjusted && (
                <span>
                  {money(oneOff)} excluded from {money(spent + oneOff)} in
                  spending
                </span>
              )}
            </div>
          )}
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
              <span className="mr-2">{formatMonthKey(month.key)}</span>
              {money(month.received - month.spent - month.transferred)} ↗
            </Link>
          </div>
          <div className="flex gap-1 sm:gap-3">
            {monthly.map((m) => {
              const net = m.received - m.spent - m.transferred;
              return (
                <button
                  key={m.key}
                  title={formatMonthKey(m.key) + " " + money(net)}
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
        Selections reset when you leave this year.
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
                {formatShortDate(tx.date)} <span className="ml-2">{name}</span>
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
