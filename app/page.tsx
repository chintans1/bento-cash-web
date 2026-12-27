"use client";

import { Suspense, useMemo } from "react";
import { format } from "date-fns";
import { monthKeyOf } from "@/lib/date-utils";
import { forecastPayrollIncome } from "@/lib/budget";
import { scheduledBills } from "@/lib/budget/scheduled-bills";
import { isReportableTransaction } from "@/lib/lunchmoney/report-comparisons";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useBudgetPlan } from "@/hooks/use-budget-plan";
import { useMonthlyBudget } from "@/hooks/use-budget-summary";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { useMonthNavigation } from "@/hooks/use-month-navigation";
import { MonthSelector } from "@/components/month-selector";
import { UncategorizedBanner } from "@/components/dashboard/uncategorized-banner";
import { NetWorthCard } from "@/components/dashboard/net-worth-card";
import { QuickStatsPanel } from "@/components/dashboard/quick-stats-panel";
import { NetCashFlowBar } from "@/components/dashboard/net-cash-flow-bar";
import { SpendingTrendCard } from "@/components/dashboard/spending-trend-card";
import { SpendByCategoryCard } from "@/components/dashboard/spend-by-category-card";
import { TopMerchantsCard } from "@/components/dashboard/top-merchants-card";
import { BudgetProgressCard } from "@/components/dashboard/budget-progress-card";
import { UpcomingBillsCard } from "@/components/dashboard/upcoming-bills-card";
import { RecentTransactionsCard } from "@/components/dashboard/recent-transactions-card";
import { Collapsible } from "@/components/collapsible";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state-card";

function HomePage() {
  const { hasDataSource, dataScopeKey, activeConnection, isDemo } = useAuth();
  const {
    retry: retryAppData,
    error: appError,
    catGroups,
    recurringItemsLoading,
    recurringItemsError,
  } = useAppData();
  const {
    year: selectedYear,
    month: selectedMonth,
    onPrev,
    onNext,
    onToday,
    pending,
  } = useMonthNavigation();

  const {
    transactions,
    previousTransactions,
    categoryMap,
    primaryCurrency,
    recurringItems,
    netWorth,
    netWorthHistory,
    netWorthHistoryLoading,
    netWorthHistoryError,
    loading,
    refreshing,
    comparisonLoading,
    comparisonUnavailable,
    error,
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
  } = useDashboardData(dataScopeKey, selectedYear, selectedMonth);

  const { monthlyBudget } = useMonthlyBudget(
    selectedYear,
    selectedMonth,
    dataScopeKey,
    categoryMap,
    catGroups
  );
  const monthKey = monthKeyOf(selectedYear, selectedMonth);
  const today = format(new Date(), "yyyy-MM-dd");
  const isCurrentMonth = today.startsWith(`${monthKey}-`);
  const { plan } = useBudgetPlan(
    activeConnection?.id ?? null,
    isDemo,
    hasDataSource && isCurrentMonth
  );
  const payrollIncome = useMemo(
    () =>
      !loading && !error && !appError && plan && plan.annualSalary > 0
        ? forecastPayrollIncome(
            plan,
            selectedYear,
            selectedMonth,
            incomePanelTxs,
            categoryMap,
            today
          )
        : null,
    [
      loading,
      error,
      appError,
      plan,
      selectedYear,
      selectedMonth,
      incomePanelTxs,
      categoryMap,
      today,
    ]
  );
  const upcomingBills = useMemo(
    () =>
      !isCurrentMonth ||
      loading ||
      error ||
      recurringItemsLoading ||
      recurringItemsError
        ? []
        : scheduledBills(recurringItems, transactions, null, today).filter(
            ({ date }) => date >= today
          ),
    [
      isCurrentMonth,
      loading,
      error,
      recurringItemsLoading,
      recurringItemsError,
      recurringItems,
      transactions,
      today,
    ]
  );
  const receivedIncome =
    loading || error || appError
      ? null
      : incomePanelTxs.reduce(
          (income, tx) =>
            tx.date <= today && isReportableTransaction(tx)
              ? income - tx.to_base
              : income,
          0
        );
  const transactionsHref = `/transactions?month=${monthKey}`;
  const budgetHref = `/budget?month=${monthKey}`;

  if (!hasDataSource) {
    return <ConnectionPrompt />;
  }

  return (
    <div>
      <PageHeader
        title="Overview"
        actions={
          <MonthSelector
            year={selectedYear}
            month={selectedMonth}
            onPrev={onPrev}
            onNext={onNext}
            onToday={onToday}
            refreshing={refreshing || pending}
          />
        }
      />

      {appError && (
        <ErrorState
          title="Couldn’t load your Lunch Money account"
          message={appError}
          onRetry={retryAppData}
          className="mb-page-gap"
        />
      )}

      <Collapsible open={!loading && uncategorizedCount > 0}>
        <UncategorizedBanner
          count={uncategorizedCount}
          href={`${transactionsHref}&category=-1`}
        />
      </Collapsible>

      <div className="mb-page-gap grid grid-cols-1 gap-page-gap @4xl/main:grid-cols-3">
        <div className="@4xl/main:col-span-2">
          <NetWorthCard
            netWorth={netWorth}
            history={netWorthHistory}
            historyLoading={netWorthHistoryLoading}
            historyError={netWorthHistoryError}
            year={selectedYear}
            month={selectedMonth}
            primaryCurrency={primaryCurrency}
          />
        </div>

        {loading ? (
          <Skeleton className="min-h-72 rounded-4xl" />
        ) : quickStats ? (
          <NetCashFlowBar
            income={quickStats.totalIncome}
            spend={quickStats.totalSpend}
            previous={prevMonthTotals}
            history={cashFlowHistory}
            historyLoading={cashFlowHistoryLoading}
            primaryCurrency={primaryCurrency}
          />
        ) : null}
      </div>

      {/*
        key={`${selectedYear}-${selectedMonth}`} causes React to fully unmount
        and remount QuickStatsPanel whenever the month changes. This resets the
        openPanel state inside it back to null automatically — no extra code
        needed in the parent.
      */}
      <QuickStatsPanel
        key={`${selectedYear}-${selectedMonth}`}
        quickStats={quickStats}
        primaryCurrency={primaryCurrency}
        incomePanelTxs={incomePanelTxs}
        sortedSpendTxs={sortedSpendTxs}
        peakDayPanelTxs={peakDayPanelTxs}
        categoryMap={categoryMap}
        selectedMonth={selectedMonth}
        loading={loading}
      />

      {/*
        Two explicit columns rather than one auto-flowing grid: the wide cards
        and the narrow ones have different heights, and letting the browser
        flow them into a single grid leaves gaps whenever a card is missing
        (no budgets configured, no recurring items).
      */}
      <div className="grid grid-cols-1 items-start gap-page-gap @max-4xl/main:reading-flow-grid-rows @4xl/main:grid-cols-3">
        <div className="flex flex-col gap-page-gap @4xl/main:col-span-2">
          <SpendingTrendCard
            transactions={transactions}
            previousTransactions={previousTransactions}
            categoryMap={categoryMap}
            year={selectedYear}
            month={selectedMonth}
            primaryCurrency={primaryCurrency}
            loading={loading}
            comparisonLoading={comparisonLoading}
            comparisonUnavailable={comparisonUnavailable}
            error={Boolean(error || appError)}
          />

          <SpendByCategoryCard
            transactionsHref={transactionsHref}
            categoryTotals={categoryTotals}
            momDeltas={momDeltas}
            maxCatSpend={maxCatSpend}
            categoryMap={categoryMap}
            primaryCurrency={primaryCurrency}
            transactions={transactions}
            loading={loading}
            error={error}
          />

          <TopMerchantsCard
            transactionsHref={transactionsHref}
            merchantTotals={merchantTotals}
            primaryCurrency={primaryCurrency}
            loading={loading}
          />
        </div>

        {/* In the single-column layout, bills join the main grid above spending. */}
        <div className="contents @4xl/main:flex @4xl/main:flex-col @4xl/main:gap-page-gap">
          {(monthlyBudget || payrollIncome?.expected != null) && (
            <BudgetProgressCard
              budget={monthlyBudget}
              receivedIncome={receivedIncome}
              payrollIncome={payrollIncome}
              receivedThrough={isCurrentMonth ? today : undefined}
              primaryCurrency={primaryCurrency}
              budgetHref={budgetHref}
            />
          )}

          {isCurrentMonth && (
            <UpcomingBillsCard
              className="@max-4xl/main:order-first"
              bills={upcomingBills}
              loading={loading || recurringItemsLoading}
              error={Boolean(error || recurringItemsError)}
              primaryCurrency={primaryCurrency}
            />
          )}

          <RecentTransactionsCard
            transactionsHref={transactionsHref}
            transactions={recentTransactions}
            categoryMap={categoryMap}
            recurringItems={recurringItems}
            primaryCurrency={primaryCurrency}
            loading={loading}
          />
        </div>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  return (
    <Suspense>
      <HomePage />
    </Suspense>
  );
}
