import { InfoTooltip } from "@/components/ui/info-tooltip";
import { useConnectionSetting } from "@/hooks/use-connection-setting";
import { readReviewSettings, defaults } from "@/lib/lunchmoney/review-settings";
import { CustomizeReview } from "./review-settings";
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
  additionalPayroll,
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
import { buildBranches, sum } from "./flow-layout";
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
  const setting = useConnectionSetting(
    "year_review_" + year,
    JSON.stringify(defaults)
  );
  const data = useMemo(
    () =>
      (setting.ready || setting.loadFailed) &&
      months &&
      plan &&
      prepareYear(
        months,
        through,
        categoryMap,
        plan,
        tags,
        new Set(accounts.filter((a) => a.type === "cash").map((a) => a.id)),
        primaryCurrency,
        readReviewSettings(setting.value) ?? defaults,
        new Set(
          accounts.filter((a) => a.type === "investment").map((a) => a.id)
        )
      ),
    [
      months,
      through,
      categoryMap,
      plan,
      tags,
      accounts,
      primaryCurrency,
      setting.value,
      setting.ready,
      setting.loadFailed,
    ]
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
      <div className="flex flex-wrap items-center justify-between gap-2">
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
          {year !== current && (
            <Button variant="ghost" size="sm" onClick={() => setYear(current)}>
              This year
            </Button>
          )}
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
      {setting.loadFailed && (
        <p role="alert">
          Couldn’t load customizations. Showing the default review.
        </p>
      )}
      {setting.saveFailed && (
        <p role="alert">
          Couldn’t save customizations. Your previous settings are still in use.
        </p>
      )}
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
          key={JSON.stringify([scope, year])}
          customize={
            <CustomizeReview
              year={String(year)}
              settings={data.settings}
              ready={setting.ready && !setting.saving}
              save={setting.setValue}
              automatic={data.automatic}
              currency={primaryCurrency}
              hasPlan={!!(plan?.annualSalary || plan?.paychecks?.length)}
            />
          }
          data={data}
          groups={groups}
          currency={primaryCurrency}
        />
      )}
    </>
  );
}

function Review({
  customize,
  through,
  data,
  groups,
  currency,
}: {
  customize: React.ReactNode;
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
  const {
    left,
    right,
    spent: cashOut,
    paidTax,
    savedTransfers,
    count,
    oneOff,
    monthly,
  } = useMemo(
    () => summarizeYear(data, mode, overrides, groups),
    [data, mode, overrides, groups]
  );
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const { amount, missing, perCheck, samples } = data.estimate;
  const extra = additionalPayroll(left);
  const hasGross =
    extra.added > 0 ||
    data.invested + amount > 0 ||
    data.gross.taxes.length > 0 ||
    data.gross.benefits.length > 0 ||
    data.gross.employerMatch.amount > 0;
  const showGross = hasGross && params.get("basis") !== "net";
  const estimated = showGross && estimate && amount > 0;
  const sheetInvested = data.invested + (estimate ? amount : 0);
  const invested = showGross ? sheetInvested : 0;
  const payroll = estimate
    ? data.payroll
    : splitPayroll(sheetInvested, new Map());
  const taxes = showGross
    ? estimate
      ? data.gross.taxes
      : data.gross.recordedTaxes
    : [];
  const benefits = showGross
    ? estimate
      ? data.gross.benefits
      : data.gross.recordedBenefits
    : [];
  const employerMatch =
    showGross && estimate ? data.gross.employerMatch.amount : 0;
  const taxTotal = taxes.reduce((n, r) => n + r.amount, 0);
  const benefitTotal = benefits.reduce((n, r) => n + r.amount, 0);
  const sheetTaxes = [
    ...(estimate ? data.gross.taxes : data.gross.recordedTaxes),
    ...extra.taxes,
  ];
  const sheetBenefits = [
    ...(estimate ? data.gross.benefits : data.gross.recordedBenefits),
    ...extra.benefits,
  ];
  const sheetTaxTotal = sheetTaxes.reduce((n, r) => n + r.amount, 0);
  const sheetBenefitTotal = sheetBenefits.reduce((n, r) => n + r.amount, 0);
  const sheetMatch = estimate ? data.gross.employerMatch.amount : 0;
  const recordedTaxTotal = data.gross.recordedTaxes.reduce(
    (n, r) => n + r.amount,
    0
  );
  const recordedBenefitTotal = data.gross.recordedBenefits.reduce(
    (n, r) => n + r.amount,
    0
  );
  const hasAnyEstimate =
    amount > 0 ||
    data.gross.estimatedTaxTotal > 0 ||
    data.gross.estimatedBenefitTotal > 0 ||
    data.gross.employerMatch.amount > 0;
  const estimatedGrossDeductions =
    (showGross
      ? data.gross.estimatedTaxTotal +
        data.gross.estimatedBenefitTotal +
        data.gross.employerMatch.amount
      : 0) + (showGross ? amount : 0);
  const hasActiveEstimate = estimate && estimatedGrossDeductions > 0;
  const model = {
    left: showGross ? extra.sources : left,
    right,
    invested,
    payroll: showGross ? [...payroll, ...extra.investments] : [],
    extraTaxes: showGross ? extra.taxes : [],
    extraBenefits: showGross ? extra.benefits : [],
    taxes,
    benefits,
    employerMatch,
    grouped: grouped && groups.size > 0,
  };
  const [blocked, setBlocked] = useState(false);
  const income =
    data.income +
    invested +
    taxTotal +
    benefitTotal +
    employerMatch +
    (showGross ? extra.added : 0);
  const spent =
    cashOut -
    paidTax -
    savedTransfers +
    benefitTotal +
    (showGross ? sum(extra.benefits) : 0);
  const totalTaxes = paidTax + taxTotal + (showGross ? sum(extra.taxes) : 0);
  const mixed =
    showGross &&
    (data.conflicts.length > 0 ||
      (!estimate && missing > 0) ||
      left.some((r) => !r.kind && !r.withheld));
  const incomeLabel = showGross
    ? mixed
      ? "Income (mixed)"
      : "Gross income"
    : "Income";
  const saved =
    data.income -
    cashOut +
    savedTransfers +
    invested +
    employerMatch +
    (showGross ? sum(extra.investments) : 0);
  const adjusted = mode === "Hide" && count > 0;
  const rate = income > 0 ? ((saved / income) * 100).toFixed(1) + "%" : null;
  const kpis = [
    {
      label: incomeLabel,
      exportLabel: mixed ? "Income" : incomeLabel,
      value: money(income),
      tone: "text-positive",
      exportTone: "var(--sidebar-primary)",
    },
    {
      label: adjusted ? "Adjusted spending" : "Spending",
      value: money(spent),
      tone: "text-series-1",
      exportTone: "var(--series-1)",
    },
    ...(totalTaxes
      ? [
          {
            label:
              income > 0
                ? `Taxes (${((totalTaxes / income) * 100).toFixed(1)}%)`
                : "Taxes",
            exportLabel: "Taxes",
            value: money(totalTaxes),
            tone: "text-muted-foreground",
            exportTone: "var(--investment-other)",
          },
        ]
      : []),
    {
      label: adjusted ? "Adjusted savings" : "Savings",
      value: money(saved),
      tone: saved < 0 ? "text-negative" : undefined,
      exportTone: saved < 0 ? "var(--negative)" : "var(--positive)",
    },
    { label: "Savings rate", value: rate ?? "—" },
  ];
  function exportChart() {
    const { sources, sections } = buildBranches(model, true);
    const basis = showGross
      ? mixed
        ? "Gross pay and other recorded income"
        : "Gross income"
      : hasGross
        ? "Take-home pay"
        : "Recorded income";
    const notes = [
      hasActiveEstimate
        ? employerMatch
          ? "Payroll deductions and employer match include estimates."
          : "Payroll deductions include estimates."
        : estimate && invested > 0 && data.weights.size > 0
          ? "Payroll contribution split is estimated."
          : null,
      adjusted && `Excludes ${money(oneOff)} in one-time expenses.`,
    ]
      .filter(Boolean)
      .join(" ");
    setBlocked(
      !openFlowExport(
        sources,
        sections,
        currency,
        through,
        basis,
        notes,
        kpis.map(({ label, value, exportTone, exportLabel }) => ({
          label: exportLabel ?? label,
          value,
          tone: exportTone,
        }))
      )
    );
  }
  const peak = monthly.reduce((a, b) => (a.spending >= b.spending ? a : b));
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

  const hasFlow =
    left.length > 0 ||
    invested > 0 ||
    taxTotal > 0 ||
    benefitTotal > 0 ||
    employerMatch > 0;
  const largest = right.find((r) => !r.kind);
  if (!income && !data.transferred && !data.purchases.length)
    return (
      <Card>
        <CardContent>No posted transactions this year.</CardContent>
      </Card>
    );
  return (
    <>
      <dl
        className={
          totalTaxes
            ? "grid grid-cols-2 gap-x-4 gap-y-3 @2xl/main:grid-cols-5"
            : "grid grid-cols-2 gap-x-4 gap-y-3 @2xl/main:grid-cols-4"
        }
      >
        {kpis.map(({ label, value, tone }) => (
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
            <div className="flex w-full items-center justify-between gap-2">
              <div className="flex items-center">
                <h3 className="font-heading text-base font-medium">
                  Cash flow
                </h3>
                {hasFlow && (
                  <InfoTooltip label="About cash flow">
                    <span className="grid gap-2">
                      {mixed && (
                        <span>
                          Gross pay includes known deductions. Other income uses
                          recorded amounts.
                        </span>
                      )}
                      <span>
                        Select a label for details. Exports include the full
                        chart.
                      </span>
                    </span>
                  </InfoTooltip>
                )}
              </div>
              {hasFlow && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Export full chart in a new tab"
                  onClick={exportChart}
                >
                  <ExternalLink aria-hidden /> Export
                </Button>
              )}
            </div>
            {hasGross && (
              <SegmentedControl
                label="Income basis"
                options={[
                  { value: "gross", label: "Gross" },
                  { value: "net", label: "Take-home" },
                ]}
                value={showGross ? "gross" : "net"}
                onChange={(v) =>
                  replace({ basis: v === "gross" ? null : "net" })
                }
              />
            )}
            {groups.size > 0 && (
              <SegmentedControl
                label="Spending by"
                options={[
                  {
                    value: "groups",
                    label: "Groups",
                  },
                  { value: "categories", label: "Categories" },
                ]}
                value={grouped ? "groups" : "categories"}
                onChange={(v) =>
                  replace({ flow: v === "groups" ? null : "categories" })
                }
              />
            )}
            <div className="flex flex-wrap items-center gap-1 @3xl/main:gap-2">
              {customize}
              <Sheet>
                <SheetTrigger render={<Button variant="outline" size="sm" />}>
                  {hasGross ? "Payroll" : "Investments"}
                  {hasActiveEstimate && (
                    <span className="hidden text-xs text-muted-foreground @3xl/main:inline">
                      Est.
                    </span>
                  )}
                </SheetTrigger>
                <SheetContent className="overflow-y-auto">
                  <SheetHeader>
                    <SheetTitle>
                      {hasGross ? "Payroll & investments" : "Investments"}{" "}
                      <span className="ml-2 tabular-nums">
                        {money(
                          sheetInvested +
                            sum(extra.investments) +
                            sheetMatch +
                            data.transferred +
                            (hasGross ? sheetTaxTotal + sheetBenefitTotal : 0)
                        )}
                      </span>
                    </SheetTitle>
                  </SheetHeader>
                  <div className="space-y-5 px-6 pb-6">
                    <div className="space-y-2">
                      <h4 className="font-semibold">
                        Investments from paychecks
                      </h4>
                      {[...payroll, ...extra.investments].map((row) => (
                        <div
                          key={row.name}
                          className="flex justify-between gap-2"
                        >
                          <span>{row.name}</span>
                          <strong>{money(row.amount)}</strong>
                        </div>
                      ))}
                      {sheetMatch > 0 && (
                        <div className="flex justify-between gap-2">
                          <span>Employer match</span>
                          <strong>{money(sheetMatch)}</strong>
                        </div>
                      )}
                      {estimate &&
                        payroll.length > 0 &&
                        data.weights.size > 0 && (
                          <p className="text-xs text-muted-foreground">
                            Estimated split by salary deduction.
                          </p>
                        )}
                    </div>
                    {hasGross && (
                      <div className="space-y-3 border-t pt-4">
                        {sheetTaxes.length > 0 && (
                          <div className="space-y-2">
                            <div className="flex justify-between gap-2">
                              <h4 className="font-semibold">Taxes</h4>
                              <strong>{money(sheetTaxTotal)}</strong>
                            </div>
                            {sheetTaxes.map((row) => (
                              <div
                                key={row.name}
                                className="flex justify-between gap-2 text-sm text-muted-foreground"
                              >
                                <span>{row.name}</span>
                                <span className="tabular-nums">
                                  {money(row.amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        {sheetBenefits.length > 0 && (
                          <div className="space-y-2">
                            <div className="flex justify-between gap-2">
                              <h4 className="font-semibold">Benefits</h4>
                              <strong>{money(sheetBenefitTotal)}</strong>
                            </div>
                            {sheetBenefits.map((row) => (
                              <div
                                key={row.name}
                                className="flex justify-between gap-2 text-sm text-muted-foreground"
                              >
                                <span>{row.name}</span>
                                <span className="tabular-nums">
                                  {money(row.amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex justify-between border-t pt-4">
                      <span>Recorded from stubs</span>
                      <strong>
                        {money(
                          data.invested +
                            (hasGross
                              ? recordedTaxTotal + recordedBenefitTotal
                              : 0)
                        )}
                      </strong>
                    </div>
                    {hasAnyEstimate || data.deferralLimit ? (
                      <>
                        <div className="flex items-center">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={estimate}
                              onChange={(e) => setEstimate(e.target.checked)}
                            />
                            Include estimates
                          </label>
                          {estimate &&
                          (data.deferralLimit ||
                            missing > 0 ||
                            data.gross.employerMatch.amount > 0) ? (
                            <InfoTooltip label="How payroll estimates work">
                              <span className="grid gap-2">
                                {estimate && data.deferralLimit ? (
                                  <span>
                                    Traditional and Roth 401(k) estimates share
                                    the {money(data.deferralLimit)} standard
                                    limit for {data.monthly[0].key.slice(0, 4)}.
                                  </span>
                                ) : (
                                  estimate &&
                                  missing > 0 && (
                                    <span>
                                      {missing}{" "}
                                      {missing === 1 ? "payday" : "paydays"}{" "}
                                      {samples === 1
                                        ? "estimated from one stub"
                                        : samples
                                          ? `estimated from the median of ${samples} stubs`
                                          : "estimated from your salary plan"}
                                      {perCheck > 0
                                        ? ` (${money(perCheck)}/payday invested)`
                                        : ""}
                                    </span>
                                  )
                                )}
                                {estimate &&
                                  data.gross.employerMatch.amount > 0 && (
                                    <span>
                                      Employer match{" "}
                                      {money(data.gross.employerMatch.perCheck)}{" "}
                                      × {data.gross.employerMatch.checks}{" "}
                                      {data.gross.employerMatch.checks === 1
                                        ? "payday"
                                        : "paydays"}
                                    </span>
                                  )}
                              </span>
                            </InfoTooltip>
                          ) : null}
                          <strong className="ml-auto">
                            {money(
                              amount +
                                (hasGross
                                  ? data.gross.estimatedTaxTotal +
                                    data.gross.estimatedBenefitTotal +
                                    data.gross.employerMatch.amount
                                  : 0)
                            )}
                          </strong>
                        </div>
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
                      <div className="flex items-center">
                        <h4 className="font-semibold">From cash accounts</h4>
                        <InfoTooltip label="How to tag investment transfers">
                          Tag outgoing transfers “Investment: Roth IRA” or
                          “Investment: Brokerage”.
                        </InfoTooltip>
                      </div>
                      {Array.from(data.transfers, ([name, n]) => (
                        <div key={name} className="flex justify-between">
                          <span>{name}</span>
                          <strong>{money(n)}</strong>
                        </div>
                      ))}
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
                    <div className="flex items-center">
                      <SheetTitle>
                        One-offs{" "}
                        <span className="ml-2 tabular-nums">
                          {money(oneOff)}
                        </span>
                      </SheetTitle>
                      <InfoTooltip label="How one-offs work">
                        <span className="grid gap-2">
                          <span>
                            Choose Separate to group purchases or Include to
                            keep their categories. Hide removes them from
                            spending and recalculates savings.
                          </span>
                          <span>
                            Selections reset when you leave this year.
                          </span>
                        </span>
                      </InfoTooltip>
                    </div>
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
          {blocked && (
            <p role="alert" className="text-sm text-negative">
              Allow pop-ups to open the full chart.
            </p>
          )}
          {hasFlow ? (
            <YearFlow
              model={model}
              estimated={estimated ? amount : 0}
              cash={{
                income: data.income,
                spent: cashOut - savedTransfers - paidTax,
                taxes: paidTax,
                transferred: data.transferred + savedTransfers,
              }}
              stubOnly={data.stubOnly}
              payroll={
                showGross
                  ? {
                      taxes: taxTotal,
                      benefits: benefitTotal,
                      matchPerCheck: data.gross.employerMatch.perCheck,
                      matchChecks: data.gross.employerMatch.checks,
                    }
                  : undefined
              }
              currency={currency}
            />
          ) : null}
          {(hasActiveEstimate ||
            adjusted ||
            (estimate && invested > 0 && data.weights.size > 0)) && (
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              {showGross && hasActiveEstimate ? (
                <span>
                  {employerMatch > 0
                    ? "Estimated deductions and employer match"
                    : "Estimated deductions"}
                </span>
              ) : estimated ? (
                <span>{money(amount)} estimated payroll contributions</span>
              ) : estimate && invested > 0 && data.weights.size > 0 ? (
                <span>Estimated payroll split</span>
              ) : null}
              {adjusted && <span>{money(oneOff)} excluded</span>}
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
              View {formatMonthKey(month.key)} transactions ↗
            </Link>
          </div>
          <div
            role="group"
            aria-label="Select a month for cash flow details"
            className="flex gap-1 sm:gap-3"
          >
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
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3 text-sm tabular-nums"
            aria-live="polite"
            aria-atomic="true"
          >
            <div>
              <p className="font-medium">{formatFullMonthKey(month.key)}</p>
              <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                <span>{money(month.received)} in</span>
                <span>{money(month.spent + month.transferred)} out</span>
              </p>
            </div>
            <div className="font-semibold">
              {money(month.received - month.spent - month.transferred)} net
            </div>
          </div>
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-3">
            {largest && (
              <ReportMetric
                label="Top category"
                value={largest.name}
                note={money(largest.amount)}
              />
            )}
            {peak.spending > 0 && (
              <ReportMetric
                label="Peak spending"
                value={formatFullMonthKey(peak.key).split(" ")[0]}
                note={money(peak.spending)}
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
      data.purchases.filter(
        ({ bucket, tx, name }) =>
          bucket === "spending" &&
          (!query ||
            [tx.payee, name, tx.date]
              .join(" ")
              .toLowerCase()
              .includes(query.toLowerCase()))
      ),
    [data, query]
  );
  return (
    <div className="px-6 pb-6">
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
