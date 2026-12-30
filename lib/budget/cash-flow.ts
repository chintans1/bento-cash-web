import { monthKeyOf } from "@/lib/date-utils";
import type {
  AlignedSummaryResponse,
  Transaction,
} from "@/lib/lunchmoney/client";
import {
  classifyCashFlowTransaction,
  isPendingPurchase,
  type CategoryGroupEntry,
} from "@/lib/lunchmoney/analytics";
import {
  UNCATEGORIZED_ID,
  type CategoryInfo,
} from "@/lib/lunchmoney/categories";
import { monthlyBudgetCategories } from "@/lib/lunchmoney/monthly-budget";
import {
  calculatePaycheck,
  comparePaycheck,
  inferSalaryCategories,
  projectMonthlyPayroll,
  regularCheckIndex,
} from "./payroll";
import { paycheckNet, round, type SalaryPlan } from "./schema";

export function postedSpending(
  transactions: Transaction[],
  categories: Map<number, CategoryInfo>,
  paycheckCategoryId: number | null,
  through?: string,
  onPosted?: (tx: Transaction, id: number) => void,
  onPending?: (tx: Transaction, id: number) => void
) {
  let recordedPay = 0,
    postedIncome = 0;
  const payDates = new Set<string>();
  const pendingBills = new Set<number>();
  const pendingByCategory = new Map<number, number>();
  const spendingByCategory = new Map<number, number>();
  const uncategorized: Transaction[] = [];
  for (const tx of transactions) {
    if (
      tx.status === "delete_pending" ||
      tx.is_split_parent ||
      tx.group_parent_id != null ||
      (through && tx.date > through)
    )
      continue;
    const categoryId = tx.category_id ?? UNCATEGORIZED_ID;
    if (through && isPendingPurchase(tx, categories)) {
      onPending?.(tx, categoryId);
      if (tx.recurring_id != null) pendingBills.add(categoryId);
      pendingByCategory.set(
        categoryId,
        (pendingByCategory.get(categoryId) ?? 0) + tx.to_base
      );
      continue;
    }
    const kind = classifyCashFlowTransaction(tx, categories);
    if (kind === "income") {
      postedIncome -= tx.to_base;
      if (categoryId === paycheckCategoryId) {
        recordedPay -= tx.to_base;
        payDates.add(tx.date);
      }
      continue;
    }
    if (kind !== "spending" || categories.get(categoryId)?.is_income) continue;
    onPosted?.(tx, categoryId);
    if (categoryId === UNCATEGORIZED_ID) uncategorized.push(tx);
    spendingByCategory.set(
      categoryId,
      (spendingByCategory.get(categoryId) ?? 0) + tx.to_base
    );
  }

  return {
    postedIncome: round(postedIncome),
    recordedPay,
    payDates,
    spendingByCategory,
    pendingByCategory,
    pendingBills,
    uncategorized,
  };
}

function monthlyPayrollIncome(
  plan: SalaryPlan,
  year: number,
  month: number,
  {
    recordedPay,
    payDates,
  }: Pick<ReturnType<typeof postedSpending>, "recordedPay" | "payDates">,
  tracksPaychecks: boolean,
  through?: string
) {
  const { checks, priorChecks, payroll } = projectMonthlyPayroll(
    plan,
    year,
    month
  );
  const recorded = payDates.size > 0 ? round(recordedPay) : null;
  const monthPrefix = `${year}-${String(month).padStart(2, "0")}-`;
  const paycheckRecords = (plan.paychecks ?? [])
    .filter(
      ({ date }) =>
        date.startsWith(monthPrefix) && (!through || date <= through)
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const stubTotals = paycheckRecords.reduce(
    (sum, check) => ({
      net: sum.net + paycheckNet(check),
      gross: sum.gross + check.gross,
      investments: sum.investments + check.investments,
    }),
    { net: 0, gross: 0, investments: 0 }
  );
  // A stub can cover several bank deposits. Use its gross and investments
  // when the ledger has no deposits yet or the two sources reconcile.
  const usesPaycheckRecords =
    paycheckRecords.length > 0 &&
    (recorded === null || recorded === round(stubTotals.net));
  const postedPay = usesPaycheckRecords ? round(stubTotals.net) : recorded;
  const recordedChecks = Math.min(
    checks,
    usesPaycheckRecords ? paycheckRecords.length : payDates.size
  );
  // A deposit can cover part of a paycheck or contain multiple checks.
  const remainingTakeHome =
    through &&
    payroll.takeHome !== null &&
    (postedPay !== null || tracksPaychecks)
      ? round(Math.max(0, payroll.takeHome - (postedPay ?? 0)))
      : null;
  return {
    payroll,
    checks,
    priorChecks,
    postedPay,
    paycheckRecords,
    stubTotals,
    recordedChecks,
    usesPaycheckRecords,
    remainingTakeHome,
  };
}

export function forecastPayrollIncome(
  plan: SalaryPlan,
  year: number,
  month: number,
  incomeTransactions: Transaction[],
  categories: Map<number, CategoryInfo>,
  through: string
) {
  const id =
    plan.paycheckCategoryId ??
    inferSalaryCategories(categories).paycheckCategoryId;
  const category = id === null ? undefined : categories.get(id);
  const paycheckCategoryId =
    category?.is_income && !category.exclude_from_totals ? id : null;
  const deposits = postedSpending(
    incomeTransactions,
    categories,
    paycheckCategoryId,
    through
  );
  const { payroll, postedPay, remainingTakeHome } = monthlyPayrollIncome(
    plan,
    year,
    month,
    deposits,
    paycheckCategoryId !== null,
    through
  );
  return {
    expected: payroll.takeHome,
    received: postedPay ?? 0,
    remaining: remainingTakeHome,
  };
}

export function salaryCashFlow(
  plan: SalaryPlan,
  year: number,
  month: number,
  transactions: Transaction[],
  categories: Map<number, CategoryInfo>,
  budget?: AlignedSummaryResponse,
  asOf?: string,
  categoryGroups: CategoryGroupEntry[] = []
) {
  const monthKey = monthKeyOf(year, month);
  const currentMonth = asOf?.slice(0, 7);
  const through = monthKey === currentMonth ? asOf : undefined;
  const isFutureMonth = currentMonth !== undefined && monthKey > currentMonth;
  const deposits = postedSpending(
    transactions,
    categories,
    plan.paycheckCategoryId,
    through
  );
  const { spendingByCategory, pendingByCategory, uncategorized } = deposits;
  for (const id of pendingByCategory.keys()) {
    if (!spendingByCategory.has(id)) spendingByCategory.set(id, 0);
  }
  const {
    payroll,
    checks,
    priorChecks,
    postedPay,
    paycheckRecords,
    stubTotals,
    recordedChecks,
    usesPaycheckRecords,
    remainingTakeHome,
  } = monthlyPayrollIncome(
    plan,
    year,
    month,
    deposits,
    plan.paycheckCategoryId !== null,
    through
  );
  const budgetByCategory = new Map<
    number,
    { budgeted: number | null; recurring: number; remaining: number }
  >();
  for (const category of budget
    ? monthlyBudgetCategories(budget, categories)
    : []) {
    const { id, planned, isIncome, recurringExpected, recurringRemaining } =
      category;
    if (isIncome || id === plan.paycheckCategoryId) continue;
    const remaining = through ? recurringRemaining : 0;
    if (planned !== null || recurringExpected > 0 || remaining > 0) {
      budgetByCategory.set(id, {
        budgeted: planned,
        recurring: recurringExpected,
        remaining,
      });
      if (!spendingByCategory.has(id)) spendingByCategory.set(id, 0);
    }
  }
  type SpendingRow = {
    pending?: number;
    pendingBill?: boolean;
    id: number;
    label: string;
    amount: number;
    upcoming: number;
    planned: number | null;
  };
  const rowsById = new Map<number, SpendingRow>();
  for (const [id, net] of spendingByCategory) {
    const amount = round(net);
    const allocation = budgetByCategory.get(id);
    const pending = round(pendingByCategory.get(id) ?? 0);
    if (amount === 0 && !allocation && !pending) continue;
    rowsById.set(id, {
      ...(pending ? { pending } : {}),
      ...(deposits.pendingBills.has(id) ? { pendingBill: true } : {}),
      id,
      amount,
      upcoming: round(allocation?.remaining ?? 0),
      planned: allocation
        ? Math.max(allocation.budgeted ?? 0, allocation.recurring)
        : null,
      label:
        categories.get(id)?.name ??
        (id === UNCATEGORIZED_ID ? "Uncategorized" : "Unknown category"),
    });
  }
  const childrenByGroup = new Map<number, SpendingRow[]>();
  const childIds = new Set<number>();
  for (const { groupId, items } of categoryGroups) {
    if (groupId === null) continue;
    const children = items.flatMap(({ id }) => {
      childIds.add(id);
      const row = rowsById.get(id);
      return row ? [row] : [];
    });
    if (children.length > 0 || rowsById.has(groupId)) {
      childrenByGroup.set(groupId, children);
    }
  }

  let spending = 0;
  let plannedSpending = 0;
  let projectedSpending = 0;
  let recurring = 0;
  let recurringRemaining = 0;
  let unplannedSpending = 0;
  const unplannedIds = new Set<number>();
  function addUnplanned(row: SpendingRow) {
    if (row.id === UNCATEGORIZED_ID || row.amount <= 0) return;
    unplannedIds.add(row.id);
    unplannedSpending += row.amount;
  }
  const hasBudget = [...budgetByCategory.values()].some(
    ({ budgeted }) => budgeted !== null
  );
  const spendingCategories: (SpendingRow & { children?: SpendingRow[] })[] = [];
  const topLevelIds = new Set([...rowsById.keys(), ...childrenByGroup.keys()]);
  for (const id of topLevelIds) {
    if (childIds.has(id)) continue;
    const row = rowsById.get(id);
    const children = childrenByGroup.get(id);
    const allocation = budgetByCategory.get(id);
    let amount = row?.amount ?? 0;
    let pending = row?.pending ?? 0;
    let pendingBill = row?.pendingBill;
    let planned = row?.planned ?? null;
    let expected = allocation?.recurring ?? 0;
    let remaining = allocation?.remaining ?? 0;
    let projected = amount + remaining;

    if (children) {
      let childrenPlanned: number | null = null;
      let childrenExpected = 0;
      let childrenRemaining = 0;
      let childrenProjected = 0;
      for (const child of children) {
        const childBudget = budgetByCategory.get(child.id);
        const childRemaining = childBudget?.remaining ?? 0;
        amount += child.amount;
        pending += child.pending ?? 0;
        pendingBill ||= child.pendingBill;
        if (child.planned !== null)
          childrenPlanned = (childrenPlanned ?? 0) + child.planned;
        else if (allocation?.budgeted == null) addUnplanned(child);
        childrenExpected += childBudget?.recurring ?? 0;
        childrenRemaining += childRemaining;
        const childProjected = child.amount + childRemaining;
        childrenProjected +=
          child.planned === null
            ? childProjected
            : Math.max(child.planned, childProjected);
      }
      // Lunch Money group amounts cover the children. Child totals also
      // provide a floor when the group has no budget or its allocation is lower.
      if (childrenPlanned !== null)
        planned = Math.max(planned ?? 0, childrenPlanned);
      expected = Math.max(expected, childrenExpected);
      remaining = Math.max(remaining, childrenRemaining);
      projected = amount + remaining;
      if (allocation?.budgeted == null) {
        projected = Math.max(projected, (row?.amount ?? 0) + childrenProjected);
      }
    }
    if (row?.planned == null && (!children || allocation?.budgeted == null)) {
      if (row) addUnplanned(row);
    }
    spending += amount;
    plannedSpending += planned ?? 0;
    projectedSpending +=
      planned === null ? projected : Math.max(planned, projected);
    recurring += expected;
    recurringRemaining += remaining;
    spendingCategories.push({
      ...(pending ? { pending: round(pending) } : {}),
      ...(pendingBill ? { pendingBill: true } : {}),
      id,
      upcoming: round(remaining),
      amount: round(amount),
      planned: planned === null ? null : round(planned),
      label: row?.label ?? categories.get(id)?.name ?? "Category group",
      children,
    });
  }
  spendingCategories.sort(
    (a, b) =>
      Math.max(b.amount, b.planned ?? 0) - Math.max(a.amount, a.planned ?? 0)
  );
  // Rent is often paid before the second paycheck. Only closed months
  // have a full month of posted income to compare against.
  const monthlyTakeHome =
    through || isFutureMonth ? payroll.takeHome : postedPay;
  const rentRow =
    plan.rentCategoryId === null
      ? undefined
      : rowsById.get(plan.rentCategoryId);
  const rent = isFutureMonth
    ? (rentRow?.planned ?? null)
    : Math.max(0, rentRow?.amount ?? 0);
  const postedCash = postedPay === null ? null : round(postedPay - spending);
  const recordedInvestment = usesPaycheckRecords
    ? round(stubTotals.investments)
    : round(payroll.perCheckInvestment * recordedChecks);
  const recordedGross = usesPaycheckRecords
    ? round(stubTotals.gross)
    : checks > 0
      ? round((payroll.gross / checks) * recordedChecks)
      : 0;
  const actualSavings =
    postedCash === null ? null : round(postedCash + recordedInvestment);
  const plannedCash =
    hasBudget && payroll.takeHome !== null
      ? round(payroll.takeHome - plannedSpending)
      : null;
  const plannedSavings =
    plannedCash === null ? null : round(plannedCash + payroll.invested);
  return {
    ...payroll,
    checks,
    employerMatch: round(plan.employerMatchPerPaycheck * checks),
    postedIncome: deposits.postedIncome,
    spending: round(spending),
    rent,
    isFutureMonth,
    plannedSpending: hasBudget ? round(plannedSpending) : null,
    recurring: round(recurring),
    recurringRemaining: round(recurringRemaining),
    unplannedSpending: round(unplannedSpending),
    postedCash,
    plannedCash,
    actualSavings,
    plannedSavings,
    remainingTakeHome,
    remainingSpending: round(projectedSpending - spending),
    projectedCash:
      hasBudget && remainingTakeHome !== null
        ? round((postedPay ?? 0) + remainingTakeHome - projectedSpending)
        : null,
    recordedInvestment,
    spendingCategories,
    uncategorized,
    unplannedIds,
    actualSavingsRate:
      actualSavings !== null && recordedGross > 0
        ? actualSavings / recordedGross
        : null,
    plannedSavingsRate:
      plannedSavings !== null && payroll.gross > 0
        ? plannedSavings / payroll.gross
        : null,
    rentToTakeHome:
      plan.rentCategoryId !== null &&
      rent !== null &&
      monthlyTakeHome !== null &&
      monthlyTakeHome > 0
        ? rent / monthlyTakeHome
        : null,
    recordedPay: postedPay,
    paycheckRecords,
    paycheckComparisons: paycheckRecords.map((check) =>
      checks > 0
        ? comparePaycheck(
            check,
            calculatePaycheck(
              plan,
              year,
              priorChecks + regularCheckIndex(plan, check.date, checks)
            )
          )
        : null
    ),
    usesPaycheckRecords,
    cashAfterBills:
      postedCash !== null && through && budget
        ? round(postedCash - recurringRemaining)
        : null,
  };
}
