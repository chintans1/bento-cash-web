"use client";

import { Suspense, useMemo, useState } from "react";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { MonthSelector } from "@/components/month-selector";
import { PayrollForm } from "@/components/budget/payroll-form";
import { BudgetFlow } from "@/components/budget/budget-flow";
import { buildCategoryOptions } from "@/components/transactions/category-picker";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PageSidebarLayout } from "@/components/ui/page-sidebar-layout";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state-card";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useViewParams } from "@/hooks/use-view-params";
import { useMonthNavigation } from "@/hooks/use-month-navigation";
import { useMonthTransactions } from "@/hooks/use-month-transactions";
import { useBudgetSummary } from "@/hooks/use-budget-summary";
import { useBudgetPlan } from "@/hooks/use-budget-plan";
import {
  inferSalaryCategories,
  MAX_RECORDED_PAYCHECKS,
  type RecordedPaycheck,
  projectAnnualPayroll,
  salaryCashFlow,
} from "@/lib/budget";
import { monthKeyOf } from "@/lib/date-utils";
import {
  syncRecurringBudgets,
  updateMonthlyBudget,
} from "@/lib/lunchmoney/client";
import {
  monthlyBudgetAmount,
  monthlyBudgetOccurrence,
  previewBudgetAmount,
  recurringOnlyBudgetCandidates,
} from "@/lib/lunchmoney/monthly-budget";

function BudgetPageContent() {
  const { hasDataSource, dataScopeKey, activeConnection, isDemo } = useAuth();
  if (!hasDataSource) return <ConnectionPrompt />;
  return (
    <BudgetWorkspace
      key={dataScopeKey}
      connectionId={activeConnection?.id ?? null}
      isDemo={isDemo}
      scope={dataScopeKey}
    />
  );
}

function BudgetWorkspace({
  connectionId,
  isDemo,
  scope,
}: {
  connectionId: string | null;
  isDemo: boolean;
  scope: string | null;
}) {
  const {
    primaryCurrency,
    categoryMap,
    catGroups,
    recurringItems,
    loading,
    error,
    retry: retryAppData,
  } = useAppData();
  const month = useMonthNavigation();
  const { params, replace } = useViewParams();
  const { plan, loadError, retry, save } = useBudgetPlan(connectionId, isDemo);
  const [editing, setEditing] = useState(false);
  const [ledgerAttempt, setLedgerAttempt] = useState(0);
  const configured = !!plan && plan.annualSalary > 0;
  const ledger = useMonthTransactions(
    month.year,
    month.month,
    configured && scope !== null ? JSON.stringify([scope, ledgerAttempt]) : null
  );
  const budget = useBudgetSummary(
    month.year,
    month.month,
    configured ? scope : null
  );
  const categories = useMemo(
    () => buildCategoryOptions(catGroups),
    [catGroups]
  );
  const suggestedCategories = useMemo(
    () => inferSalaryCategories(categoryMap),
    [categoryMap]
  );
  const waiting = !plan || loading || ledger.loading;
  const monthKey = monthKeyOf(month.year, month.month);
  const now = new Date();
  const todayKey = monthKeyOf(now.getFullYear(), now.getMonth() + 1);
  const today = `${todayKey}-${String(now.getDate()).padStart(2, "0")}`;
  const isCurrentMonth = monthKey === todayKey;
  const referenceDate = isCurrentMonth
    ? today
    : `${monthKey}-${new Date(month.year, month.month, 0).getDate()}`;
  const flow = useMemo(
    () =>
      plan && configured && !waiting && !ledger.error && !error
        ? salaryCashFlow(
            plan,
            month.year,
            month.month,
            ledger.transactions,
            categoryMap,
            budget.summary,
            today,
            catGroups
          )
        : null,
    [
      plan,
      configured,
      waiting,
      ledger.error,
      ledger.transactions,
      error,
      month.year,
      month.month,
      categoryMap,
      budget.summary,
      today,
      catGroups,
    ]
  );
  const annual = useMemo(
    () => plan && projectAnnualPayroll(plan, month.year),
    [plan, month.year]
  );
  const budgetSummary = budget.summary;
  const { budgetAmounts, recurringCandidates } = useMemo(() => {
    const amounts = new Map<number, number | null>();
    if (!budgetSummary?.aligned) {
      return { budgetAmounts: amounts, recurringCandidates: [] };
    }
    const leafIds = new Set(categories.map(({ id }) => id));
    const primary = primaryCurrency.toLowerCase();
    for (const category of budgetSummary.categories) {
      const id = category.category_id;
      const info = categoryMap.get(id);
      if (
        id <= 0 ||
        !leafIds.has(id) ||
        !info ||
        info.is_income ||
        info.exclude_from_totals ||
        info.exclude_from_budget
      )
        continue;
      const occurrence = monthlyBudgetOccurrence(
        category,
        month.year,
        month.month
      );
      const occurrenceCurrency = occurrence?.budgeted_currency?.toLowerCase();
      if (
        occurrence &&
        (!occurrenceCurrency || occurrenceCurrency === primary)
      ) {
        amounts.set(id, monthlyBudgetAmount(category, occurrence));
      }
    }
    const candidates = recurringOnlyBudgetCandidates(
      budgetSummary,
      categoryMap,
      month.year,
      month.month,
      primaryCurrency,
      leafIds
    );
    return { budgetAmounts: amounts, recurringCandidates: candidates };
  }, [
    budgetSummary,
    categories,
    categoryMap,
    month.year,
    month.month,
    primaryCurrency,
  ]);
  const budgetCategories = useMemo(
    () => categories.filter(({ id }) => budgetAmounts.has(id)),
    [categories, budgetAmounts]
  );
  const paycheckCategoryId = plan?.paycheckCategoryId ?? null;
  const paycheckCategory = categories.find(
    ({ id }) => id === paycheckCategoryId
  );
  const paycheckInfo =
    paycheckCategoryId === null
      ? undefined
      : categoryMap.get(paycheckCategoryId);
  const incomeBudget = budgetSummary?.categories.find(
    ({ category_id }) => category_id === paycheckCategoryId
  );
  const incomePeriod = monthlyBudgetOccurrence(
    incomeBudget,
    month.year,
    month.month
  );
  const incomeBudgetAmount = monthlyBudgetAmount(incomeBudget, incomePeriod);
  const incomeBudgetCurrency = incomePeriod?.budgeted_currency?.toLowerCase();
  const plannedTakeHome = flow?.takeHome ?? null;
  const payrollBudgetSync =
    !budget.loading &&
    !budget.error &&
    budgetSummary?.aligned &&
    paycheckCategory &&
    paycheckInfo?.is_income &&
    !paycheckInfo.exclude_from_budget &&
    !paycheckInfo.exclude_from_totals &&
    incomePeriod &&
    (!incomeBudgetCurrency ||
      incomeBudgetCurrency === primaryCurrency.toLowerCase()) &&
    plannedTakeHome !== null &&
    plannedTakeHome > 0 &&
    plannedTakeHome !== incomeBudgetAmount
      ? {
          category: paycheckCategory.name,
          amount: plannedTakeHome,
          previousAmount: incomeBudgetAmount,
          sync: () =>
            updateMonthlyBudget({
              year: month.year,
              month: month.month,
              categoryId: paycheckCategory.id,
              amount: plannedTakeHome,
              kind: "payroll",
              previousAmount: incomeBudgetAmount,
            }),
        }
      : undefined;

  const recurringSyncTotal = recurringCandidates.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  return (
    <div>
      <PageHeader
        title="Budget"
        actions={
          configured && !editing ? (
            <MonthSelector {...month} refreshing={waiting || month.pending} />
          ) : undefined
        }
      />
      {loadError ? (
        <ErrorState title="Couldn’t load your salary plan" onRetry={retry} />
      ) : plan && editing ? (
        <PayrollForm
          plan={configured ? plan : { ...plan, ...suggestedCategories }}
          currency={primaryCurrency}
          year={month.year}
          month={month.month}
          referenceDate={referenceDate}
          categories={categories}
          categoryMap={categoryMap}
          recurringItems={recurringItems}
          onCancel={() => setEditing(false)}
          onSave={async (next) => {
            await save(next);
            setEditing(false);
          }}
        />
      ) : !plan || (configured && waiting && !error) ? (
        <PageSidebarLayout aria-label="Loading budget" role="status">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
        </PageSidebarLayout>
      ) : !configured ? (
        <Card>
          <CardHeader>
            <CardTitle>Paycheck</CardTitle>
            <CardDescription>
              Compare take-home pay with planned and actual spending.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              disabled={loading || !!error}
              onClick={() => setEditing(true)}
            >
              Set up paycheck
            </Button>
            {error && (
              <p role="alert" className="mt-3 text-negative">
                Couldn’t load your Lunch Money categories.
              </p>
            )}
          </CardContent>
        </Card>
      ) : flow && annual ? (
        <BudgetFlow
          onlyUnplanned={params.get("categories") === "unplanned"}
          onUnplannedChange={(value) =>
            replace({ categories: value ? "unplanned" : null })
          }
          key={monthKey}
          flow={flow}
          plan={plan}
          referenceDate={referenceDate}
          currency={primaryCurrency}
          cashSavingsTarget={plan.cashSavingsTarget}
          rentSelected={plan.rentCategoryId !== null}
          paycheckCategorySelected={plan.paycheckCategoryId !== null}
          editPayroll={() => setEditing(true)}
          savePaycheck={async (check: RecordedPaycheck) => {
            const paychecks = plan.paychecks ?? [];
            if (paychecks.length >= MAX_RECORDED_PAYCHECKS)
              throw new Error(
                "Remove an older paycheck in payroll settings before adding another."
              );
            await save({ ...plan, paychecks: [...paychecks, check] });
          }}
          monthKey={monthKey}
          year={month.year}
          annual={annual}
          automaticTax={!!plan.usWithholding}
          budgetLoading={budget.loading && !budget.summary}
          budgetError={budget.error}
          budgetAligned={budget.summary?.aligned}
          retryBudget={budget.retry}
          isCurrentMonth={isCurrentMonth}
          payrollBudgetSync={payrollBudgetSync}
          recurringSync={
            recurringCandidates.length > 0
              ? {
                  count: recurringCandidates.length,
                  total: recurringSyncTotal,
                  sync: async () => {
                    await syncRecurringBudgets({
                      year: month.year,
                      month: month.month,
                    });
                  },
                }
              : undefined
          }
          review={{ ledger, categories }}
          history={{ categoryMap, paycheckCategoryId: plan.paycheckCategoryId }}
          budgetEditor={
            budgetSummary && budgetAmounts.size > 0
              ? {
                  categories: budgetCategories,
                  amounts: budgetAmounts,
                  isDemo,
                  preview(categoryId, amount) {
                    const preview = salaryCashFlow(
                      plan,
                      month.year,
                      month.month,
                      ledger.transactions,
                      categoryMap,
                      previewBudgetAmount(budgetSummary, categoryId, amount),
                      today,
                      catGroups
                    );
                    return preview.projectedCash ?? preview.plannedCash;
                  },
                }
              : undefined
          }
        />
      ) : (
        <ErrorState
          title={
            error
              ? "Couldn’t load Lunch Money categories"
              : "Couldn’t load transactions for this month"
          }
          onRetry={
            error ? retryAppData : () => setLedgerAttempt((value) => value + 1)
          }
          retryLabel={error ? "Retry" : "Retry transactions"}
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditing(true)}
            >
              Edit payroll
            </Button>
          }
        />
      )}
    </div>
  );
}

export default function BudgetPage() {
  return (
    <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
      <BudgetPageContent />
    </Suspense>
  );
}
