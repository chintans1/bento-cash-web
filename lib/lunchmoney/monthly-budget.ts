import type { CategoryGroupEntry } from "./analytics";
import type { CategoryInfo } from "./categories";
import type { AlignedSummaryResponse } from "./client";

type MonthlyOccurrence = NonNullable<
  AlignedSummaryResponse["categories"][number]["occurrences"]
>[number];

export function monthlyBudgetOccurrence(
  category: AlignedSummaryResponse["categories"][number] | undefined,
  year: number,
  month: number
) {
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const occurrences = category?.occurrences;
  const occurrence = occurrences?.[0];
  if (
    occurrences?.length === 1 &&
    occurrence?.in_range &&
    occurrence.start_date === `${monthKey}-01` &&
    occurrence.end_date === `${monthKey}-${lastDay}`
  )
    return occurrence;
}

function finiteBudgetNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0)
    return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

export function monthlyBudgetCategories(
  summary: AlignedSummaryResponse,
  categories: ReadonlyMap<number, CategoryInfo>
) {
  const totalsById = new Map(
    summary.categories.map(({ category_id, totals }) => [category_id, totals])
  );
  return Array.from(categories).flatMap(([id, category]) => {
    const totals = totalsById.get(id);
    if (!totals || category.exclude_from_budget || category.exclude_from_totals)
      return [];
    return [
      {
        id,
        name: category.name,
        isIncome: category.is_income,
        planned: summary.aligned ? finiteBudgetNumber(totals.budgeted) : null,
        actual: (totals.other_activity ?? 0) + (totals.recurring_activity ?? 0),
        recurringExpected: finiteBudgetNumber(totals.recurring_expected) ?? 0,
        recurringRemaining: finiteBudgetNumber(totals.recurring_remaining) ?? 0,
      },
    ];
  });
}

/** A funded group already includes its child allocations and activity. */
export function summarizeMonthlyBudget(
  summary: AlignedSummaryResponse,
  categories: ReadonlyMap<number, CategoryInfo>,
  groups: CategoryGroupEntry[]
) {
  if (!summary.aligned) return null;
  const allocations = monthlyBudgetCategories(summary, categories);
  const funded = new Map(
    allocations
      .filter(({ planned }) => planned !== null && planned > 0)
      .map((row) => [row.id, row])
  );
  const incomeSchedules = new Map(
    allocations
      .filter(
        (row) =>
          row.isIncome &&
          (row.recurringExpected > 0 || row.recurringRemaining > 0)
      )
      .map((row) => [row.id, row.recurringRemaining])
  );
  const groupIds = new Set<number>();
  const coveredChildren = new Set<number>();
  const coveredIncomeSchedules = new Set<number>();
  for (const { groupId, items } of groups) {
    if (groupId === null) continue;
    groupIds.add(groupId);
    const group = funded.get(groupId);
    for (const { id } of items) {
      if (group && funded.get(id)?.isIncome === group.isIncome)
        coveredChildren.add(id);
      if (incomeSchedules.has(groupId)) coveredIncomeSchedules.add(id);
    }
  }

  const spendingRows: {
    id: number;
    name: string;
    group: boolean;
    planned: number;
    spent: number;
  }[] = [];
  let planned = 0;
  let spent = 0;
  let over = 0;
  let expectedIncome: number | null = null;
  for (const row of funded.values()) {
    if (row.planned === null || coveredChildren.has(row.id)) continue;
    if (row.isIncome) {
      expectedIncome = (expectedIncome ?? 0) + row.planned;
      continue;
    }
    spendingRows.push({
      id: row.id,
      name: row.name,
      group: groupIds.has(row.id),
      planned: row.planned,
      spent: row.actual,
    });
    planned += row.planned;
    spent += row.actual;
    if (row.actual - row.planned >= 0.005) over++;
  }
  let recurringIncomeRemaining: number | null = null;
  for (const [id, remaining] of incomeSchedules) {
    if (!coveredIncomeSchedules.has(id)) {
      recurringIncomeRemaining = (recurringIncomeRemaining ?? 0) + remaining;
    }
  }
  return {
    rows: spendingRows,
    planned,
    spent,
    over,
    expectedIncome,
    recurringIncomeRemaining,
  };
}

export type MonthlyBudget = NonNullable<
  ReturnType<typeof summarizeMonthlyBudget>
>;

export function monthlyBudgetAmount(
  category: AlignedSummaryResponse["categories"][number] | undefined,
  occurrence: ReturnType<typeof monthlyBudgetOccurrence>
): number | null {
  if (!occurrence) return null;
  return (
    finiteBudgetNumber(occurrence.budgeted) ??
    finiteBudgetNumber(occurrence.budgeted_amount) ??
    finiteBudgetNumber(category?.totals.budgeted)
  );
}

export type RecurringBudgetCandidate = {
  categoryId: number;
  startDate: string;
  amount: number;
  currency?: NonNullable<MonthlyOccurrence["budgeted_currency"]>;
  notes: string | null;
};

export function recurringOnlyBudgetCandidates(
  summary: AlignedSummaryResponse | undefined,
  categories: Map<
    number,
    {
      is_group?: boolean;
      is_income?: boolean;
      exclude_from_totals?: boolean;
      exclude_from_budget?: boolean;
    }
  >,
  year: number,
  month: number,
  primaryCurrency: string,
  leafIds?: Set<number>
): RecurringBudgetCandidate[] {
  if (!summary?.aligned) return [];
  const primary = primaryCurrency.toLowerCase();
  const candidates: RecurringBudgetCandidate[] = [];
  for (const category of summary.categories) {
    const id = category.category_id;
    const info = categories.get(id);
    if (
      id <= 0 ||
      (leafIds && !leafIds.has(id)) ||
      !info ||
      info.is_group ||
      info.is_income ||
      info.exclude_from_totals ||
      info.exclude_from_budget
    )
      continue;
    const occurrence = monthlyBudgetOccurrence(category, year, month);
    const occurrenceCurrency = occurrence?.budgeted_currency?.toLowerCase();
    if (
      !occurrence ||
      (occurrenceCurrency && occurrenceCurrency !== primary) ||
      monthlyBudgetAmount(category, occurrence) !== null
    )
      continue;
    const recurring = category.totals.recurring_expected;
    if (!Number.isFinite(recurring) || recurring <= 0) continue;
    const amount = Number(recurring.toFixed(4));
    if (amount <= 0 || amount > 1_000_000_000) continue;
    candidates.push({
      categoryId: id,
      startDate: occurrence.start_date,
      amount,
      ...(occurrence.budgeted_currency && {
        currency: occurrence.budgeted_currency,
      }),
      notes: occurrence.notes,
    });
  }
  return candidates;
}

export function formatEditableBudgetAmount(
  value: number | null | undefined
): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    return "";
  return Number(value.toFixed(4)).toString();
}

export function previewBudgetAmount(
  summary: AlignedSummaryResponse,
  categoryId: number,
  amount: number
): AlignedSummaryResponse {
  return {
    ...summary,
    categories: summary.categories.map((category) =>
      category.category_id === categoryId
        ? { ...category, totals: { ...category.totals, budgeted: amount } }
        : category
    ),
  };
}
