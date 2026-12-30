"use client";

import { useEffect, useMemo, useState } from "react";
import {
  getTransactionsForMonth,
  type RecurringItem,
  type Transaction,
} from "@/lib/lunchmoney/client";
import {
  computeCategoryTotals,
  computeDailySpend,
  computeMerchantTotals,
  computeMonthTotals,
  computeMoMDeltas,
  computeQuickStats,
  countUncategorized,
  getPeakDayTxs,
  getRecentTransactions,
  getSortedIncomeTxs,
  getSortedSpendTxs,
  type CategoryTotal,
  type MerchantTotal,
  type MonthTotals,
  type MoMDelta,
  type QuickStats,
} from "@/lib/lunchmoney/analytics";
import { type CategoryInfo } from "@/lib/lunchmoney/categories";
import { computeNetWorth, type NetWorth } from "@/lib/accounts/normalize";
import {
  computeNetWorthHistory,
  trailingMonths,
  type NetWorthPoint,
} from "@/lib/lunchmoney/net-worth-history";
import { useAppData } from "@/hooks/use-app-data";
import { useBalanceHistory } from "@/hooks/use-balance-history";
import {
  formatMonthKey,
  MONTH_NAMES,
  monthKeyOf,
  prevMonthOf,
} from "@/lib/date-utils";

/** How much of the net worth curve the hero shows. */
const NET_WORTH_MONTHS = 12;
const EMPTY_TRANSACTIONS: Transaction[] = [];

export type CashFlowMonthPoint = {
  monthKey: string;
  label: string;
  fullLabel: string;
  income: number;
  spend: number;
  net: number;
  isSelected: boolean;
};

export type DashboardData = {
  // Raw data
  transactions: Transaction[];
  previousTransactions: Transaction[];
  categoryMap: Map<number, CategoryInfo>;
  primaryCurrency: string;
  recurringItems: RecurringItem[];
  /** null until the accounts request resolves — it loads after the main render. */
  netWorth: NetWorth | null;
  /** Month-end net worth for the year ending at the selected month. */
  netWorthHistory: NetWorthPoint[];
  /** True while the balance history request is still out. */
  netWorthHistoryLoading: boolean;
  netWorthHistoryError: string | null;
  /** True only when there's nothing to show yet. A month change keeps the previous month on screen instead of flashing skeletons. */
  loading: boolean;
  /** True while a month change is in flight over already-rendered content. */
  refreshing: boolean;
  comparisonLoading: boolean;
  comparisonUnavailable: boolean;
  error: string | null;
  retry: () => void;

  // Derived / computed values
  categoryTotals: CategoryTotal[];
  momDeltas: Map<number, MoMDelta>;
  merchantTotals: MerchantTotal[];
  prevMonthTotals: MonthTotals;
  /** 3-month cash flow series ending at (and including) the selected month, oldest first. */
  cashFlowHistory: CashFlowMonthPoint[];
  cashFlowHistoryLoading: boolean;
  recentTransactions: Transaction[];
  uncategorizedCount: number;
  quickStats: QuickStats | null;
  incomePanelTxs: Transaction[];
  sortedSpendTxs: Transaction[];
  peakDayPanelTxs: Transaction[];
  maxCatSpend: number;
};

export function useDashboardData(
  session: string | null,
  year: number,
  month: number
): DashboardData {
  /** One Date for the hook's lifetime — a fresh one each render would churn
   * every memo keyed on it. */
  const now = useMemo(() => new Date(), []);

  const [currentResult, setCurrentResult] = useState<{
    key: string;
    transactions: Transaction[];
  } | null>(null);
  const [previousResult, setPreviousResult] = useState<{
    key: string;
    transactions: Transaction[];
  } | null>(null);
  const [twoMonthsAgoResult, setTwoMonthsAgoResult] = useState<{
    key: string;
    transactions: Transaction[];
  } | null>(null);
  const [comparisonFailedKey, setComparisonFailedKey] = useState<string | null>(
    null
  );
  const [twoMonthsAgoFailedKey, setTwoMonthsAgoFailedKey] = useState<
    string | null
  >(null);
  const { history: balanceHistory, error: netWorthHistoryError } =
    useBalanceHistory(session);
  const {
    accounts,
    primaryCurrency,
    categoryMap,
    recurringItems,
    loading: appLoading,
  } = useAppData();
  /** Results and failures are tagged so a month change never displays old data. */
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<{
    month: string;
    message: string;
  } | null>(null);

  const monthKey = session ? `${session}:${year}-${month}` : `${year}-${month}`;
  const previous = prevMonthOf(year, month);
  const previousKey = session
    ? `${session}:${previous.year}-${previous.month}`
    : `${previous.year}-${previous.month}`;
  const twoMonthsAgo = prevMonthOf(previous.year, previous.month);
  const twoMonthsAgoKey = session
    ? `${session}:${twoMonthsAgo.year}-${twoMonthsAgo.month}`
    : `${twoMonthsAgo.year}-${twoMonthsAgo.month}`;

  const transactions =
    currentResult?.key === monthKey
      ? currentResult.transactions
      : EMPTY_TRANSACTIONS;
  const prevTransactions =
    previousResult?.key === previousKey
      ? previousResult.transactions
      : EMPTY_TRANSACTIONS;
  const twoMonthsAgoTransactions =
    twoMonthsAgoResult?.key === twoMonthsAgoKey
      ? twoMonthsAgoResult.transactions
      : EMPTY_TRANSACTIONS;

  const comparisonReady = previousResult?.key === previousKey;
  const comparisonUnavailable =
    !comparisonReady && comparisonFailedKey === previousKey;
  const comparisonLoading = !comparisonReady && !comparisonUnavailable;
  const twoMonthsAgoReady = twoMonthsAgoResult?.key === twoMonthsAgoKey;
  const twoMonthsAgoUnavailable =
    !twoMonthsAgoReady && twoMonthsAgoFailedKey === twoMonthsAgoKey;
  const cashFlowHistoryLoading =
    comparisonLoading || (!twoMonthsAgoReady && !twoMonthsAgoUnavailable);

  const isLoading =
    session !== null &&
    currentResult?.key !== monthKey &&
    failure?.month !== monthKey;
  const error = failure?.month === monthKey ? failure.message : null;

  // Re-fetch all transaction data whenever the auth state or selected month changes
  useEffect(() => {
    if (!session) return;

    let cancelled = false;

    getTransactionsForMonth(year, month)
      .then((result) => {
        if (cancelled) return;
        setFailure(null);
        setCurrentResult({ key: monthKey, transactions: result.transactions });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setFailure({
          month: monthKey,
          message: err instanceof Error ? err.message : "Something went wrong",
        });
      });

    // Comparisons and prior cash flow months never block the current month.
    // The key prevents a prior fetch from being paired with a newly selected month.
    getTransactionsForMonth(previous.year, previous.month)
      .then((result) => {
        if (!cancelled) {
          setPreviousResult({
            key: previousKey,
            transactions: result.transactions,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setComparisonFailedKey(previousKey);
      });

    getTransactionsForMonth(twoMonthsAgo.year, twoMonthsAgo.month)
      .then((result) => {
        if (!cancelled) {
          setTwoMonthsAgoResult({
            key: twoMonthsAgoKey,
            transactions: result.transactions,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setTwoMonthsAgoFailedKey(twoMonthsAgoKey);
      });

    return () => {
      cancelled = true;
    };
  }, [
    attempt,
    session,
    year,
    month,
    monthKey,
    previous.year,
    previous.month,
    previousKey,
    twoMonthsAgo.year,
    twoMonthsAgo.month,
    twoMonthsAgoKey,
  ]);

  // ── Derived data ────────────────────────────────────────────────────────────

  const categoryTotals = useMemo(
    () => computeCategoryTotals(transactions, categoryMap),
    [transactions, categoryMap]
  );

  const prevCategoryTotals = useMemo(
    () => computeCategoryTotals(prevTransactions, categoryMap, 50),
    [prevTransactions, categoryMap]
  );

  const momDeltas = useMemo(
    () =>
      !comparisonReady
        ? new Map<number, MoMDelta>()
        : computeMoMDeltas(categoryTotals, prevCategoryTotals),
    [categoryTotals, prevCategoryTotals, comparisonReady]
  );

  const merchantTotals = useMemo(
    () => computeMerchantTotals(transactions, categoryMap, 8),
    [transactions, categoryMap]
  );

  const dailySpend = useMemo(
    () => computeDailySpend(transactions, categoryMap, year, month),
    [transactions, categoryMap, year, month]
  );

  /**
   * null only while the request is out, so the hero can hold its shape. Keyed
   * on the request rather than on `accounts.length`, or someone with no
   * accounts at all would sit under a loading skeleton forever.
   */
  const netWorth = useMemo(
    () => (appLoading ? null : computeNetWorth(accounts)),
    [accounts, appLoading]
  );

  const netWorthHistory = useMemo(
    () =>
      balanceHistory
        ? trailingMonths(
            computeNetWorthHistory(balanceHistory, accounts),
            monthKeyOf(year, month),
            NET_WORTH_MONTHS
          )
        : [],
    [balanceHistory, accounts, year, month]
  );

  /** Current and prior 2 months' income and spend for the 3-month cash flow chart. */
  const currentMonthTotals = useMemo(
    () => computeMonthTotals(transactions, categoryMap),
    [transactions, categoryMap]
  );

  const prevMonthTotals = useMemo(
    () => computeMonthTotals(prevTransactions, categoryMap),
    [prevTransactions, categoryMap]
  );

  const twoMonthsAgoTotals = useMemo(
    () => computeMonthTotals(twoMonthsAgoTransactions, categoryMap),
    [twoMonthsAgoTransactions, categoryMap]
  );

  const cashFlowHistory = useMemo<CashFlowMonthPoint[]>(() => {
    const entries: {
      period: { year: number; month: number };
      totals: MonthTotals;
      isSelected: boolean;
    }[] = [
      { period: twoMonthsAgo, totals: twoMonthsAgoTotals, isSelected: false },
      { period: previous, totals: prevMonthTotals, isSelected: false },
      {
        period: { year, month },
        totals: currentMonthTotals,
        isSelected: true,
      },
    ];

    return entries
      .filter((_, i) =>
        i === 0 ? twoMonthsAgoReady : i === 1 ? comparisonReady : true
      )
      .map(({ period, totals, isSelected }) => {
        const key = monthKeyOf(period.year, period.month);
        return {
          monthKey: key,
          label: MONTH_NAMES[period.month - 1].slice(0, 3),
          fullLabel: formatMonthKey(key),
          income: totals.income,
          spend: totals.spend,
          net: totals.income - totals.spend,
          isSelected,
        };
      });
  }, [
    twoMonthsAgo,
    twoMonthsAgoReady,
    comparisonReady,
    twoMonthsAgoTotals,
    previous,
    prevMonthTotals,
    year,
    month,
    currentMonthTotals,
  ]);

  const recentTransactions = useMemo(
    () => getRecentTransactions(transactions),
    [transactions]
  );

  const uncategorizedCount = useMemo(
    () => countUncategorized(transactions),
    [transactions]
  );

  const quickStats = useMemo(
    () =>
      computeQuickStats(
        transactions,
        categoryMap,
        year,
        month,
        dailySpend,
        now
      ),
    [transactions, categoryMap, year, month, dailySpend, now]
  );

  const incomePanelTxs = useMemo(
    () => getSortedIncomeTxs(transactions, categoryMap),
    [transactions, categoryMap]
  );

  const sortedSpendTxs = useMemo(
    () => getSortedSpendTxs(transactions, categoryMap),
    [transactions, categoryMap]
  );

  const peakDayPanelTxs = useMemo(
    () =>
      quickStats?.peakDay
        ? getPeakDayTxs(sortedSpendTxs, quickStats.peakDay)
        : [],
    [sortedSpendTxs, quickStats]
  );

  const maxCatSpend = categoryTotals[0]?.spend ?? 0;

  return {
    transactions,
    previousTransactions: prevTransactions,
    categoryMap,
    primaryCurrency,
    recurringItems,
    netWorth,
    netWorthHistory,
    netWorthHistoryError,
    netWorthHistoryLoading: session !== null && balanceHistory === null,
    loading: isLoading || appLoading,
    refreshing: isLoading && currentResult !== null,
    comparisonLoading,
    comparisonUnavailable,
    error,
    retry: () => {
      setFailure(null);
      setAttempt((previous) => previous + 1);
    },
    categoryTotals,
    momDeltas,
    merchantTotals,
    prevMonthTotals,
    cashFlowHistory,
    cashFlowHistoryLoading,
    recentTransactions,
    uncategorizedCount,
    quickStats,
    incomePanelTxs,
    sortedSpendTxs,
    peakDayPanelTxs,
    maxCatSpend,
  };
}
