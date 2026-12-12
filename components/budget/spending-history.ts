import { useState, useEffect } from "react";
import { getTransactionsForMonth } from "@/lib/lunchmoney/client";
import { postedSpending } from "@/lib/budget/cash-flow";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import type { SpendingMonth } from "@/lib/budget/forecast";
export type HistoryContext = {
  categoryMap: Map<number, CategoryInfo>;
  paycheckCategoryId: number | null;
};
export function useSpendingHistory(
  monthKey: string,
  history: HistoryContext | undefined,
  count: number
) {
  const [months, setMonths] = useState<SpendingMonth[] | null>();
  const categoryMap = history?.categoryMap;
  const paycheck = history?.paycheckCategoryId;
  useEffect(() => {
    if (!categoryMap) return;
    let stale = false;
    const now = new Date();
    const [year, month] = monthKey.split("-").map(Number);
    const end = new Date(
      Math.min(
        new Date(year, month - 1, 1).getTime(),
        new Date(now.getFullYear(), now.getMonth(), 1).getTime()
      )
    );
    const day = now.getDate();
    Promise.all(
      Array.from({ length: count }, async (_, i) => {
        const date = new Date(end.getFullYear(), end.getMonth() - i - 1, 1);
        const { transactions } = await getTransactionsForMonth(
          date.getFullYear(),
          date.getMonth() + 1
        );
        const variable = new Map<number, number>();
        const { spendingByCategory: totals } = postedSpending(
          transactions,
          categoryMap,
          paycheck ?? null,
          undefined,
          (tx, id) => {
            if (tx.recurring_id == null && Number(tx.date.slice(8)) > day)
              variable.set(id, (variable.get(id) ?? 0) + tx.to_base);
          }
        );
        return {
          label: date.toLocaleString("en-US", { month: "short" }),
          totals,
          variable,
        };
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
  }, [monthKey, categoryMap, paycheck, count]);
  return months;
}
