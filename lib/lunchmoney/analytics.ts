/**
 * Pure analytics over already-fetched transactions. No API calls here.
 *
 * Every figure is summed in `to_base` — the transaction's amount converted to
 * the user's primary currency — not the raw `amount` string, which is in the
 * transaction's own currency. Adding those raw would quietly mix currencies
 * for anyone with a foreign account, and `to_base` is already a number, so the
 * sign convention (positive = debit, negative = credit) survives without a
 * parse at every call site. It is the same basis `net-worth-history.ts` and
 * `account-utils.ts` sum on.
 */
import type { CategoriesResponse, Transaction } from "./client";
import {
  compareCategoriesByOrder,
  UNCATEGORIZED,
  UNCATEGORIZED_ID,
  type CategoryInfo,
} from "./categories";

export function categoryFilterIds(groups: CategoryGroupEntry[], id: number) {
  const ids = new Set([id]);
  groups
    .find((group) => group.groupId === id)
    ?.items.forEach((item) => ids.add(item.id));
  return ids;
}

export type CategoryGroupEntry = {
  /** null = ungrouped standalone categories */
  groupId: number | null;
  groupName: string | null;
  items: { id: number; name: string }[];
};

/**
 * Builds the flat map and picker groups in the configured category order. Map
 * insertion order also lets other category lists reuse that same order.
 * Adjacent standalone categories share an ungrouped entry, allowing groups
 * and standalone categories to appear at their actual top-level positions.
 */
export function buildCategoryData(res: CategoriesResponse): {
  categoryMap: Map<number, CategoryInfo>;
  catGroups: CategoryGroupEntry[];
} {
  const categoryMap = new Map<number, CategoryInfo>();
  const groups: CategoryGroupEntry[] = [];
  for (const cat of [...res.categories].sort(compareCategoriesByOrder)) {
    categoryMap.set(cat.id, {
      name: cat.name,
      is_income: cat.is_income,
      exclude_from_totals: cat.exclude_from_totals,
      ...(cat.exclude_from_budget && { exclude_from_budget: true }),
    });

    if (cat.children && cat.children.length > 0) {
      const children = [...cat.children].sort(compareCategoriesByOrder);
      groups.push({
        groupId: cat.id,
        groupName: cat.name,
        items: children.map((c) => ({ id: c.id, name: c.name })),
      });
      for (const child of children) {
        categoryMap.set(child.id, {
          name: child.name,
          is_income: child.is_income,
          exclude_from_totals: child.exclude_from_totals,
          ...(child.exclude_from_budget && { exclude_from_budget: true }),
        });
      }
    } else {
      const previous = groups.at(-1);
      if (previous?.groupId === null) {
        previous.items.push({ id: cat.id, name: cat.name });
      } else {
        groups.push({
          groupId: null,
          groupName: null,
          items: [{ id: cat.id, name: cat.name }],
        });
      }
    }
  }

  return { categoryMap, catGroups: groups };
}

export type CategoryAmount = {
  pending?: number;
  id: number;
  name: string;
  amount: number;
  txCount: number;
};

export type CategoryTotal = {
  id: number;
  name: string;
  spend: number;
  txCount: number;
};

export type MerchantTotal = {
  payee: string;
  spend: number;
  txCount: number;
};

export type DailySpend = {
  date: string; // YYYY-MM-DD
  amount: number; // non-recurring spend
  recurring: number; // recurring spend (recurring_id != null)
};

export type MoMDelta = {
  categoryId: number;
  currentSpend: number;
  prevSpend: number;
  /** percentage change; null when no prev spend to compare against */
  pct: number | null;
};

/** Flattens CategoriesResponse into a Map<id, CategoryInfo>, including children of group categories. */
export function buildCategoryMap(
  res: CategoriesResponse
): Map<number, CategoryInfo> {
  return buildCategoryData(res).categoryMap;
}

/** Only categorized purchases can reserve category budget before posting. */
export function isPendingPurchase(
  tx: Transaction,
  categories: ReadonlyMap<number, CategoryInfo>
) {
  if (
    !tx.is_pending ||
    tx.category_id == null ||
    tx.category_id === UNCATEGORIZED_ID ||
    tx.status === "delete_pending" ||
    tx.is_split_parent ||
    tx.group_parent_id != null ||
    !Number.isFinite(tx.to_base) ||
    tx.to_base <= 0
  )
    return false;
  const category = categories.get(tx.category_id);
  return !!category && !category.exclude_from_totals && !category.is_income;
}

export function isReportableTransaction(tx: Transaction) {
  return (
    !tx.is_pending &&
    tx.status !== "delete_pending" &&
    !tx.is_split_parent &&
    tx.group_parent_id == null
  );
}

/** Classifies eligible cash flow using Lunch Money's credit/debit signs. */
export function classifyCashFlowTransaction(
  tx: Transaction,
  catMap: ReadonlyMap<number, CategoryInfo>
): "income" | "spending" | null {
  if (
    !isReportableTransaction(tx) ||
    !Number.isFinite(tx.to_base) ||
    tx.to_base === 0
  )
    return null;

  const id = tx.category_id ?? UNCATEGORIZED_ID;
  const category = catMap.get(id);
  if (category?.exclude_from_totals) return null;
  if (tx.to_base < 0 && (id === UNCATEGORIZED_ID || category?.is_income))
    return "income";
  return "spending";
}

/** Includes refunds as signed offsets to spending. */
export function filterSpendTransactions(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
): Transaction[] {
  return transactions.filter(
    (tx) => classifyCashFlowTransaction(tx, catMap) === "spending"
  );
}

function groupCategoryActivity(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  through?: string,
  includePending = false
) {
  let pendingSpend = 0;
  let pendingCount = 0;
  let postedSpend = 0;
  const byCategory = new Map<
    number,
    {
      name: string;
      pending: number;
      debits: number;
      refunds: number;
      spendingCount: number;
      income: number;
      incomeCount: number;
    }
  >();

  for (const tx of transactions) {
    if (through && tx.date > through) continue;
    const pending = includePending && isPendingPurchase(tx, catMap);
    const kind = pending ? "spending" : classifyCashFlowTransaction(tx, catMap);
    if (kind === null) continue;
    const id = tx.category_id ?? UNCATEGORIZED_ID;
    let total = byCategory.get(id);
    if (!total) {
      total = {
        name:
          catMap.get(id)?.name ??
          (id === UNCATEGORIZED_ID ? UNCATEGORIZED.name : "Unknown category"),
        pending: 0,
        debits: 0,
        refunds: 0,
        spendingCount: 0,
        income: 0,
        incomeCount: 0,
      };
      byCategory.set(id, total);
    }
    if (kind === "income") {
      total.income -= tx.to_base;
      total.incomeCount++;
    } else if (pending) {
      pendingCount++;
      pendingSpend += tx.to_base;
      total.pending += tx.to_base;
      total.spendingCount++;
    } else {
      if (tx.to_base > 0) total.debits += tx.to_base;
      else total.refunds -= tx.to_base;
      total.spendingCount++;
    }
  }

  const spendingCategories: CategoryAmount[] = [];
  const incomeCategories: CategoryAmount[] = [];
  for (const [
    id,
    { name, debits, refunds, spendingCount, income, incomeCount, pending },
  ] of byCategory) {
    const posted = debits - refunds;
    if (Math.abs(posted) > Number.EPSILON * Math.max(debits, refunds))
      postedSpend += posted;
    const net = posted + pending;
    // Ignore floating point residue when purchases and refunds cancel out.
    if (
      pending > 0 ||
      Math.abs(net) > Number.EPSILON * Math.max(debits, refunds)
    ) {
      spendingCategories.push({
        id,
        name,
        amount: net,
        txCount: spendingCount,
        ...(pending ? { pending } : {}),
      });
    }
    if (income > 0) {
      incomeCategories.push({ id, name, amount: income, txCount: incomeCount });
    }
  }
  return {
    spendingCategories,
    incomeCategories,
    postedSpend,
    pendingSpend,
    pendingCount,
  };
}

function rankCategoryAmounts(a: CategoryAmount, b: CategoryAmount) {
  return b.amount - a.amount;
}

/** Groups net spending by category, ranked by amount. */
export function computeCategoryTotals(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  limit = 10
): CategoryTotal[] {
  return groupCategoryActivity(transactions, catMap)
    .spendingCategories.sort(rankCategoryAmounts)
    .slice(0, limit)
    .map(({ amount, ...category }) => ({ ...category, spend: amount }));
}

/** Totals and category breakdown for the Transactions summary. */
export function computeTransactionSummary(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  through?: string
) {
  const { income, spend, incomeCategories, spendingCategories } =
    summarizeActivity(transactions, catMap, through, false);
  return { income, spend, incomeCategories, spendingCategories };
}

export function largestSpendingChanges(
  current: CategoryAmount[],
  previous: CategoryAmount[],
  difference: number
) {
  if (Math.abs(difference) < 0.005) return [];
  const changes = new Map<
    number,
    { id: number; name: string; delta: number }
  >();
  for (const { id, name, amount } of previous) {
    changes.set(id, { id, name, delta: -amount });
  }
  for (const { id, name, amount, pending = 0 } of current) {
    const delta = (changes.get(id)?.delta ?? 0) + (amount - pending);
    changes.set(id, { id, name, delta });
  }
  const direction = Math.sign(difference);
  return [...changes.values()]
    .filter(({ delta }) => delta * direction >= 0.005)
    .sort((a, b) => direction * (b.delta - a.delta))
    .slice(0, 3);
}

export function computeLedgerSummary(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
) {
  return summarizeActivity(transactions, catMap, undefined, true);
}

function summarizeActivity(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  through: string | undefined,
  includePending: boolean
) {
  const {
    spendingCategories,
    incomeCategories,
    postedSpend: spend,
    pendingSpend,
    pendingCount,
  } = groupCategoryActivity(transactions, catMap, through, includePending);
  const income = incomeCategories.reduce(
    (sum, category) => sum + category.amount,
    0
  );
  spendingCategories.sort(rankCategoryAmounts);
  incomeCategories.sort(rankCategoryAmounts);
  return {
    income,
    spend,
    incomeCategories,
    spendingCategories,
    pendingSpend,
    pendingCount,
  };
}

/** Returns top non-recurring merchants (by payee) sorted by spend descending. */
export function computeMerchantTotals(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  limit = 10
): MerchantTotal[] {
  const map = new Map<string, MerchantTotal>();
  for (const tx of filterSpendTransactions(transactions, catMap)) {
    if (tx.recurring_id != null) continue;
    const payee = tx.payee?.trim() || "Unknown";
    const prev = map.get(payee) ?? { payee, spend: 0, txCount: 0 };
    map.set(payee, {
      payee,
      spend: prev.spend + tx.to_base,
      txCount: prev.txCount + 1,
    });
  }
  return Array.from(map.values())
    .sort((a, b) => b.spend - a.spend)
    .slice(0, limit);
}

/** Returns per-day spend for every day in the given year/month. Days with no transactions have amount 0.
 * Recurring transactions (recurring_id != null) are tracked separately so the chart can render them
 * as a distinct segment, and the peak day stat excludes them to avoid rent/subscription distortion. */
export function computeDailySpend(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  year: number,
  month: number
): DailySpend[] {
  const map = new Map<string, { amount: number; recurring: number }>();
  const daysInMonth = new Date(year, month, 0).getDate();
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    map.set(key, { amount: 0, recurring: 0 });
  }
  for (const tx of filterSpendTransactions(transactions, catMap)) {
    const prev = map.get(tx.date) ?? { amount: 0, recurring: 0 };
    const amt = tx.to_base;
    if (tx.recurring_id != null) {
      map.set(tx.date, { ...prev, recurring: prev.recurring + amt });
    } else {
      map.set(tx.date, { ...prev, amount: prev.amount + amt });
    }
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, { amount, recurring }]) => ({ date, amount, recurring }));
}

/** Computes MoM deltas between current and previous month category totals. */
export function computeMoMDeltas(
  current: CategoryTotal[],
  prev: CategoryTotal[]
): Map<number, MoMDelta> {
  const prevMap = new Map(prev.map((c) => [c.id, c]));
  const result = new Map<number, MoMDelta>();
  for (const cat of current) {
    const p = prevMap.get(cat.id);
    const prevSpend = p?.spend ?? 0;
    const pct =
      prevSpend === 0 ? null : ((cat.spend - prevSpend) / prevSpend) * 100;
    result.set(cat.id, {
      categoryId: cat.id,
      currentSpend: cat.spend,
      prevSpend,
      pct,
    });
  }
  return result;
}

/** Counts uncategorized transactions (matches the UNCATEGORIZED_ID filter on the transactions page). */
export function countUncategorized(transactions: Transaction[]): number {
  return transactions.filter((tx) => !tx.is_pending && tx.category_id == null)
    .length;
}

/**
 * Averages total expense spend across multiple months of transactions.
 * Pass one Transaction[] per month. Returns 0 if no months provided.
 */
export function computeAverageMonthlySpend(
  monthlyTxArrays: Transaction[][],
  catMap: Map<number, CategoryInfo>
): number {
  if (monthlyTxArrays.length === 0) {
    return 0;
  }

  const totals = monthlyTxArrays.map((txs) =>
    filterSpendTransactions(txs, catMap).reduce(
      (sum, tx) => sum + tx.to_base,
      0
    )
  );
  return totals.reduce((a, b) => a + b, 0) / totals.length;
}

/** Averages eligible income across the supplied months. */
export function computeAverageMonthlyIncome(
  monthlyTxArrays: Transaction[][],
  catMap: Map<number, CategoryInfo>
): number {
  if (monthlyTxArrays.length === 0) return 0;
  const totals = monthlyTxArrays.map((txs) =>
    filterIncomeTxs(txs, catMap).reduce(
      (sum, tx) => sum + Math.abs(tx.to_base),
      0
    )
  );
  return totals.reduce((a, b) => a + b, 0) / totals.length;
}

/** Returns the largest spending transactions and refunds for one category. */
export function getTransactionsForCategory(
  transactions: Transaction[],
  categoryId: number,
  catMap: Map<number, CategoryInfo>
): Transaction[] {
  return transactions
    .filter(
      (tx) =>
        (tx.category_id ?? UNCATEGORIZED_ID) === categoryId &&
        classifyCashFlowTransaction(tx, catMap) === "spending"
    )
    .sort((a, b) => Math.abs(b.to_base) - Math.abs(a.to_base))
    .slice(0, 5);
}

// ── Dashboard quick stats ─────────────────────────────────────────────────────

export type QuickStats = {
  totalSpend: number;
  totalIncome: number;
  avgSpendPerDay: number;
  peakDay: string;
  peakAmount: number;
};

/** Includes only eligible credits in income categories or without a category. */
export function filterIncomeTxs(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
): Transaction[] {
  return transactions.filter(
    (tx) => classifyCashFlowTransaction(tx, catMap) === "income"
  );
}

/** Income transactions, newest first; same-day ties put the largest credit on top. */
export function getSortedIncomeTxs(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
): Transaction[] {
  return filterIncomeTxs(transactions, catMap).sort(
    (a, b) => b.date.localeCompare(a.date) || a.to_base - b.to_base
  );
}

/** Spend transactions, newest first; same-day ties put the largest spend on top. */
export function getSortedSpendTxs(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
): Transaction[] {
  return filterSpendTransactions(transactions, catMap).sort(
    (a, b) => b.date.localeCompare(a.date) || b.to_base - a.to_base
  );
}

/** Match the non-recurring total shown on the peak day tile. */
export function getPeakDayTxs(
  sortedSpendTxs: Transaction[],
  peakDay: string
): Transaction[] {
  return sortedSpendTxs.filter(
    (tx) => tx.date === peakDay && tx.recurring_id == null
  );
}

/**
 * Computes the four quick-stat values for the dashboard.
 * today is a parameter so this function is testable with a fixed date.
 * Returns null when there are no transactions.
 */
export function computeQuickStats(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  year: number,
  month: number,
  dailySpend: DailySpend[],
  today: Date
): QuickStats | null {
  if (transactions.length === 0) return null;

  const { income: totalIncome, spend: totalSpend } = computeMonthTotals(
    transactions,
    catMap
  );

  const daysInMonth = new Date(year, month, 0).getDate();
  const isCurrentMonth =
    year === today.getFullYear() && month === today.getMonth() + 1;
  const daysElapsed = isCurrentMonth ? today.getDate() : daysInMonth;
  const avgSpendPerDay = daysElapsed > 0 ? totalSpend / daysElapsed : 0;

  // Peak day is based on non-recurring spend only (d.amount) to avoid rent/subscription distortion
  const peak = dailySpend.reduce(
    (max, d) => (d.amount > max.amount ? d : max),
    { date: "", amount: 0, recurring: 0 }
  );

  return {
    totalSpend,
    totalIncome,
    avgSpendPerDay,
    peakDay: peak.date,
    peakAmount: peak.amount,
  };
}

/** Most recent non-pending transactions, newest first. */
export function getRecentTransactions(
  transactions: Transaction[],
  limit = 6
): Transaction[] {
  return transactions
    .filter((tx) => !tx.is_pending)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

export type MonthTotals = { income: number; spend: number };

/** Income and net spending totals for a month's transactions. */
export function computeMonthTotals(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
): MonthTotals {
  let income = 0;
  let spend = 0;
  for (const tx of transactions) {
    const kind = classifyCashFlowTransaction(tx, catMap);
    if (kind === "income") income -= tx.to_base;
    if (kind === "spending") spend += tx.to_base;
  }
  return { income, spend };
}
