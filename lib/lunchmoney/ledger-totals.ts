import {
  categoryFilterIds,
  classifyCashFlowTransaction,
  isPendingPurchase,
  type CategoryGroupEntry,
} from "./analytics";
import type { CategoryInfo } from "./categories";
import type { Transaction } from "./client";
import { isReportableTransaction } from "./report-comparisons";

export function transferCategoryIds(
  groups: CategoryGroupEntry[],
  selectedId?: number
) {
  if (selectedId !== undefined) return categoryFilterIds(groups, selectedId);
  const ids = new Set<number>();
  const matches = (name: string) => /^transfers?$/i.test(name.trim());
  for (const { groupName, groupId, items } of groups) {
    const transfers = groupName !== null && matches(groupName);
    if (transfers && groupId !== null) ids.add(groupId);
    for (const item of items) {
      if (transfers || matches(item.name)) ids.add(item.id);
    }
  }
  return ids;
}

export function ledgerTotals(
  transactions: Transaction[],
  categoryMap: Map<number, CategoryInfo>,
  transferIds: Set<number>,
  hasFilters: boolean
) {
  let matchingSpend = 0;
  let transferCount = 0;
  let transferNet = 0;
  for (const tx of transactions) {
    if (
      tx.category_id !== null &&
      transferIds.has(tx.category_id) &&
      isReportableTransaction(tx)
    ) {
      transferCount++;
      transferNet -= tx.to_base;
    }
    if (
      hasFilters &&
      (isPendingPurchase(tx, categoryMap) ||
        classifyCashFlowTransaction(tx, categoryMap) === "spending")
    )
      matchingSpend += tx.to_base;
  }
  return {
    matchingSpend,
    transferCount,
    transferNet: Math.abs(transferNet) < 0.005 ? 0 : transferNet,
  };
}
