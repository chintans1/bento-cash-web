import { useState } from "react";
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

export function UncategorizedReview({
  review: { ledger, categories },
  transactions,
  money,
  close,
}: {
  review: ReviewData;
  transactions: MonthTransactions["transactions"];
  money: (value: number) => string;
  close: () => void;
}) {
  const [limit, setLimit] = useState(15);
  const options = categories.filter((c) => c.id > 0);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className="bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Uncategorized spending</SheetTitle>
          <SheetDescription>
            Choose a category to save each transaction.
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 overflow-y-auto px-panel pb-panel text-sm">
          <p role="status">
            {ledger.savingIds.size
              ? "Saving…"
              : transactions.length
                ? transactions.length + " remaining"
                : "All spending categorized."}
          </p>
          {transactions.slice(0, limit).map((tx) => (
            <div key={tx.id} className="space-y-2 border-b py-3">
              <div className="flex justify-between gap-2">
                <span className="wrap-anywhere">
                  {tx.payee || "Transaction"} · {tx.date}
                </span>
                <span className="tabular-nums">{money(tx.to_base)}</span>
              </div>
              <CategoryPicker
                appearance="field"
                categoryName="Choose a category"
                ariaLabel={tx.payee || tx.date}
                categoryId={null}
                options={options}
                disabled={ledger.savingIds.has(tx.id)}
                onChange={(id) => {
                  if (id !== null)
                    void ledger.update(tx.id, inlineCategoryPatch(tx, id));
                }}
              />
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
      </SheetContent>
    </Sheet>
  );
}
