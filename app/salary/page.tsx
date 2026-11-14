"use client";

import { Suspense, useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { MonthSelector } from "@/components/dashboard/month-selector";
import { PayrollForm } from "@/components/salary/payroll-form";
import { SalaryFlow } from "@/components/salary/salary-flow";
import { buildCategoryOptions } from "@/components/transactions/category-picker";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageTitle } from "@/components/ui/page-title";
import { PageSidebarLayout } from "@/components/ui/page-sidebar-layout";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useMonthNavigation } from "@/hooks/use-month-navigation";
import { useMonthTransactions } from "@/hooks/use-month-transactions";
import { useSalaryBudget } from "@/hooks/use-salary-budget";
import { useSalaryPlan } from "@/hooks/use-salary-plan";
import {
  inferSalaryCategories,
  projectAnnualPayroll,
  salaryCashFlow,
} from "@/lib/salary-cash-flow";
import { monthKeyOf } from "@/lib/date-utils";

function SalaryPage() {
  const { hasDataSource, dataScopeKey, activeConnection, isDemo } = useAuth();
  if (!hasDataSource) return <ConnectionPrompt />;
  return (
    <SalaryWorkspace
      key={dataScopeKey}
      connectionId={activeConnection?.id ?? null}
      isDemo={isDemo}
      scope={dataScopeKey}
    />
  );
}

function SalaryWorkspace({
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
  } = useAppData();
  const month = useMonthNavigation();
  const { plan, loadError, retry, save } = useSalaryPlan(connectionId, isDemo);
  const [editing, setEditing] = useState(false);
  const [ledgerAttempt, setLedgerAttempt] = useState(0);
  const configured = !!plan && plan.annualSalary > 0;
  const ledger = useMonthTransactions(
    month.year,
    month.month,
    configured && scope !== null ? JSON.stringify([scope, ledgerAttempt]) : null
  );
  const budget = useSalaryBudget(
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
  const waiting = !plan || loading || ledger.loading || month.pending;
  const monthKey = monthKeyOf(month.year, month.month);
  const now = new Date();
  const todayKey = monthKeyOf(now.getFullYear(), now.getMonth() + 1);
  const through =
    monthKey === todayKey
      ? `${todayKey}-${String(now.getDate()).padStart(2, "0")}`
      : undefined;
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
            through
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
      through,
    ]
  );
  const annual = useMemo(
    () => plan && projectAnnualPayroll(plan, month.year),
    [plan, month.year]
  );

  return (
    <div>
      <header className="mb-page-gap grid grid-cols-2 items-center gap-3 sm:flex sm:justify-between">
        <PageTitle>Salary</PageTitle>
        {configured && !editing && (
          <>
            <MonthSelector
              {...month}
              className="col-span-2 row-start-2 mb-0 justify-start sm:order-1 sm:ml-auto"
              refreshing={waiting}
            />
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="col-start-2 row-start-1 justify-self-end sm:order-2"
              onClick={() => setEditing(true)}
            >
              <Pencil aria-hidden="true" /> Edit payroll
            </Button>
          </>
        )}
      </header>
      {loadError ? (
        <Card>
          <CardContent className="space-y-3">
            <p role="alert">Couldn’t load your salary plan.</p>
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : plan && editing ? (
        <PayrollForm
          plan={configured ? plan : { ...plan, ...suggestedCategories }}
          currency={primaryCurrency}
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
        <PageSidebarLayout aria-label="Loading salary" role="status">
          <Skeleton className="h-72 rounded-4xl" />
          <Skeleton className="h-48 rounded-4xl" />
        </PageSidebarLayout>
      ) : !configured ? (
        <Card>
          <CardHeader>
            <CardTitle>Set up your paycheck</CardTitle>
            <CardDescription>
              Add your salary and pay schedule to compare take-home pay with
              budgeted and posted spending.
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
              <p role="alert" className="mt-3 text-bento-negative">
                Couldn’t load your Lunch Money categories.
              </p>
            )}
          </CardContent>
        </Card>
      ) : flow && annual ? (
        <SalaryFlow
          key={monthKey}
          flow={flow}
          currency={primaryCurrency}
          cashSavingsTarget={plan.cashSavingsTarget}
          rentSelected={plan.rentCategoryId !== null}
          paycheckCategorySelected={plan.paycheckCategoryId !== null}
          editPayroll={() => setEditing(true)}
          monthKey={monthKey}
          year={month.year}
          annual={annual}
          automaticTax={!!plan.usWithholding}
          budgetLoading={budget.loading}
          budgetError={budget.error}
          budgetAligned={budget.summary?.aligned}
          retryBudget={budget.retry}
          isCurrentMonth={!!through}
        />
      ) : (
        <Card>
          <CardContent className="space-y-3">
            <p role="alert">
              {error
                ? "Couldn’t load Lunch Money categories."
                : "Couldn’t load transactions for this month."}
            </p>
            {!error && (
              <Button
                variant="secondary"
                onClick={() => setLedgerAttempt((value) => value + 1)}
              >
                Retry transactions
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function SalaryPageWrapper() {
  return (
    <Suspense fallback={<Skeleton className="h-48 rounded-4xl" />}>
      <SalaryPage />
    </Suspense>
  );
}
