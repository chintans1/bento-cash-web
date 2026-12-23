import Link from "next/link";
import { Clock3 } from "lucide-react";
import { useAppData } from "@/hooks/use-app-data";
import { formatShortDate } from "@/lib/format";
import { categoryFilterIds } from "@/lib/lunchmoney/analytics";
import { postedSpending } from "@/lib/budget/cash-flow";
import { scheduledBills } from "@/lib/budget/scheduled-bills";
import { getRecurringItems, type RecurringItem } from "@/lib/lunchmoney/client";
import { useEffect, useMemo, useState } from "react";
import type { MonthTransactions } from "@/hooks/use-month-transactions";
import { inlineCategoryPatch } from "@/lib/lunchmoney/transaction-state";
import {
  CategoryPicker,
  type CategoryOption,
} from "@/components/transactions/category-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

export type ReviewData = {
  ledger: MonthTransactions;
  categories: CategoryOption[];
};

export function SpendingReview({
  review: { ledger, categories },
  category,
  monthKey,
  through,
  paycheck,
  refreshBudget,
  money,
  close,
}: {
  review: ReviewData;
  monthKey: string;
  category: { id: number; label: string; upcoming: number };
  through?: string;
  paycheck: number | null;
  refreshBudget: () => void;
  money: (value: number) => string;
  close: () => void;
}) {
  const { categoryMap, catGroups } = useAppData();
  const ids = useMemo(
    () => categoryFilterIds(catGroups, category.id),
    [catGroups, category.id]
  );
  const showSchedule = !!through && category.upcoming > 0;
  const [items, setItems] = useState<RecurringItem[] | null>();
  useEffect(() => {
    if (!showSchedule) return;
    let active = true;
    const [year, month] = monthKey.split("-").map(Number);
    void getRecurringItems({ year, month }).then(
      (result) => {
        if (active) setItems(result);
      },
      () => {
        if (active) setItems(null);
      }
    );
    return () => {
      active = false;
    };
  }, [monthKey, showSchedule]);
  const bills = useMemo(
    () =>
      items && through
        ? scheduledBills(items, ledger.transactions, ids, through)
        : [],
    [items, ledger.transactions, ids, through]
  );
  const [limit, setLimit] = useState(50);
  const { transactions, total, pending } = useMemo(() => {
    let pending = 0;
    let total = 0;
    const rows: MonthTransactions["transactions"] = [];
    postedSpending(
      ledger.transactions,
      categoryMap,
      paycheck,
      through,
      (tx, id) => {
        if (ids.has(id)) {
          rows.push(tx);
          total += tx.to_base;
        }
      },
      (tx, id) => {
        if (ids.has(id)) {
          rows.push(tx);
          pending += tx.to_base;
        }
      }
    );
    return {
      transactions: rows.sort((a, b) => b.date.localeCompare(a.date)),
      pending,
      total,
    };
  }, [ids, ledger.transactions, categoryMap, paycheck, through]);
  const params = new URLSearchParams({
    month: monthKey,
    category: String(category.id),
  });
  if (through) params.set("through", through);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className="bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="gap-1 border-b px-panel py-4 pr-14">
          <SheetTitle>{category.label}</SheetTitle>
          <SheetDescription aria-live="polite">
            {pending > 0 ? (
              `${money(total)} posted, ${money(pending)} pending`
            ) : (
              <>
                {transactions.length} {showSchedule && "posted "}
                {transactions.length === 1
                  ? "transaction"
                  : "transactions"}{" "}
                totaling {money(total)}
              </>
            )}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-panel text-sm">
          {showSchedule && (
            <section
              aria-label="Scheduled recurring expenses"
              className="border-b py-4"
            >
              <h3 className="flex justify-between gap-3 font-medium">
                Scheduled recurring expenses
                <span className="tabular-nums">{money(category.upcoming)}</span>
              </h3>
              {bills.length ? (
                <ul className="mt-2">
                  {bills.map((bill) => (
                    <li
                      key={bill.id + "-" + bill.date}
                      className="flex items-baseline gap-3 py-1.5"
                    >
                      <time
                        className="shrink-0 text-xs text-muted-foreground"
                        dateTime={bill.date}
                      >
                        {formatShortDate(bill.date)}
                      </time>
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        {bill.payee}
                      </span>
                      <span className="tabular-nums">{money(bill.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p role="status" className="mt-1 text-xs text-muted-foreground">
                  {items === undefined
                    ? "Loading schedule…"
                    : items === null
                      ? "Couldn’t load scheduled expenses."
                      : "Item details unavailable."}
                </p>
              )}
            </section>
          )}
          {showSchedule && transactions.length > 0 && (
            <h3 className="pt-4 font-medium">Transactions</h3>
          )}
          {transactions.length === 0 && (
            <p role="status" className="py-5 text-muted-foreground">
              {ledger.savingIds.size ? "Saving…" : "No transactions."}
            </p>
          )}
          {transactions.slice(0, limit).map((tx, i) => (
            <div key={tx.id}>
              {transactions[i - 1]?.date !== tx.date && (
                <h3 className="border-b pt-4 pb-1.5 text-xs font-medium text-muted-foreground">
                  <time dateTime={tx.date}>{formatShortDate(tx.date)}</time>
                </h3>
              )}
              <div
                data-pending={tx.is_pending}
                className="grid grid-cols-transaction-filter items-center gap-x-3 py-1.5 data-[pending=true]:text-muted-foreground sm:flex"
              >
                <span className="min-w-0 font-medium wrap-anywhere sm:flex-1">
                  {tx.payee || "Transaction"}
                </span>
                <span className="col-start-2 row-start-1 text-right tabular-nums sm:order-last sm:min-w-24">
                  {tx.is_pending && (
                    <span title="Pending">
                      <Clock3
                        aria-hidden
                        className="mr-1.5 inline-block size-3.5 align-text-bottom"
                      />
                      <span className="sr-only">Pending </span>
                    </span>
                  )}
                  {money(tx.to_base)}
                </span>
                <div className="-ml-2 max-w-full min-w-0 justify-self-start sm:ml-0 sm:w-40">
                  <CategoryPicker
                    showIcon
                    categoryName={
                      categoryMap.get(tx.category_id ?? -1)?.name ??
                      "Uncategorized"
                    }
                    ariaLabel={tx.payee || tx.date}
                    categoryId={tx.category_id}
                    options={categories}
                    disabled={ledger.savingIds.has(tx.id)}
                    onChange={(id) => {
                      void ledger
                        .update(tx.id, inlineCategoryPatch(tx, id))
                        .then((ok) => {
                          if (ok) refreshBudget();
                        });
                    }}
                  />
                </div>
              </div>
              {ledger.errors.has(tx.id) && (
                <p role="alert" className="text-negative">
                  Couldn’t save this category. Try again.
                </p>
              )}
            </div>
          ))}
          {transactions.length > limit && (
            <Button
              className="my-3 w-full"
              variant="outline"
              onClick={() => setLimit((current) => current + 50)}
            >
              Show more
            </Button>
          )}
        </div>
        <div className="shrink-0 border-t px-panel py-3">
          <Link
            className={buttonVariants({ size: "lg", className: "w-full" })}
            href={`/transactions?${params}`}
          >
            View in Transactions
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
