import {
  isPendingPurchase,
  classifyCashFlowTransaction,
} from "@/lib/lunchmoney/analytics";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import type { Transaction } from "@/lib/lunchmoney/client";

export function filteredTotals(
  filtered: readonly Transaction[],
  categoryMap: ReadonlyMap<number, CategoryInfo>
) {
  const result = { income: 0, spending: 0, pending: 0 };
  for (const tx of filtered) {
    if (tx.is_pending) {
      if (isPendingPurchase(tx, categoryMap)) result.pending += tx.to_base;
    } else {
      const kind = classifyCashFlowTransaction(tx, categoryMap);
      if (kind === "income") result.income -= tx.to_base;
      if (kind === "spending") result.spending += tx.to_base;
    }
  }
  return result;
}
