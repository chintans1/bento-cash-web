import type {
  AlignedSummaryResponse,
  Transaction,
} from "@/lib/lunchmoney/client";
import type { CategoryGroupEntry } from "@/lib/lunchmoney/analytics";
import {
  UNCATEGORIZED_ID,
  type CategoryInfo,
} from "@/lib/lunchmoney/categories";
import {
  calculatePaycheck,
  checksBeforeMonth,
  comparePaycheck,
  paychecksInMonth,
  projectPayroll,
  regularCheckIndex,
} from "./payroll";
import { paycheckNet, round, type SalaryPlan } from "./schema";

export function postedSpending(
  transactions: Transaction[],
  categories: Map<number, CategoryInfo>,
  paycheckCategoryId: number | null,
  through?: string,
  onPosted?: (tx: Transaction, id: number) => void
) {
  let recordedPay = 0;
  const payDates = new Set<string>();
  const spendingByCategory = new Map<number, number>();
  const uncategorized: Transaction[] = [];
  for (const tx of transactions) {
    if (
      tx.is_pending ||
      tx.status === "delete_pending" ||
      tx.is_split_parent ||
      tx.group_parent_id != null ||
      (through && tx.date > through) ||
      !Number.isFinite(tx.to_base)
    )
      continue;
    if (
      paycheckCategoryId != null &&
      tx.category_id === paycheckCategoryId &&
      tx.to_base < 0
    ) {
      recordedPay -= tx.to_base;
      payDates.add(tx.date);
      continue;
    }
    const category =
      tx.category_id == null ? undefined : categories.get(tx.category_id);
    if (
      category?.exclude_from_totals ||
      category?.is_income ||
      (tx.to_base <= 0 && !category)
    )
      continue;
    const categoryId = tx.category_id ?? UNCATEGORIZED_ID;
    onPosted?.(tx, categoryId);
    if (categoryId === UNCATEGORIZED_ID) uncategorized.push(tx);
    spendingByCategory.set(
      categoryId,
      (spendingByCategory.get(categoryId) ?? 0) + tx.to_base
    );
  }

  return { recordedPay, payDates, spendingByCategory, uncategorized };
}

export function salaryCashFlow(
  plan: SalaryPlan,
  year: number,
  month: number,
  transactions: Transaction[],
  categories: Map<number, CategoryInfo>,
  budget?: AlignedSummaryResponse,
  through?: string,
  categoryGroups: CategoryGroupEntry[] = []
) {
  const checks = paychecksInMonth(plan, year, month);
  const priorChecks = checksBeforeMonth(plan, year, month);
  const payroll = projectPayroll(plan, year, checks, priorChecks);
  const { recordedPay, payDates, spendingByCategory, uncategorized } =
    postedSpending(transactions, categories, plan.paycheckCategoryId, through);
  const budgetByCategory = new Map<
    number,
    { budgeted: number | null; recurring: number; remaining: number }
  >();
  for (const { category_id: id, totals } of budget?.categories ?? []) {
    const category = categories.get(id);
    if (
      category?.is_income ||
      category?.exclude_from_totals ||
      id === plan.paycheckCategoryId
    )
      continue;
    const budgeted = budget?.aligned ? (totals.budgeted ?? null) : null;
    const recurring = Math.max(0, totals.recurring_expected);
    const remaining = through ? Math.max(0, totals.recurring_remaining) : 0;
    if (budgeted !== null || recurring > 0 || remaining > 0) {
      budgetByCategory.set(id, { budgeted, recurring, remaining });
      if (!spendingByCategory.has(id)) spendingByCategory.set(id, 0);
    }
  }
  type SpendingRow = {
    id: number;
    label: string;
    amount: number;
    upcoming: number;
    planned: number | null;
  };
  const rowsById = new Map<number, SpendingRow>();
  for (const [id, net] of spendingByCategory) {
    const amount = round(Math.max(0, net));
    const allocation = budgetByCategory.get(id);
    if (amount === 0 && !allocation) continue;
    rowsById.set(id, {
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
        if (child.planned !== null)
          childrenPlanned = (childrenPlanned ?? 0) + child.planned;
        else if (allocation?.budgeted == null) addUnplanned(child);
        childrenExpected += childBudget?.recurring ?? 0;
        childrenRemaining += childRemaining;
        childrenProjected += Math.max(
          child.planned ?? 0,
          child.amount + childRemaining
        );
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
    projectedSpending += Math.max(planned ?? 0, projected);
    recurring += expected;
    recurringRemaining += remaining;
    spendingCategories.push({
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
  const rent =
    plan.rentCategoryId === null
      ? 0
      : round(Math.max(0, spendingByCategory.get(plan.rentCategoryId) ?? 0));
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
  const postedCash = postedPay === null ? null : round(postedPay - spending);
  const recordedChecks = Math.min(
    checks,
    usesPaycheckRecords ? paycheckRecords.length : payDates.size
  );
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
  const remainingTakeHome =
    through &&
    hasBudget &&
    (postedPay !== null || plan.paycheckCategoryId !== null)
      ? recordedChecks >= checks
        ? 0
        : projectPayroll(
            plan,
            year,
            checks - recordedChecks,
            priorChecks + recordedChecks
          ).takeHome
      : null;
  return {
    ...payroll,
    checks,
    employerMatch: round(plan.employerMatchPerPaycheck * checks),
    spending: round(spending),
    rent,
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
      remainingTakeHome !== null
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
      plan.rentCategoryId !== null && postedPay !== null && postedPay > 0
        ? rent / postedPay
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
