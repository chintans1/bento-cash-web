import Link from "next/link";
import { useAppData } from "@/hooks/use-app-data";
import { formatShortDate } from "@/lib/format";
import { categoryFilterIds } from "@/lib/lunchmoney/analytics";
import { postedSpending } from "@/lib/budget/cash-flow";
import { useMemo, useState } from "react";
import type { MonthTransactions } from "@/hooks/use-month-transactions";
import { inlineCategoryPatch } from "@/lib/lunchmoney/transaction-state";
import {
  CategoryPicker,
  type CategoryOption,
} from "@/components/transactions/category-picker";
import { Button } from "@/components/ui/button";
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
  category: { id: number; label: string };
  through?: string;
  paycheck: number | null;
  refreshBudget: () => void;
  money: (value: number) => string;
  close: () => void;
}) {
  const [limit, setLimit] = useState(15);
  const { categoryMap, catGroups } = useAppData();
  const { transactions, total } = useMemo(() => {
    const ids = categoryFilterIds(catGroups, category.id);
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
      }
    );
    return {
      transactions: rows.sort((a, b) => b.date.localeCompare(a.date)),
      total,
    };
  }, [
    category.id,
    ledger.transactions,
    categoryMap,
    catGroups,
    paycheck,
    through,
  ]);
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
            {transactions.length}{" "}
            {transactions.length === 1 ? "transaction" : "transactions"} ·{" "}
            {money(total)}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-panel text-sm">
          {transactions.length === 0 && (
            <p role="status" className="py-5 text-muted-foreground">
              {ledger.savingIds.size
                ? "Saving…"
                : "No posted transactions left in this category."}
            </p>
          )}
          {transactions.slice(0, limit).map((tx, i) => (
            <div key={tx.id}>
              {transactions[i - 1]?.date !== tx.date && (
                <h3 className="border-b pt-4 pb-1.5 text-xs font-medium text-muted-foreground">
                  <time dateTime={tx.date}>{formatShortDate(tx.date)}</time>
                </h3>
              )}
              <div className="grid grid-cols-transaction-filter items-center gap-x-3 py-1.5 sm:flex">
                <span className="min-w-0 font-medium wrap-anywhere sm:flex-1">
                  {tx.payee || "Transaction"}
                </span>
                <span className="col-start-2 row-start-1 text-right tabular-nums sm:order-last sm:min-w-24">
                  {money(tx.to_base)}
                </span>
                <div className="-ml-2 max-w-full min-w-0 justify-self-start sm:ml-0 sm:w-32">
                  <CategoryPicker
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
            <Button variant="ghost" onClick={() => setLimit((n) => n + 15)}>
              Show more
            </Button>
          )}
        </div>
        <div className="border-t px-panel py-2">
          <Link
            className="inline-flex min-h-10 items-center text-sm font-medium text-sidebar-primary underline-offset-4 hover:underline"
            href={`/transactions?${params}`}
          >
            View in Transactions
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
