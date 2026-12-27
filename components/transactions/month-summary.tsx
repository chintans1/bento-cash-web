import { cn } from "@/lib/utils";
import { useId, useMemo, useState } from "react";
import { formatCurrency } from "@/lib/format";
import { ChevronDown, Clock3 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { CompositionBreakdown } from "@/components/ui/composition-breakdown";
import {
  SummaryAmount,
  SummaryCard,
  SummaryTotals,
} from "@/components/ui/summary-card";
import {
  computeLedgerSummary,
  type CategoryAmount,
} from "@/lib/lunchmoney/analytics";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import type { Transaction } from "@/lib/lunchmoney/client";
import { SpendingComparison } from "./spending-comparison";

const CATEGORY_LIMIT = { Income: 5, Spending: 6 };

function CategoryBreakdown({
  label,
  categories,
  primaryCurrency,
  selectedCategoryId,
  onCategorySelect,
}: {
  label: "Income" | "Spending";
  categories: CategoryAmount[];
  primaryCurrency: string;
  selectedCategoryId: number | null;
  onCategorySelect: (id: number) => void;
}) {
  const limit = CATEGORY_LIMIT[label];
  const remaining = categories.slice(limit);
  const entries = categories.slice(0, limit).map((category) => ({
    ...category,
    color: categoryColor(category.name),
  }));
  const other =
    remaining.length > 0
      ? {
          id: null,
          name: `${remaining.length} more`,
          pending: remaining.reduce((sum, c) => sum + (c.pending ?? 0), 0),
          amount: remaining.reduce((sum, category) => sum + category.amount, 0),
          txCount: remaining.reduce(
            (sum, category) => sum + category.txCount,
            0
          ),
          color: "var(--muted-foreground)",
        }
      : null;
  const segments = other ? [...entries, other] : entries;
  const positiveTotal = segments.reduce(
    (sum, { amount }) => sum + Math.max(0, amount),
    0
  );

  return (
    <CompositionBreakdown
      title={`${label} by category`}
      separated={label === "Spending"}
      primaryCurrency={primaryCurrency}
      selectedId={selectedCategoryId}
      emptyMessage={
        label === "Income" ? "No income this month." : "No spending this month."
      }
      entries={segments.map(
        ({ id, name, amount, color, txCount, pending }) => ({
          id: id ?? "other",
          label: name,
          percent: amount > 0 ? (amount / positiveTotal) * 100 : null,
          amount,
          color,
          detail: pending
            ? `${txCount} total (includes pending)`
            : `${txCount} ${txCount === 1 ? "transaction" : "transactions"}`,
          activeDetail: pending
            ? `${formatCurrency(pending, primaryCurrency, true)} pending`
            : undefined,
          onSelect: id === null ? undefined : () => onCategorySelect(id),
        })
      )}
    />
  );
}

export function MonthSummary({
  year,
  month,
  comparisonKey,
  transactions,
  categoryMap,
  primaryCurrency,
  loading,
  error,
  pendingSelected,
  onPendingSelect,
  selectedCategoryId,
  onCategorySelect,
}: {
  pendingSelected: boolean;
  onPendingSelect: () => void;
  year: number;
  month: number;
  comparisonKey: string;
  transactions: Transaction[];
  categoryMap: Map<number, CategoryInfo>;
  primaryCurrency: string;
  loading: boolean;
  error: string | null;
  selectedCategoryId: number | null;
  onCategorySelect: (id: number) => void;
}) {
  const {
    incomeCategories,
    spendingCategories,
    income,
    spend,
    pendingSpend,
    pendingCount,
  } = useMemo(
    () => computeLedgerSummary(transactions, categoryMap),
    [transactions, categoryMap]
  );
  const net = income - spend;
  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState(false);

  // Let the container query decide when the comparison needs prior-month data.
  function loadWhenVisible(element: HTMLDivElement | null) {
    if (!element || visible) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }

  const breakdown = (
    <>
      <CategoryBreakdown
        label="Income"
        categories={incomeCategories}
        primaryCurrency={primaryCurrency}
        selectedCategoryId={selectedCategoryId}
        onCategorySelect={onCategorySelect}
      />
      <CategoryBreakdown
        label="Spending"
        categories={spendingCategories}
        primaryCurrency={primaryCurrency}
        selectedCategoryId={selectedCategoryId}
        onCategorySelect={onCategorySelect}
      />
    </>
  );

  return (
    <SummaryCard>
      {loading ? (
        <div
          role="status"
          aria-label="Loading month summary"
          className="space-y-panel-gap"
        >
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : error ? (
        <p className="text-sm text-muted-foreground">
          Month summary unavailable.
        </p>
      ) : (
        <>
          <SummaryAmount
            label="Net savings"
            amount={net}
            primaryCurrency={primaryCurrency}
            emphasizePositive
          />
          <SummaryTotals
            first={{ label: "Income", amount: income }}
            second={{
              label: pendingCount ? "Posted spending" : "Spending",
              amount: spend,
            }}
            primaryCurrency={primaryCurrency}
            footer={
              <>
                {pendingCount > 0 && (
                  <div className="-mx-2">
                    <button
                      type="button"
                      aria-pressed={pendingSelected}
                      onClick={onPendingSelect}
                      className="interactive-row mt-2 flex min-h-9 w-full items-center gap-2 px-2 text-xs focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted"
                    >
                      <Clock3
                        className="size-3.5 text-muted-foreground"
                        aria-hidden
                      />
                      Pending spending ({pendingCount})
                      <span className="ml-auto font-medium tabular-nums">
                        {formatCurrency(pendingSpend, primaryCurrency, true)}
                      </span>
                    </button>
                  </div>
                )}
              </>
            }
          />
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded(!expanded)}
            className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg text-left text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @page-sidebar/main:hidden"
          >
            Income and spending breakdown
            <ChevronDown
              aria-hidden
              className={cn("size-4", expanded && "rotate-180")}
            />
          </button>
          <div
            id={detailsId}
            ref={loadWhenVisible}
            className={cn(
              "pb-3",
              !expanded && "hidden @page-sidebar/main:block"
            )}
          >
            {visible && (
              <SpendingComparison
                key={comparisonKey}
                year={year}
                month={month}
                transactions={transactions}
                categoryMap={categoryMap}
                primaryCurrency={primaryCurrency}
                monthlySpend={spend}
                spendingCategories={spendingCategories}
                selectedCategoryId={selectedCategoryId}
                onCategorySelect={onCategorySelect}
              />
            )}
            {breakdown}
          </div>
        </>
      )}
    </SummaryCard>
  );
}
