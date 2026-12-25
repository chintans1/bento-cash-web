import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import {
  formatMonthKey,
  MONTH_NAMES,
  monthKeyOf,
  spendingComparisonPeriod,
} from "@/lib/date-utils";
import { formatCurrency } from "@/lib/format";
import {
  computeTransactionSummary,
  largestSpendingChanges,
  type CategoryAmount,
} from "@/lib/lunchmoney/analytics";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import {
  getTransactionsForMonth,
  type Transaction,
} from "@/lib/lunchmoney/client";

export function SpendingComparison({
  year,
  month,
  transactions,
  categoryMap,
  primaryCurrency,
  monthlySpend,
  spendingCategories,
  selectedCategoryId,
  onCategorySelect,
}: {
  year: number;
  month: number;
  transactions: Transaction[];
  categoryMap: Map<number, CategoryInfo>;
  primaryCurrency: string;
  monthlySpend: number;
  spendingCategories: CategoryAmount[];
  selectedCategoryId: number | null;
  onCategorySelect: (id: number) => void;
}) {
  const { previous, days, currentThrough, previousThrough } =
    spendingComparisonPeriod(year, month, new Date());
  const { year: previousYear, month: previousMonth } = previous;
  const [previousTransactions, setPreviousTransactions] =
    useState<Transaction[]>();

  useEffect(() => {
    let active = true;
    void getTransactionsForMonth(previousYear, previousMonth).then(
      ({ transactions, has_more }) => {
        if (active && !has_more && transactions.length > 0)
          setPreviousTransactions(transactions);
      },
      () => {
        // The month summary remains usable when comparison data is unavailable.
      }
    );
    return () => {
      active = false;
    };
  }, [previousYear, previousMonth]);

  const current = useMemo(
    () =>
      currentThrough
        ? computeTransactionSummary(transactions, categoryMap, currentThrough)
        : { spend: monthlySpend, spendingCategories },
    [
      transactions,
      categoryMap,
      currentThrough,
      monthlySpend,
      spendingCategories,
    ]
  );
  const prior = useMemo(
    () =>
      previousTransactions &&
      computeTransactionSummary(
        previousTransactions,
        categoryMap,
        previousThrough
      ),
    [previousTransactions, categoryMap, previousThrough]
  );
  const changes = useMemo(
    () =>
      prior
        ? largestSpendingChanges(
            current.spendingCategories,
            prior.spendingCategories,
            current.spend - prior.spend
          )
        : [],
    [current, prior]
  );
  if (!prior) return null;

  const currentSpend = current.spend;
  const previousSpend = prior.spend;
  const difference = currentSpend - previousSpend;
  const equal = Math.abs(difference) < 0.005;
  const Icon = equal ? Minus : difference < 0 ? ArrowDownRight : ArrowUpRight;
  const relativePeriod =
    days === null ? "the previous month" : "this time last month";
  const periodLabel = (year: number, month: number) =>
    days === null
      ? formatMonthKey(monthKeyOf(year, month))
      : `${MONTH_NAMES[month - 1].slice(0, 3)} ${days === 1 ? "1" : `1–${days}`}`;

  return (
    <div className="mt-3 space-y-0.5">
      <p className="flex items-start gap-1.5 text-xs tabular-nums">
        <Icon
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground"
        />
        <span>
          {equal ? (
            <>Same spending as {relativePeriod}</>
          ) : (
            <>
              <strong className="font-semibold">
                {formatCurrency(Math.abs(difference), primaryCurrency, true)}{" "}
                {difference < 0 ? "less" : "more"}
              </strong>{" "}
              than {relativePeriod}
            </>
          )}
        </span>
      </p>
      <p className="text-xs text-muted-foreground tabular-nums">
        {periodLabel(year, month)}
        {days !== null &&
          currentSpend !== monthlySpend &&
          ` (${formatCurrency(currentSpend, primaryCurrency, true)})`}{" "}
        vs. {periodLabel(previousYear, previousMonth)} (
        {formatCurrency(previousSpend, primaryCurrency, true)})
      </p>
      {changes.length > 0 && (
        <div className="mt-3 text-xs">
          <h3 className="mb-1 font-medium text-muted-foreground">
            {difference > 0 ? "Largest increases" : "Largest decreases"}
          </h3>
          <ul className="-mx-2">
            {changes.map(({ id, name, delta }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={selectedCategoryId === id}
                  onClick={() => onCategorySelect(id)}
                  className="interactive-row flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-2 text-left before:inset-0 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted"
                >
                  <span className="wrap-anywhere">{name}</span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {delta > 0 ? "+" : "−"}
                    {formatCurrency(Math.abs(delta), primaryCurrency, true)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
