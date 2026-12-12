/**
 * Pure analytics over already-fetched transactions. No API calls here.
 *
 * Every figure is summed in `to_base` — the transaction's amount converted to
 * the user's primary currency — not the raw `amount` string, which is in the
 * transaction's own currency. Adding those raw would quietly mix currencies
 * for anyone with a foreign account, and `to_base` is already a number, so the
 * sign convention (positive = expense, negative = income) survives without a
 * parse at every call site. It is the same basis `net-worth-history.ts` and
 * `account-utils.ts` sum on.
 */
import { prevMonthOf } from "../date-utils";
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

/** Filters to non-pending expense transactions: to_base > 0 and not is_pending. */
export function filterExpenses(transactions: Transaction[]): Transaction[] {
  return transactions.filter((tx) => tx.to_base > 0 && !tx.is_pending);
}

/**
 * Filters to expense transactions that should count toward totals — positive
 * amount, not pending, and not in an exclude_from_totals category (e.g.
 * Transfers).
 *
 * Pending transactions are excluded to match `filterIncomeTxs` and
 * `countUncategorized`. They used to be counted here, which inflated every
 * spend figure — totals, category and merchant breakdowns, the charts — while
 * the category drill-down (via `filterExpenses`) left them out, so the numbers
 * didn't reconcile.
 */
export function filterSpendTransactions(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
): Transaction[] {
  return transactions.filter((tx) => {
    if (tx.to_base <= 0 || tx.is_pending) {
      return false;
    }

    if (tx.category_id != null) {
      const cat = catMap.get(tx.category_id);
      if (cat?.exclude_from_totals) {
        return false;
      }
    }
    return true;
  });
}

function groupAmountsByCategory(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  limit: number
) {
  const map = new Map<
    number,
    { id: number; name: string; amount: number; txCount: number }
  >();
  for (const tx of transactions) {
    const catId = tx.category_id ?? UNCATEGORIZED_ID;
    const total = map.get(catId) ?? {
      id: catId,
      name: catMap.get(catId)?.name ?? UNCATEGORIZED.name,
      amount: 0,
      txCount: 0,
    };
    total.amount += Math.abs(tx.to_base);
    total.txCount++;
    map.set(catId, total);
  }
  return Array.from(map.values())
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
}

/** Groups filtered spend by category, ranked by amount. */
export function computeCategoryTotals(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  limit = 10
): CategoryTotal[] {
  return groupAmountsByCategory(
    filterSpendTransactions(transactions, catMap),
    catMap,
    limit
  ).map(({ amount, ...category }) => ({ ...category, spend: amount }));
}

/** Totals for the Transactions summary, with credits offsetting spending within their category. */
export function computeTransactionSummary(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  through?: string
) {
  const byCategory = new Map<
    number,
    {
      name: string;
      netSpending: boolean;
      debits: number;
      credits: number;
      debitCount: number;
      creditCount: number;
    }
  >();
  for (const tx of transactions) {
    if (through && tx.date > through) continue;
    if (tx.is_pending || !Number.isFinite(tx.to_base) || tx.to_base === 0)
      continue;
    const id = tx.category_id ?? UNCATEGORIZED_ID;
    const category = catMap.get(id);
    if (category?.exclude_from_totals) continue;
    let total = byCategory.get(id);
    if (!total) {
      total = {
        name: category?.name ?? UNCATEGORIZED.name,
        // Without a known spending category, keep classifying each entry by sign.
        netSpending: id !== UNCATEGORIZED_ID && category?.is_income === false,
        debits: 0,
        credits: 0,
        debitCount: 0,
        creditCount: 0,
      };
      byCategory.set(id, total);
    }
    if (tx.to_base > 0) {
      total.debits += tx.to_base;
      total.debitCount++;
    } else {
      total.credits -= tx.to_base;
      total.creditCount++;
    }
  }

  const spendingCategories: CategoryAmount[] = [];
  const incomeCategories: CategoryAmount[] = [];
  let spend = 0;
  let income = 0;
  for (const [
    id,
    { name, netSpending, debits, credits, debitCount, creditCount },
  ] of byCategory) {
    const net = debits - credits;
    // Ignore floating point residue when the debits and credits cancel out.
    const netAmount =
      Math.abs(net) <= Number.EPSILON * Math.max(debits, credits) ? 0 : net;
    const categorySpend = netSpending ? Math.max(0, netAmount) : debits;
    const categoryIncome = netSpending ? Math.max(0, -netAmount) : credits;
    if (categorySpend > 0) {
      spend += categorySpend;
      spendingCategories.push({
        id,
        name,
        amount: categorySpend,
        txCount: netSpending ? debitCount + creditCount : debitCount,
      });
    }
    if (categoryIncome > 0) {
      income += categoryIncome;
      incomeCategories.push({
        id,
        name,
        amount: categoryIncome,
        txCount: netSpending ? debitCount + creditCount : creditCount,
      });
    }
  }
  spendingCategories.sort((a, b) => b.amount - a.amount);
  incomeCategories.sort((a, b) => b.amount - a.amount);
  return { income, spend, incomeCategories, spendingCategories };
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

/** Mirrors computeAverageMonthlySpend but sums income (negative-amount) transactions. */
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

/**
 * Estimates monthly investable surplus from N months of transaction history.
 * Returns the average of (income − spend) per month across the window, floored at 0.
 * monthlyHistories must be ordered oldest-to-newest; windowMonths slices from the end.
 */
export function estimateMonthlyContrib(
  monthlyHistories: Transaction[][],
  catMap: Map<number, CategoryInfo>,
  windowMonths: number
): number {
  const slice = monthlyHistories.slice(-windowMonths);
  if (slice.length === 0) return 0;
  const surpluses = slice.map((txs) => {
    const income = filterIncomeTxs(txs, catMap).reduce(
      (sum, tx) => sum + Math.abs(tx.to_base),
      0
    );
    const spend = filterSpendTransactions(txs, catMap).reduce(
      (sum, tx) => sum + tx.to_base,
      0
    );
    return Math.max(0, income - spend);
  });
  return surpluses.reduce((a, b) => a + b, 0) / surpluses.length;
}

/** Given a category id (UNCATEGORIZED_ID for uncategorized), returns up to 5 expense transactions sorted by amount descending. */
export function getTransactionsForCategory(
  transactions: Transaction[],
  categoryId: number
): Transaction[] {
  return filterExpenses(transactions)
    .filter((tx) =>
      categoryId === UNCATEGORIZED_ID
        ? tx.category_id == null
        : tx.category_id === categoryId
    )
    .sort((a, b) => b.to_base - a.to_base)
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

/**
 * Filters to income transactions: negative amount, not pending, and not in an
 * exclude_from_totals category. Mirrors filterSpendTransactions for consistency.
 */
export function filterIncomeTxs(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
): Transaction[] {
  return transactions.filter((tx) => {
    if (tx.to_base >= 0 || tx.is_pending) return false;
    if (tx.category_id != null) {
      const cat = catMap.get(tx.category_id);
      if (cat?.exclude_from_totals) return false;
    }
    return true;
  });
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

/** Filters sortedSpendTxs to only those on the given date. */
export function getPeakDayTxs(
  sortedSpendTxs: Transaction[],
  peakDay: string
): Transaction[] {
  return sortedSpendTxs.filter((tx) => tx.date === peakDay);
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

// ── Trend series ─────────────────────────────────────────────────────────────

export type CumulativeSpendPoint = {
  day: number;
  /** First day represented by this three-day window. */
  windowStart: number;
  /** Cumulative non-recurring spend in the selected month. */
  currentFlexible: number | null;
  /** Cumulative recurring spend in the selected month. */
  currentRecurring: number | null;
  /** Cumulative total spend in the selected month. */
  currentTotal: number | null;
  /** Cumulative non-recurring spend in the previous month. */
  previousFlexible: number | null;
  /** Cumulative recurring spend in the previous month. */
  previousRecurring: number | null;
  /** Cumulative total spend in the previous month. */
  previousTotal: number | null;
};

/**
 * Three-day cumulative spend windows for the selected month against the
 * previous one. Grouping days 1–3, 4–6, and so on absorbs small posting-date
 * differences while retaining the exact cumulative value at every boundary.
 * Both series stop at the selected month's elapsed day so future spending from
 * the previous month cannot flatten the period being compared. A partial
 * current window is included so the headline still reconciles through today.
 */
export function computeCumulativeSpendComparison(
  transactions: Transaction[],
  prevTransactions: Transaction[],
  catMap: Map<number, CategoryInfo>,
  year: number,
  month: number,
  today: Date
): CumulativeSpendPoint[] {
  const prev = prevMonthOf(year, month);
  const daysInMonth = new Date(year, month, 0).getDate();
  const daysInPrevMonth = new Date(prev.year, prev.month, 0).getDate();

  const isCurrentMonth =
    year === today.getFullYear() && month === today.getMonth() + 1;
  const lastDayWithData = isCurrentMonth ? today.getDate() : daysInMonth;

  const dayTotals = (txs: Transaction[]) => {
    const totals = new Map<number, { flexible: number; recurring: number }>();
    for (const tx of filterSpendTransactions(txs, catMap)) {
      const day = parseInt(tx.date.slice(8, 10), 10);
      const value = totals.get(day) ?? { flexible: 0, recurring: 0 };
      if (tx.recurring_id != null) {
        value.recurring += tx.to_base;
      } else {
        value.flexible += tx.to_base;
      }
      totals.set(day, value);
    }
    return totals;
  };

  const currentTotals = dayTotals(transactions);
  const prevTotals = dayTotals(prevTransactions);
  const comparisonEndDay = Math.min(lastDayWithData, daysInMonth);
  const pointDays = new Set<number>();
  for (let day = 3; day <= comparisonEndDay; day += 3) pointDays.add(day);
  pointDays.add(comparisonEndDay);

  const points: CumulativeSpendPoint[] = [];
  let currentFlexible = 0;
  let currentRecurring = 0;
  let previousFlexible = 0;
  let previousRecurring = 0;
  for (let day = 1; day <= comparisonEndDay; day++) {
    const current = currentTotals.get(day);
    const previous = prevTotals.get(day);
    currentFlexible += current?.flexible ?? 0;
    currentRecurring += current?.recurring ?? 0;
    previousFlexible += previous?.flexible ?? 0;
    previousRecurring += previous?.recurring ?? 0;

    if (!pointDays.has(day)) continue;

    const hasCurrent = day <= Math.min(lastDayWithData, daysInMonth);
    const hasPrevious = day <= daysInPrevMonth;
    points.push({
      day,
      windowStart: Math.floor((day - 1) / 3) * 3 + 1,
      currentFlexible: hasCurrent ? currentFlexible : null,
      currentRecurring: hasCurrent ? currentRecurring : null,
      currentTotal: hasCurrent ? currentFlexible + currentRecurring : null,
      previousFlexible: hasPrevious ? previousFlexible : null,
      previousRecurring: hasPrevious ? previousRecurring : null,
      previousTotal: hasPrevious ? previousFlexible + previousRecurring : null,
    });
  }
  return points;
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

/** Income and spend totals for a month's transactions, both as positive numbers. */
export function computeMonthTotals(
  transactions: Transaction[],
  catMap: Map<number, CategoryInfo>
): MonthTotals {
  const income = filterIncomeTxs(transactions, catMap).reduce(
    (sum, tx) => sum + Math.abs(tx.to_base),
    0
  );
  const spend = filterSpendTransactions(transactions, catMap).reduce(
    (sum, tx) => sum + tx.to_base,
    0
  );
  return { income, spend };
}
