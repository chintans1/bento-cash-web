import {
  Fragment,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ChevronDown, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  BudgetPreview,
  type BudgetEditor,
} from "@/components/salary/budget-preview";
import { PaycheckComparison } from "@/components/salary/paycheck-comparison";
import { RecordPaycheckSheet } from "@/components/salary/record-paycheck-sheet";
import { CompositionBreakdown } from "@/components/ui/composition-breakdown";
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
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import { CategoryIcon } from "@/lib/lunchmoney/category-icons";
import { cn } from "@/lib/utils";
import type {
  projectAnnualPayroll,
  RecordedPaycheck,
  SalaryPlan,
  salaryCashFlow,
} from "@/lib/salary-cash-flow";

type Flow = ReturnType<typeof salaryCashFlow>;
const pageSize = 8;
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
});

function SectionHeading({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-panel-row flex min-h-8 flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {action}
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sm text-bento-subtle">{label}</dt>
      <dd className="text-right text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

type SpendingCategory = Flow["spendingCategories"][number];

function SpendingCategoryRow({
  category,
  monthKey,
  money,
  isChild,
  editBudget,
}: {
  category: SpendingCategory;
  monthKey: string;
  money: (value: number | null) => string;
  isChild?: boolean;
  editBudget?: React.MouseEventHandler<HTMLButtonElement>;
}) {
  const isGroup = category.children !== undefined;
  return (
    <TableRow
      className={cn(
        "group/budget-row border-0 focus-within:bg-bento-raised/40 hover:bg-bento-raised/40",
        isGroup && "bg-bento-raised/50 font-semibold hover:bg-bento-raised/50"
      )}
    >
      <TableCell className="py-0 pr-1.5 pl-(--card-spacing) whitespace-normal">
        <div className={cn("flex items-center gap-2", isChild && "pl-4")}>
          <span
            aria-hidden="true"
            className="grid size-6 shrink-0 place-items-center rounded-full bg-item-tint text-(--item-color)"
            style={
              {
                "--item-color": categoryColor(category.label),
              } as CSSProperties
            }
          >
            <CategoryIcon name={category.label} className="size-3.5" />
          </span>
          {!isGroup && category.amount > 0 ? (
            <Link
              href={`/transactions?month=${monthKey}&category=${category.id}`}
              className="inline-flex min-h-10 min-w-0 items-center rounded-sm font-medium wrap-anywhere hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              {category.label}
            </Link>
          ) : (
            <span className="inline-flex min-h-10 min-w-0 items-center wrap-anywhere">
              {isGroup && <span className="sr-only">Category group: </span>}
              {category.label}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="py-0 pr-2 pl-1.5 text-right text-xs tabular-nums sm:text-sm">
        {editBudget ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-mr-1.5 gap-1.5 rounded-lg px-1.5 text-xs tabular-nums sm:text-sm"
            aria-label={`Preview ${category.label} budget, plan ${money(category.planned)}`}
            onClick={editBudget}
          >
            <Pencil
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-3 text-bento-subtle transition-opacity group-focus-within/budget-row:opacity-100 group-hover/budget-row:opacity-100 pointer-fine:opacity-0"
            />
            {money(category.planned)}
          </Button>
        ) : (
          money(category.planned)
        )}
      </TableCell>
      <TableCell className="py-0 pr-(--card-spacing) pl-1.5 text-right text-xs tabular-nums sm:text-sm">
        {money(category.amount)}
      </TableCell>
    </TableRow>
  );
}

export function SalaryFlow({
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
  budgetEditor,
}: {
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
  budgetEditor?: BudgetEditor;
}) {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const summaryDetailsId = useId();
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [budgetCategory, setBudgetCategory] = useState<number>();
  const budgetTrigger = useRef<HTMLButtonElement>(null);
  const budgetToolbar = useRef<HTMLButtonElement>(null);
  const paycheckTrigger = useRef<HTMLButtonElement>(null);
  const [recordingPaycheck, setRecordingPaycheck] = useState(false);
  const [paycheckSaved, setPaycheckSaved] = useState(false);
  const categoryControl = useRef<HTMLButtonElement>(null);
  const categoryCount = flow.spendingCategories.length;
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
      color: "var(--bento-positive)",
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

  function openBudget(
    categoryId: number,
    event: React.MouseEvent<HTMLButtonElement>
  ) {
    budgetTrigger.current = event.currentTarget;
    setBudgetCategory(categoryId);
  }

  function closeBudget() {
    setBudgetCategory(undefined);
  }

  function budgetAction(categoryId: number) {
    return budgetEditor?.amounts.has(categoryId)
      ? (event: React.MouseEvent<HTMLButtonElement>) =>
          openBudget(categoryId, event)
      : undefined;
  }

  return (
    <PageSidebarLayout>
      <PageSidebar
        aria-labelledby="salary-month-summary"
        className="contents @page-sidebar/main:sticky @page-sidebar/main:top-page-gap @page-sidebar/main:-m-1 @page-sidebar/main:block @page-sidebar/main:max-h-transaction-summary @page-sidebar/main:space-y-page-gap @page-sidebar/main:overflow-y-auto @page-sidebar/main:overscroll-contain @page-sidebar/main:p-1"
      >
        <section className="order-first min-w-0">
          <PageSidebarHeading
            id="salary-month-summary"
            className="@page-sidebar/main:min-h-8"
          >
            Month summary
          </PageSidebarHeading>
          <SummaryCard>
            {available !== null ? (
              <>
                <SummaryAmount
                  label={
                    available < 0
                      ? "Shortfall after savings target"
                      : "Left to spend this month"
                  }
                  amount={Math.abs(available)}
                  primaryCurrency={currency}
                  emphasizePositive={available >= 0}
                />
                <details className="group mt-2">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-xs font-medium text-bento-subtle hover:text-bento-default focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                    How it’s calculated{" "}
                    <ChevronDown
                      aria-hidden="true"
                      className="size-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                    />
                  </summary>
                  <dl className="space-y-2 pb-2">
                    <Line
                      label="Cash left from posted pay"
                      value={money(flow.postedCash ?? -flow.spending)}
                    />
                    <Line
                      label="Expected remaining take-home"
                      value={money(flow.remainingTakeHome)}
                    />
                    <Line
                      label="Bills and planned spending left"
                      value={money(0 - flow.remainingSpending)}
                    />
                    <Line
                      label="Cash savings target"
                      value={money(0 - cashSavingsTarget)}
                    />
                  </dl>
                  <p className="pb-2 text-xs text-bento-subtle">
                    Future spending in categories without a budget can reduce
                    this amount.
                  </p>
                </details>
              </>
            ) : flow.postedCash === null ? (
              <div className="space-y-2">
                <p className="text-sm text-bento-subtle">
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
              className="group flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border-t border-bento-hairline text-left text-xs font-medium text-bento-subtle hover:text-bento-default focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none @page-sidebar/main:hidden"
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
                <p className="mt-3 text-xs text-pretty text-bento-subtle">
                  {flow.usesPaycheckRecords
                    ? "Gross pay and payroll investments come from your saved paychecks."
                    : "Gross pay and payroll investments are estimated from the days with a posted paycheck."}
                </p>
              )}
              {hasSummaryDetails && (
                <dl className="mt-panel space-y-2 border-t border-bento-hairline pt-panel">
                  {flow.cashAfterBills !== null &&
                    flow.recurringRemaining > 0 && (
                      <Line
                        label="Posted cash after remaining bills"
                        value={money(flow.cashAfterBills)}
                      />
                    )}
                  {flow.projectedCash !== null && (
                    <Line
                      label="Estimated cash at month end"
                      value={money(flow.projectedCash)}
                    />
                  )}
                  {rentSelected && (
                    <Line label="Rent paid" value={money(flow.rent)} />
                  )}
                  {rentSelected && flow.rentToTakeHome !== null && (
                    <Line
                      label="Rent share of posted pay"
                      value={ratio(flow.rentToTakeHome)}
                    />
                  )}
                  {flow.employerMatch > 0 && (
                    <Line
                      label="Planned employer match (separate)"
                      value={money(flow.employerMatch)}
                    />
                  )}
                  {cashSavingsTarget > 0 && (
                    <Line
                      label="Monthly cash savings target"
                      value={money(cashSavingsTarget)}
                    />
                  )}
                  {available === null &&
                    cashSavingsTarget > 0 &&
                    targetCash !== null && (
                      <Line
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
        </section>
        <section className="order-2 min-w-0">
          <PageSidebarHeading>{year} payroll projection</PageSidebarHeading>
          <SummaryCard>
            <dl className="space-y-2">
              <Line label="Scheduled paychecks" value={String(annual.checks)} />
              <Line label="Take-home pay" value={money(annual.takeHome)} />
              <Line label="Total tax withholding" value={money(annual.taxes)} />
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
                  <Line key={label} label={label} value={money(amount)} />
                ))}
              <Line
                label="Investments with employer match"
                value={money(annual.invested)}
              />
            </dl>
          </SummaryCard>
        </section>
      </PageSidebar>
      <div className="contents min-w-0 @page-sidebar/main:col-start-1 @page-sidebar/main:row-start-1 @page-sidebar/main:block @page-sidebar/main:space-y-page-gap">
        <section aria-label="Budget and spending" className="min-w-0">
          <SectionHeading
            title="Budget and spending"
            action={
              budgetEditor && (
                <Button
                  ref={budgetToolbar}
                  variant="ghost"
                  size="sm"
                  className="rounded-lg"
                  onClick={(event) =>
                    openBudget(budgetEditor.categories[0].id, event)
                  }
                >
                  <Pencil aria-hidden="true" strokeWidth={1.5} /> Edit budget
                </Button>
              )
            }
          />
          <Card aria-busy={budgetLoading} className="gap-0 py-0">
            {(budgetLoading ||
              budgetError ||
              budgetAligned === false ||
              flow.plannedSpending === null) && (
              <p
                className="border-b border-bento-hairline px-(--card-spacing) py-panel-row text-xs text-bento-subtle"
                role="status"
              >
                {budgetLoading
                  ? "Loading Lunch Money budget…"
                  : budgetError
                    ? "Couldn’t load the Lunch Money budget."
                    : budgetAligned === false
                      ? "The Lunch Money budget period differs from this calendar month."
                      : "No category budgets for this month."}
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
            {!budgetError &&
              !budgetLoading &&
              (flow.recurring > 0 || flow.unplannedSpending > 0) && (
                <dl className="flex flex-wrap gap-x-5 gap-y-1 border-b border-bento-hairline px-(--card-spacing) py-panel-row text-xs">
                  {flow.recurring > 0 && (
                    <div className="flex items-baseline gap-2">
                      <dt className="text-bento-subtle">Recurring bills</dt>
                      <dd className="font-medium tabular-nums">
                        {money(flow.recurring)}
                      </dd>
                    </div>
                  )}
                  {isCurrentMonth && flow.recurringRemaining > 0 && (
                    <div className="flex items-baseline gap-2">
                      <dt className="text-bento-subtle">Still expected</dt>
                      <dd className="font-medium tabular-nums">
                        {money(flow.recurringRemaining)}
                      </dd>
                    </div>
                  )}
                  {flow.plannedSpending !== null &&
                    flow.unplannedSpending > 0 && (
                      <div className="flex items-baseline gap-2">
                        <dt className="text-bento-subtle">
                          Posted without a plan
                        </dt>
                        <dd className="font-medium tabular-nums">
                          {money(flow.unplannedSpending)}
                        </dd>
                      </div>
                    )}
                </dl>
              )}
            {flow.spendingCategories.length > 0 ? (
              <>
                <Table
                  aria-label="Spending by category"
                  className="border-separate border-spacing-0"
                >
                  <TableHeader>
                    <TableRow className="hover:bg-transparent [&>th]:border-b [&>th]:border-bento-hairline [&>th]:text-xs [&>th]:text-bento-subtle">
                      <TableHead
                        scope="col"
                        className="h-9 pl-(--card-spacing)"
                      >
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
                        className="h-9 pr-(--card-spacing) pl-1.5 text-right"
                      >
                        Posted
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {flow.spendingCategories
                      .slice(0, visibleCount)
                      .map((category) => (
                        <Fragment key={category.id}>
                          <SpendingCategoryRow
                            category={category}
                            monthKey={monthKey}
                            money={money}
                            editBudget={budgetAction(category.id)}
                          />
                          {category.children?.map((child) => (
                            <SpendingCategoryRow
                              key={child.id}
                              category={child}
                              monthKey={monthKey}
                              money={money}
                              editBudget={budgetAction(child.id)}
                              isChild
                            />
                          ))}
                        </Fragment>
                      ))}
                  </TableBody>
                </Table>
                {categoryCount > pageSize && (
                  <div className="flex flex-wrap justify-end gap-2 border-t border-bento-hairline px-(--card-spacing) py-1.5">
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
                        onClick={() => {
                          setVisibleCount(pageSize);
                          categoryControl.current?.focus();
                        }}
                      >
                        Show fewer categories
                      </Button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="px-(--card-spacing) py-panel text-sm text-bento-subtle">
                No spending posted this month.
              </p>
            )}
          </Card>
        </section>

        <section aria-label="Recorded paychecks" className="order-1 min-w-0">
          <SectionHeading
            title="Recorded paychecks"
            action={
              <Button
                ref={paycheckTrigger}
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-lg"
                onClick={() => {
                  setPaycheckSaved(false);
                  setRecordingPaycheck(true);
                }}
              >
                <Plus aria-hidden="true" strokeWidth={1.5} /> Record paycheck
              </Button>
            }
          />
          {paycheckSaved && (
            <p role="status" className="mb-2 text-xs text-bento-subtle">
              Paycheck saved.
            </p>
          )}
          <Card className="gap-0 py-0">
            {flow.paycheckRecords.length === 0 ? (
              <p className="px-(--card-spacing) py-panel text-sm text-bento-subtle">
                No paychecks recorded this month.
              </p>
            ) : (
              <>
                <p className="border-b border-bento-hairline px-(--card-spacing) py-panel-row text-xs text-bento-subtle">
                  {flow.usesPaycheckRecords
                    ? "Compared with your current regular pay forecast."
                    : "Recorded checks and bank deposits differ. The month summary uses bank deposits."}
                </p>
                {flow.paycheckRecords.map((check, index) => (
                  <PaycheckComparison
                    key={index}
                    check={check}
                    comparison={flow.paycheckComparisons[index]}
                    currency={currency}
                  />
                ))}
              </>
            )}
          </Card>
        </section>

        <section aria-label="Payroll" className="order-3 min-w-0">
          <SectionHeading
            title="Payroll"
            action={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-lg"
                onClick={editPayroll}
              >
                <Pencil aria-hidden="true" strokeWidth={1.5} /> Edit payroll
              </Button>
            }
          />
          <Card>
            <CardContent>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <p className="text-xs text-bento-subtle">Gross pay</p>
                <p className="font-heading text-lg font-semibold tabular-nums">
                  {money(flow.gross)}
                </p>
              </div>
              <p className="mt-1 text-xs text-bento-subtle">
                {flow.checks} scheduled{" "}
                {flow.checks === 1 ? "paycheck" : "paychecks"}
                {automaticTax && flow.taxes !== null
                  ? ` · ${year} U.S. federal tax rates`
                  : ""}
              </p>
              {flow.taxes === null ? (
                <p className="mt-3 text-sm text-bento-subtle">
                  Federal tables are unavailable for {year}. Enter withholding
                  manually in payroll settings to estimate take-home pay.
                </p>
              ) : (
                <CompositionBreakdown
                  title="Paycheck breakdown"
                  entries={grossBreakdown}
                  primaryCurrency={currency}
                  emptyMessage="No pay scheduled this month."
                />
              )}
              {flow.deductions.some((line) => line.monthly > 0) && (
                <section className="mt-panel border-t border-bento-hairline pt-panel">
                  <h3 className="text-sm font-semibold">Deduction details</h3>
                  <dl className="mt-3 space-y-2">
                    {flow.deductions
                      .filter((line) => line.monthly > 0)
                      .map((line, index) => (
                        <Line
                          key={index}
                          label={line.label}
                          value={money(line.monthly)}
                        />
                      ))}
                  </dl>
                </section>
              )}
            </CardContent>
          </Card>
        </section>
      </div>
      {budgetEditor && budgetCategory !== undefined && (
        <BudgetPreview
          editor={budgetEditor}
          initialCategory={budgetCategory}
          monthKey={monthKey}
          currency={currency}
          currentCash={flow.projectedCash ?? flow.plannedCash}
          gross={flow.gross}
          finalFocus={() =>
            budgetTrigger.current?.isConnected
              ? budgetTrigger.current
              : budgetToolbar.current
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
