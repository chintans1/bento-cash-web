import { useEffect, useState } from "react";
import { postedSpending } from "@/lib/budget/cash-flow";
import { getTransactionsForMonth } from "@/lib/lunchmoney/client";
import { Button } from "@/components/ui/button";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";

export type HistoryContext = {
  categoryMap: Map<number, CategoryInfo>;
  paycheckCategoryId: number | null;
};
export function SpendingSuggestions({
  history: { categoryMap, paycheckCategoryId },
  monthKey,
  id,
  posted,
  money,
  apply,
  disabled,
}: {
  history: HistoryContext;
  monthKey: string;
  id: number;
  posted: number;
  money: (amount: number) => string;
  apply: (amount: number) => void;
  disabled: boolean;
}) {
  const [months, setMonths] = useState<Map<number, number>[] | null>();
  useEffect(() => {
    let stale = false;
    const now = new Date();
    const [year, month] = monthKey.split("-").map(Number);
    const end = new Date(
      Math.min(
        new Date(year, month - 1, 1).getTime(),
        new Date(now.getFullYear(), now.getMonth(), 1).getTime()
      )
    );
    Promise.all(
      [1, 2, 3].map(async (offset) => {
        const date = new Date(end.getFullYear(), end.getMonth() - offset, 1);
        const { transactions } = await getTransactionsForMonth(
          date.getFullYear(),
          date.getMonth() + 1
        );
        return postedSpending(transactions, categoryMap, paycheckCategoryId)
          .spendingByCategory;
      })
    ).then(
      (result) => {
        if (!stale) setMonths(result);
      },
      () => {
        if (!stale) setMonths(null);
      }
    );
    return () => {
      stale = true;
    };
  }, [monthKey, categoryMap, paycheckCategoryId]);
  const totals = months?.map((m) => Math.max(0, m.get(id) ?? 0)) ?? [];
  const rows: [string, number][] = [
    ["3-month average", totals.reduce((a, b) => a + b, 0) / 3],
    ["Last completed month", totals[0] ?? 0],
    ["Posted spending", posted],
  ];
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      {months === null && (
        <p className="text-muted-foreground">Spending history unavailable.</p>
      )}
      {rows.map(([label, value]) => {
        const amount = Number(value.toFixed(2));
        return (
          amount > 0 && (
            <div className="flex items-center gap-2" key={label}>
              <span className="mr-auto text-muted-foreground">{label}</span>
              <span className="tabular-nums">{money(amount)}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-lg border-sidebar-primary/30 bg-transparent text-xs text-sidebar-primary hover:text-sidebar-primary"
                disabled={disabled}
                aria-label={`Use ${money(amount)} from ${label}`}
                onClick={() => apply(amount)}
              >
                Use
              </Button>
            </div>
          )
        );
      })}
    </div>
  );
}
