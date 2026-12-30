import { DepositSummary, MonthlySpending } from "./monthly-spending";
import { SearchField } from "@/components/ui/search-field";
import { round } from "@/lib/budget/schema";
import { SpendingReview, type ReviewData } from "./spending-review";
import { type HistoryContext, useSpendingHistory } from "./spending-history";
import { categoryForecasts } from "@/lib/budget/forecast";
import { UNCATEGORIZED_ID } from "@/lib/lunchmoney/categories";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Fragment, useId, useRef, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronDown, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  BudgetPreview,
  type BudgetEditor,
} from "@/components/budget/budget-preview";
import { RecordPaycheckSheet } from "@/components/budget/record-paycheck-sheet";
import {
  PageSidebar,
  PageSidebarHeading,
  PageSidebarLayout,
} from "@/components/ui/page-sidebar-layout";
import { SummaryAmount, SummaryCard } from "@/components/ui/summary-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  projectAnnualPayroll,
  RecordedPaycheck,
  SalaryPlan,
} from "@/lib/budget";
import {
  SectionHeading,
  SpendingCategoryRow,
  SummaryLine,
  type BudgetFlowData,
  type SpendingCategory,
} from "./flow-primitives";
import {
  PayrollBreakdownSection,
  RecordedPaychecksSection,
} from "./payroll-breakdown-section";

const spendingColumns = [
  { value: "remaining", label: "Remaining" },
  { value: "forecast", label: "Forecast" },
];

type Flow = BudgetFlowData;
type BudgetSheet =
  | { mode: "edit"; category: SpendingCategory }
  | { mode: "add" };
const pageSize = 12;
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
});

type PayrollBudget = {
  category: string;
  amount: number;
  previousAmount: number | null;
  sync: () => Promise<void>;
};

function PayrollBudgetSync({
  budget,
  currency,
  onRefresh,
}: {
  budget: PayrollBudget;
  currency: string;
  onRefresh: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const savingRef = useRef(false);
  const money = (amount: number) => formatCurrency(amount, currency, true);

  async function sync() {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      await budget.sync();
      onRefresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Couldn’t sync the income budget."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-(--card-spacing) py-panel-row">
      <div className="min-w-0 space-y-0.5 text-xs">
        <p className="font-medium">Income budget for {budget.category}</p>
        <p className="text-muted-foreground">
          {budget.previousAmount === null
            ? `Set the monthly income budget to ${money(budget.amount)}.`
            : `Update the monthly income budget from ${money(budget.previousAmount)} to ${money(budget.amount)}.`}
        </p>
        {error && (
          <p role="alert" className="text-negative">
            {error}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={saving}
        onClick={() => void sync()}
      >
        {saving ? "Syncing…" : "Sync income budget"}
      </Button>
    </div>
  );
}

export function BudgetFlow({
  categoryFilter,
  onCategoryFilterChange,
  flow,
  currency,
  cashSavingsTarget,
  rentSelected,
  paycheckCategorySelected,
  editPayroll,
  savePaycheck,
  plan,
  referenceDate,
  monthKey,
  year,
  annual,
  automaticTax,
  budgetLoading,
  budgetError,
  budgetAligned,
  retryBudget,
  isCurrentMonth,
  payrollBudgetSync,
  recurringSync,
  history: historyContext,
  review,
  budgetEditor,
}: {
  categoryFilter: string | null;
  onCategoryFilterChange: (value: string) => void;
  flow: Flow;
  currency: string;
  cashSavingsTarget: number;
  rentSelected: boolean;
  paycheckCategorySelected: boolean;
  editPayroll: () => void;
  savePaycheck: (check: RecordedPaycheck) => Promise<void>;
  plan: SalaryPlan;
  referenceDate: string;
  monthKey: string;
  year: number;
  annual: ReturnType<typeof projectAnnualPayroll>;
  automaticTax: boolean;
  budgetLoading: boolean;
  budgetError: boolean;
  budgetAligned?: boolean;
  retryBudget: () => void;
  isCurrentMonth: boolean;
  payrollBudgetSync?: PayrollBudget;
  recurringSync?: {
    count: number;
    total: number;
    sync: () => Promise<void>;
  };
  history?: HistoryContext;
  review?: ReviewData;
  budgetEditor?: BudgetEditor;
}) {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const summaryDetailsId = useId();
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [budgetSheet, setBudgetSheet] = useState<BudgetSheet>();
  const budgetTrigger = useRef<HTMLButtonElement>(null);
  const paycheckTrigger = useRef<HTMLButtonElement>(null);
  const [recordingPaycheck, setRecordingPaycheck] = useState(false);
  const [paycheckSaved, setPaycheckSaved] = useState(false);
  const [syncingRecurring, setSyncingRecurring] = useState(false);
  const [syncError, setSyncError] = useState<string>();
  const syncingRef = useRef(false);
  const categoryControl = useRef<HTMLButtonElement>(null);
  const [reviewCategory, setReviewCategory] = useState<SpendingCategory>();
  const [forecast, setForecast] = useState(false);
  const history = useSpendingHistory(
    monthKey,
    forecast ? historyContext : undefined,
    3
  );
  const estimates =
    forecast && history
      ? categoryForecasts(
          flow.spendingCategories,
          history,
          Number(referenceDate.slice(8)) ===
            new Date(Date.UTC(year, Number(monthKey.slice(5)), 0)).getUTCDate()
        )
      : undefined;
  function rowProps(category: SpendingCategory) {
    return {
      openPosted:
        review &&
        (category.amount !== 0 || category.upcoming > 0 || category.pending)
          ? () => setReviewCategory(category)
          : undefined,
      forecast: forecast ? (estimates?.get(category.id) ?? null) : undefined,
    };
  }
  const configured = plan.annualSalary > 0;
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const postedById = new Map<number, number>();
  const plannedById = new Map<number, number | null>();
  const overPlan: SpendingCategory[] = [];
  const unplanned: SpendingCategory[] = [];
  const all: SpendingCategory[] = [];
  let pending = 0;
  let uncategorized: SpendingCategory | undefined;
  function indexCategory(category: SpendingCategory) {
    postedById.set(category.id, category.amount);
    plannedById.set(category.id, category.planned);
    if (flow.unplannedIds.has(category.id) && !category.children?.length)
      unplanned.push(category);
    if (
      category.planned !== null &&
      round(category.amount + (category.pending ?? 0) - category.planned) > 0
    )
      overPlan.push(category);
  }
  for (const category of flow.spendingCategories) {
    pending += category.pending ?? 0;
    if (category.id === UNCATEGORIZED_ID) {
      if (category.label.toLowerCase().includes(term)) uncategorized = category;
      continue;
    }
    indexCategory(category);
    category.children?.forEach(indexCategory);
    all.push(category);
  }
  const searchable = postedById.size > 8 || !!query;
  const ready = !budgetLoading && !budgetError && budgetAligned !== false;
  const filter =
    ready && categoryFilter === "over" && overPlan.length
      ? "over"
      : ready && categoryFilter === "unplanned" && unplanned.length
        ? "unplanned"
        : "all";
  const rows =
    filter === "over" ? overPlan : filter === "unplanned" ? unplanned : all;
  const displayed: SpendingCategory[] = term
    ? rows.flatMap((row) => {
        if (row.label.toLowerCase().includes(term)) return [row];
        return filter === "all"
          ? (row.children?.filter((child) =>
              child.label.toLowerCase().includes(term)
            ) ?? [])
          : [];
      })
    : rows;
  if (filter !== "all") uncategorized = undefined;
  const categoryCount = displayed.length;
  const hasMoreCategories = visibleCount < categoryCount;
  const money = (value: number | null) =>
    value === null ? "—" : formatCurrency(value, currency, true);
  const ratio = (value: number | null) =>
    value === null ? "—" : percent.format(value);
  const grossBreakdown = [
    {
      id: "pay",
      label: "Take-home pay",
      amount: flow.takeHome,
      color: "var(--positive)",
    },
    {
      id: "tax",
      label: "Tax withholding",
      amount: flow.taxes,
      color: "var(--cat-2)",
    },
    {
      id: "benefits",
      label: "Benefits and other costs",
      amount: flow.benefits,
      color: "var(--cat-5)",
    },
    {
      id: "investment",
      label: "Payroll investments",
      amount: flow.invested,
      color: "var(--cat-6)",
    },
  ]
    .filter(
      (item): item is typeof item & { amount: number } =>
        item.amount !== null && item.amount > 0
    )
    .map((item) => ({
      ...item,
      percent: flow.gross > 0 ? (item.amount / flow.gross) * 100 : 0,
    }));
  const targetCash = isCurrentMonth
    ? (flow.projectedCash ?? flow.plannedCash)
    : flow.postedCash;
  const available =
    flow.projectedCash === null
      ? null
      : Math.round((flow.projectedCash - cashSavingsTarget) * 100) / 100;
  const hasSummaryDetails =
    rentSelected ||
    flow.employerMatch > 0 ||
    cashSavingsTarget > 0 ||
    (flow.cashAfterBills !== null && flow.recurringRemaining > 0) ||
    flow.projectedCash !== null;
  const savingsRows = [
    { label: "Take-home pay", plan: flow.takeHome, posted: flow.recordedPay },
    { label: "Spending", plan: flow.plannedSpending, posted: flow.spending },
    { label: "Cash left", plan: flow.plannedCash, posted: flow.postedCash },
    {
      label: flow.usesPaycheckRecords
        ? "Payroll investments"
        : "Estimated payroll investments",
      plan: flow.invested,
      posted: flow.recordedPay === null ? null : flow.recordedInvestment,
    },
    {
      label: "Total savings",
      plan: flow.plannedSavings,
      posted: flow.actualSavings,
    },
  ];
  const hasRecurringSync =
    !budgetError &&
    !budgetLoading &&
    !!recurringSync &&
    recurringSync.count > 0;
  const hasAddableCategories =
    !budgetError &&
    !budgetLoading &&
    !!budgetEditor &&
    budgetEditor.categories.some(
      ({ id }) => budgetEditor.amounts.get(id) === null
    );
  function openBudget(
    category: SpendingCategory,
    event: React.MouseEvent<HTMLButtonElement>
  ) {
    budgetTrigger.current = event.currentTarget;
    setBudgetSheet({ mode: "edit", category });
  }

  function openAddCategory(event: React.MouseEvent<HTMLButtonElement>) {
    budgetTrigger.current = event.currentTarget;
    setBudgetSheet({ mode: "add" });
  }

  function closeBudget() {
    setBudgetSheet(undefined);
  }

  function budgetAction(category: SpendingCategory) {
    return budgetEditor?.amounts.has(category.id)
      ? (event: React.MouseEvent<HTMLButtonElement>) =>
          openBudget(category, event)
      : undefined;
  }

  async function handleSyncRecurring() {
    if (!recurringSync || syncingRef.current) return;
    syncingRef.current = true;
    setSyncingRecurring(true);
    setSyncError(undefined);
    try {
      await recurringSync.sync();
      retryBudget();
    } catch (cause) {
      retryBudget();
      setSyncError(
        cause instanceof Error
          ? cause.message
          : "Couldn’t sync recurring budgets."
      );
    } finally {
      syncingRef.current = false;
      setSyncingRecurring(false);
    }
  }

  return (
    <PageSidebarLayout>
      <PageSidebar
        aria-labelledby="salary-month-summary"
        className="contents @page-sidebar/main:block @page-sidebar/main:space-y-page-gap"
      >
        <section className="order-first min-w-0">
          <div className="mb-panel-row flex items-center @page-sidebar/main:min-h-8">
            <PageSidebarHeading id="salary-month-summary" className="mb-0">
              Month summary
            </PageSidebarHeading>
            {configured && (
              <Button
                className="ml-auto"
                size="sm"
                variant="ghost"
                onClick={editPayroll}
              >
                Edit payroll
              </Button>
            )}
          </div>
          {!configured ? (
            <DepositSummary
              flow={flow}
              currency={currency}
              onSetup={editPayroll}
            />
          ) : (
            <SummaryCard>
              {available !== null ? (
                <>
                  <SummaryAmount
                    label={
                      available < 0
                        ? cashSavingsTarget > 0
                          ? "Estimated shortfall after savings"
                          : "Estimated month-end shortfall"
                        : cashSavingsTarget > 0
                          ? "Estimated after savings target"
                          : "Estimated month-end cash"
                    }
                    amount={available}
                    primaryCurrency={currency}
                    emphasizePositive={available >= 0}
                  />
                  {flow.remainingTakeHome !== null &&
                    flow.remainingTakeHome > 0 && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Includes {money(flow.remainingTakeHome)} in expected
                        pay.
                      </p>
                    )}
                  <details className="group mt-2">
                    <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                      How it’s calculated{" "}
                      <ChevronDown
                        aria-hidden="true"
                        className="size-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                      />
                    </summary>
                    <dl className="space-y-2 pb-2">
                      <SummaryLine
                        label="Cash left from posted pay"
                        value={money(flow.postedCash ?? -flow.spending)}
                      />
                      <SummaryLine
                        label="Expected remaining take-home"
                        value={money(flow.remainingTakeHome)}
                      />
                      <SummaryLine
                        label="Bills and planned spending left"
                        value={money(0 - flow.remainingSpending)}
                      />
                      <SummaryLine
                        label="Cash savings target"
                        value={money(0 - cashSavingsTarget)}
                      />
                    </dl>
                    <p className="pb-2 text-xs text-muted-foreground">
                      Pending purchases and new spending outside your plan can
                      reduce this estimate.
                    </p>
                  </details>
                </>
              ) : flow.postedCash === null ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    {paycheckCategorySelected
                      ? "No paycheck deposits posted this month."
                      : "Link a paycheck category to calculate savings from posted deposits."}
                  </p>
                  {!paycheckCategorySelected && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={editPayroll}
                    >
                      Link paycheck category
                    </Button>
                  )}
                </div>
              ) : (
                <SummaryAmount
                  label="Cash left from posted pay"
                  amount={flow.postedCash}
                  primaryCurrency={currency}
                  emphasizePositive
                />
              )}
              <button
                type="button"
                aria-expanded={summaryExpanded}
                aria-controls={summaryDetailsId}
                onClick={() => setSummaryExpanded((expanded) => !expanded)}
                className="group flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border-t border-border text-left text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none @page-sidebar/main:hidden"
              >
                Planned and posted cash flow
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 transition-transform duration-150 group-aria-expanded:rotate-180 motion-reduce:transition-none"
                />
              </button>
              <div
                id={summaryDetailsId}
                className={cn(
                  !summaryExpanded && "hidden @page-sidebar/main:block"
                )}
              >
                <Table
                  aria-label="Planned and posted cash flow"
                  className="mt-panel"
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col" className="h-9 pl-0">
                        <span className="sr-only">Measure</span>
                      </TableHead>
                      <TableHead scope="col" className="h-9 px-1.5 text-right">
                        Plan
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="h-9 pr-0 pl-1.5 text-right"
                      >
                        Posted
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {savingsRows.map(({ label, plan, posted }) => (
                      <TableRow key={label}>
                        <TableHead
                          scope="row"
                          className="h-auto py-2 pr-1.5 pl-0 text-xs whitespace-normal"
                        >
                          {label}
                        </TableHead>
                        <TableCell className="px-1.5 py-2 text-right text-xs tabular-nums">
                          {money(plan)}
                        </TableCell>
                        <TableCell className="py-2 pr-0 pl-1.5 text-right text-xs tabular-nums">
                          {money(posted)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableHead
                        scope="row"
                        className="h-auto py-2 pr-1.5 pl-0 text-xs whitespace-normal"
                      >
                        Savings rate of gross
                      </TableHead>
                      <TableCell className="px-1.5 py-2 text-right text-xs font-semibold tabular-nums">
                        {ratio(flow.plannedSavingsRate)}
                      </TableCell>
                      <TableCell className="py-2 pr-0 pl-1.5 text-right text-xs font-semibold tabular-nums">
                        {ratio(flow.actualSavingsRate)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                {flow.recordedPay !== null && (
                  <p className="mt-3 text-xs text-pretty text-muted-foreground">
                    {flow.usesPaycheckRecords
                      ? "Gross pay and payroll investments come from your saved paychecks."
                      : "Gross pay and payroll investments are estimated from the days with a posted paycheck."}
                  </p>
                )}
                {hasSummaryDetails && (
                  <dl className="mt-panel space-y-2 border-t border-border pt-panel">
                    {flow.cashAfterBills !== null &&
                      flow.recurringRemaining > 0 && (
                        <SummaryLine
                          label="Posted cash after remaining bills"
                          value={money(flow.cashAfterBills)}
                        />
                      )}
                    {flow.projectedCash !== null && (
                      <SummaryLine
                        label="Estimated cash at month end"
                        value={money(flow.projectedCash)}
                      />
                    )}
                    {rentSelected && (
                      <>
                        <SummaryLine
                          label={
                            flow.isFutureMonth ? "Planned rent" : "Rent paid"
                          }
                          value={money(flow.rent)}
                        />
                        <SummaryLine
                          label="Rent share of monthly take-home"
                          value={ratio(flow.rentToTakeHome)}
                        />
                      </>
                    )}
                    {flow.employerMatch > 0 && (
                      <SummaryLine
                        label="Planned employer match (separate)"
                        value={money(flow.employerMatch)}
                      />
                    )}
                    {cashSavingsTarget > 0 && (
                      <SummaryLine
                        label="Monthly cash savings target"
                        value={money(cashSavingsTarget)}
                      />
                    )}
                    {available === null &&
                      cashSavingsTarget > 0 &&
                      targetCash !== null && (
                        <SummaryLine
                          label={
                            isCurrentMonth
                              ? flow.projectedCash !== null
                                ? "Estimated difference from target"
                                : "Planned difference from target"
                              : "Posted difference from target"
                          }
                          value={money(targetCash - cashSavingsTarget)}
                        />
                      )}
                  </dl>
                )}
              </div>
            </SummaryCard>
          )}
        </section>
        {configured && (
          <section className="order-2 min-w-0">
            <PageSidebarHeading>{year} payroll projection</PageSidebarHeading>
            <SummaryCard>
              <dl className="space-y-2">
                <SummaryLine
                  label="Scheduled paychecks"
                  value={String(annual.checks)}
                />
                <SummaryLine
                  label="Take-home pay"
                  value={money(annual.takeHome)}
                />
                <SummaryLine
                  label="Total tax withholding"
                  value={money(annual.taxes)}
                />
                {(
                  [
                    ["Federal income tax", annual.taxBreakdown.federal],
                    ["State and local tax", annual.taxBreakdown.stateAndLocal],
                    ["Social Security and Medicare", annual.taxBreakdown.fica],
                    ["Uncategorized tax", annual.taxBreakdown.unspecified],
                  ] as const
                )
                  .filter(([, amount]) => amount > 0)
                  .map(([label, amount]) => (
                    <SummaryLine
                      key={label}
                      label={label}
                      value={money(amount)}
                    />
                  ))}
                <SummaryLine
                  label="Investments with employer match"
                  value={money(annual.invested)}
                />
              </dl>
            </SummaryCard>
          </section>
        )}
      </PageSidebar>
      <div className="contents min-w-0 @page-sidebar/main:col-start-1 @page-sidebar/main:row-start-1 @page-sidebar/main:block @page-sidebar/main:space-y-page-gap">
        <section aria-label="Budget and spending" className="min-w-0">
          <SectionHeading
            title="Monthly spending"
            action={
              hasAddableCategories ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openAddCategory}
                >
                  <Plus aria-hidden strokeWidth={1.5} /> Add category
                </Button>
              ) : undefined
            }
          />
          <Card aria-busy={budgetLoading} className="gap-0 py-0">
            {(budgetLoading ||
              budgetError ||
              budgetAligned === false ||
              (flow.plannedSpending === null && !hasRecurringSync)) && (
              <p
                className="border-b border-border px-(--card-spacing) py-panel-row text-xs text-muted-foreground"
                role="status"
              >
                {budgetLoading
                  ? "Loading Lunch Money budget…"
                  : budgetError
                    ? "Couldn’t load the Lunch Money budget."
                    : budgetAligned === false
                      ? "The Lunch Money budget period differs from this calendar month."
                      : "No category budgets yet."}
                {ready &&
                  hasAddableCategories &&
                  " Choose Add category to set your first monthly limit."}
              </p>
            )}
            {budgetError && (
              <Button
                variant="secondary"
                size="sm"
                onClick={retryBudget}
                className="mx-(--card-spacing) my-panel-row"
              >
                Retry budget
              </Button>
            )}
            {ready && flow.spendingCategories.length > 0 && (
              <MonthlySpending
                flow={flow}
                currency={currency}
                pending={round(pending)}
              />
            )}
            {((ready && (overPlan.length > 0 || unplanned.length > 0)) ||
              searchable) && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-(--card-spacing) py-panel-row">
                {ready && (overPlan.length > 0 || unplanned.length > 0) && (
                  <SegmentedControl
                    label="Filter spending categories"
                    options={[
                      { value: "all", label: "All" },
                      ...(overPlan.length
                        ? [
                            {
                              value: "over",
                              label: `Over plan (${overPlan.length})`,
                            },
                          ]
                        : []),
                      ...(unplanned.length
                        ? [
                            {
                              value: "unplanned",
                              label: `Unplanned (${unplanned.length})`,
                            },
                          ]
                        : []),
                    ]}
                    value={filter}
                    onChange={(value) => {
                      onCategoryFilterChange(value);
                      setVisibleCount(pageSize);
                    }}
                    className="flex-wrap"
                  />
                )}
                {searchable && (
                  <SearchField
                    className="min-w-32 flex-1 @3xl/main:max-w-44"
                    label="Search categories"
                    value={query}
                    onChange={(value) => {
                      setQuery(value);
                      setVisibleCount(pageSize);
                    }}
                  />
                )}
              </div>
            )}
            {forecast && !history && (
              <p
                role="status"
                className="px-(--card-spacing) py-2 text-xs text-muted-foreground"
              >
                {history === null
                  ? "Forecast unavailable."
                  : "Loading forecast…"}
              </p>
            )}
            {term && !uncategorized && !displayed.length ? (
              <p
                role="status"
                className="px-(--card-spacing) py-panel text-sm text-muted-foreground"
              >
                No matching categories.{" "}
                <Button size="sm" variant="link" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              </p>
            ) : flow.spendingCategories.length > 0 ? (
              <Table
                aria-label="Spending by category"
                className="border-separate border-spacing-0 @max-lg/main:block @max-lg/main:[&_tbody]:block @max-lg/main:[&_td:first-child]:col-span-3 @max-lg/main:[&_td:not(:first-child)]:pb-2 @max-lg/main:[&_th]:h-auto @max-lg/main:[&_th]:py-2 @max-lg/main:[&_th:first-child]:sr-only @max-lg/main:[&_thead]:block @max-lg/main:[&_tr]:grid @max-lg/main:[&_tr]:grid-cols-3 @max-lg/main:[&_tr]:items-center @max-lg/main:[&_tr]:border-b"
              >
                <TableHeader>
                  <TableRow className="hover:bg-transparent [&>th]:border-b [&>th]:border-border [&>th]:text-xs [&>th]:text-muted-foreground">
                    <TableHead scope="col" className="h-9 pl-(--card-spacing)">
                      Category
                    </TableHead>
                    <TableHead
                      scope="col"
                      className="h-9 pr-2 pl-1.5 text-right"
                    >
                      Plan
                    </TableHead>
                    <TableHead
                      scope="col"
                      className="h-9 pr-2 pl-1.5 text-right"
                    >
                      Posted
                    </TableHead>
                    <TableHead
                      scope="col"
                      className="h-9 pr-(--card-spacing) text-right"
                    >
                      {isCurrentMonth && historyContext ? (
                        <div className="-mr-1 flex items-center justify-end">
                          <Select
                            items={spendingColumns}
                            value={forecast ? "forecast" : "remaining"}
                            onValueChange={(value) => {
                              if (value) setForecast(value === "forecast");
                            }}
                          >
                            <SelectTrigger
                              size="sm"
                              aria-label="Spending column"
                              className="gap-0.5 rounded-lg bg-transparent px-1 text-xs font-medium text-foreground hover:bg-muted md:text-xs"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent
                              align="end"
                              alignItemWithTrigger={false}
                              className="min-w-36 rounded-xl p-1"
                            >
                              {spendingColumns.map(({ label, value }) => (
                                <SelectItem key={value} value={value}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : (
                        "Remaining"
                      )}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {uncategorized && (
                    <SpendingCategoryRow
                      category={uncategorized}
                      {...rowProps(uncategorized)}
                      money={money}
                      review={
                        review
                          ? {
                              count: flow.uncategorized.length,
                              open: () => setReviewCategory(uncategorized),
                            }
                          : undefined
                      }
                    />
                  )}
                  {displayed.slice(0, visibleCount).map((category) => (
                    <Fragment key={category.id}>
                      <SpendingCategoryRow
                        category={category}
                        {...rowProps(category)}
                        money={money}
                        editBudget={budgetAction(category)}
                      />
                      {filter === "all" &&
                        category.children?.map((child) => (
                          <SpendingCategoryRow
                            key={child.id}
                            category={child}
                            {...rowProps(child)}
                            money={money}
                            editBudget={budgetAction(child)}
                            isChild
                          />
                        ))}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="px-(--card-spacing) py-panel text-sm text-muted-foreground">
                No spending posted this month.
              </p>
            )}
            {categoryCount > pageSize && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-(--card-spacing) py-1.5">
                <div className="ml-auto flex flex-wrap gap-2">
                  <Button
                    ref={categoryControl}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="rounded-lg"
                    onClick={() =>
                      setVisibleCount((count) =>
                        hasMoreCategories ? count + pageSize : pageSize
                      )
                    }
                  >
                    {hasMoreCategories
                      ? "Show more categories"
                      : "Show fewer categories"}
                  </Button>
                  {visibleCount > pageSize && hasMoreCategories && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="rounded-lg"
                      onClick={() => {
                        setVisibleCount(pageSize);
                        categoryControl.current?.focus();
                      }}
                    >
                      Show fewer categories
                    </Button>
                  )}
                </div>
              </div>
            )}
            {payrollBudgetSync && (
              <PayrollBudgetSync
                key={monthKey}
                budget={payrollBudgetSync}
                currency={currency}
                onRefresh={retryBudget}
              />
            )}
            {hasRecurringSync && recurringSync && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 px-(--card-spacing) py-panel-row">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-medium text-foreground">
                    {recurringSync.count === 1
                      ? `1 category has recurring bills (${money(recurringSync.total)}) without a Lunch Money budget.`
                      : `${recurringSync.count} categories have recurring bills (${money(recurringSync.total)}) without a Lunch Money budget.`}
                  </p>
                  {syncError && (
                    <p role="alert" className="text-xs text-negative">
                      {syncError}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={syncingRecurring}
                  onClick={() => void handleSyncRecurring()}
                >
                  {syncingRecurring
                    ? "Syncing…"
                    : budgetEditor?.isDemo
                      ? "Sync demo budgets"
                      : "Sync to Lunch Money"}
                </Button>
              </div>
            )}
          </Card>
        </section>

        {configured && (
          <>
            <RecordedPaychecksSection
              flow={flow}
              currency={currency}
              paycheckSaved={paycheckSaved}
              paycheckTriggerRef={paycheckTrigger}
              onRecordPaycheck={() => {
                setPaycheckSaved(false);
                setRecordingPaycheck(true);
              }}
            />
            <PayrollBreakdownSection
              flow={flow}
              year={year}
              currency={currency}
              automaticTax={automaticTax}
              grossBreakdown={grossBreakdown}
              money={money}
              onEditPayroll={editPayroll}
            />
          </>
        )}
      </div>
      {review && reviewCategory && (
        <SpendingReview
          monthKey={monthKey}
          review={review}
          category={reviewCategory}
          money={money}
          paycheck={plan.paycheckCategoryId}
          through={isCurrentMonth ? referenceDate : undefined}
          refreshBudget={retryBudget}
          close={() => setReviewCategory(undefined)}
        />
      )}
      {budgetEditor && budgetSheet !== undefined && (
        <BudgetPreview
          key={
            budgetSheet.mode === "edit"
              ? `edit:${budgetSheet.category.id}`
              : "add"
          }
          history={historyContext}
          postedById={postedById}
          editor={budgetEditor}
          category={
            budgetSheet.mode === "edit" ? budgetSheet.category : undefined
          }
          plannedById={budgetSheet.mode === "add" ? plannedById : undefined}
          monthKey={monthKey}
          currency={currency}
          currentCash={
            configured ? (flow.projectedCash ?? flow.plannedCash) : null
          }
          gross={flow.gross}
          finalFocus={() =>
            budgetTrigger.current?.isConnected ? budgetTrigger.current : null
          }
          onClose={closeBudget}
          onSaved={() => {
            closeBudget();
            retryBudget();
          }}
        />
      )}
      {recordingPaycheck && (
        <RecordPaycheckSheet
          currency={currency}
          plan={plan}
          referenceDate={referenceDate}
          onSave={async (check) => {
            await savePaycheck(check);
            setPaycheckSaved(true);
          }}
          onClose={() => setRecordingPaycheck(false)}
          finalFocus={() => paycheckTrigger.current}
        />
      )}
    </PageSidebarLayout>
  );
}
