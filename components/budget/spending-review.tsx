import { SplitEditor } from "@/components/transactions/split-editor";
import { useAppData } from "@/hooks/use-app-data";
import { useAuth } from "@/hooks/use-auth";
import { Input } from "@/components/ui/input";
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
  through,
  paycheck,
  refreshBudget,
  money,
  close,
}: {
  review: ReviewData;
  category: { id: number; label: string };
  through?: string;
  paycheck: number | null;
  refreshBudget: () => void;
  money: (value: number) => string;
  close: () => void;
}) {
  const [limit, setLimit] = useState(15);
  const { categoryMap, catGroups, tags, recurringItems } = useAppData();
  const { isDemo } = useAuth();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("new");
  const [split, setSplit] =
    useState<MonthTransactions["transactions"][number]>();
  const transactions = useMemo(() => {
    const ids = new Set([category.id]);
    catGroups
      .find((g) => g.groupId === category.id)
      ?.items.forEach((item) => ids.add(item.id));
    const rows: MonthTransactions["transactions"] = [];
    postedSpending(
      ledger.transactions,
      categoryMap,
      paycheck,
      through,
      (tx, id) => {
        if (ids.has(id)) rows.push(tx);
      }
    );
    return rows;
  }, [
    category.id,
    ledger.transactions,
    categoryMap,
    catGroups,
    paycheck,
    through,
  ]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return transactions
      .filter((tx) =>
        [tx.payee, tx.notes, tx.date, tx.to_base]
          .join(" ")
          .toLowerCase()
          .includes(term)
      )
      .sort((a, b) =>
        sort === "amount"
          ? b.to_base - a.to_base
          : sort === "old"
            ? a.date.localeCompare(b.date)
            : b.date.localeCompare(a.date)
      );
  }, [transactions, query, sort]);
  if (split)
    return (
      <SplitEditor
        transaction={split}
        categories={categories}
        tags={tags}
        recurringItems={recurringItems}
        isDemo={isDemo}
        onClose={() => setSplit(undefined)}
        onCommitted={async () => {
          refreshBudget();
          await ledger.refresh();
        }}
      />
    );
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className="bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{category.label}</SheetTitle>
          <SheetDescription>
            Posted transactions · Category changes save immediately.
          </SheetDescription>
          <div className="flex gap-2">
            <Input
              aria-label="Search transactions"
              placeholder="Search transactions"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(15);
              }}
            />
            <select
              className="rounded-lg bg-muted px-2 text-sm"
              aria-label="Sort transactions"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="new">Newest</option>
              <option value="old">Oldest</option>
              <option value="amount">Largest</option>
            </select>
          </div>
        </SheetHeader>
        <div className="min-h-0 overflow-y-auto px-panel pb-panel text-sm">
          <p role="status">
            {ledger.savingIds.size
              ? "Saving…"
              : filtered.length
                ? filtered.length +
                  " matched · " +
                  money(filtered.reduce((sum, tx) => sum + tx.to_base, 0))
                : "No matching transactions"}
          </p>
          {filtered.slice(0, limit).map((tx) => (
            <div key={tx.id} className="space-y-2 border-b py-3">
              <div className="flex justify-between gap-2">
                <span className="wrap-anywhere">
                  {tx.payee || "Transaction"} · {tx.date}
                </span>
                <span className="tabular-nums">{money(tx.to_base)}</span>
              </div>
              <CategoryPicker
                appearance="field"
                categoryName={
                  categoryMap.get(tx.category_id ?? -1)?.name ?? "Uncategorized"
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
              {!tx.is_group_parent &&
                (tx.split_parent_id != null || tx.recurring_id == null) && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ledger.savingIds.size > 0}
                    onClick={() => setSplit(tx)}
                  >
                    {tx.split_parent_id != null ? "Edit split" : "Split"}
                  </Button>
                )}
              {ledger.errors.has(tx.id) && (
                <p role="alert" className="text-negative">
                  Couldn’t save this category. Try again.
                </p>
              )}
            </div>
          ))}
          {filtered.length > limit && (
            <Button variant="ghost" onClick={() => setLimit((n) => n + 15)}>
              Show more
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
