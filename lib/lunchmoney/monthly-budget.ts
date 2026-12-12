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

export type PlanMove = {
  year: number;
  month: number;
  fromId: number;
  toId: number;
  fromAmount: number;
  toAmount: number | null;
  amount: number;
};

// Never move a recurring commitment or silently change a group-level plan.
export function moveLimits(
  summary: AlignedSummaryResponse,
  year: number,
  month: number,
  currency: string,
  parents: Map<number, number>
) {
  const limits = new Map<number, { amount: number | null; floor: number }>();
  if (!summary.aligned) return limits;
  const protectedGroups = new Set(
    summary.categories
      .filter(
        (c) => c.totals.budgeted != null || c.totals.recurring_expected > 0
      )
      .map((c) => c.category_id)
  );
  for (const item of summary.categories) {
    const id = item.category_id;
    const occurrence = monthlyBudgetOccurrence(item, year, month);
    if (!occurrence || protectedGroups.has(parents.get(id) ?? -1)) continue;
    if (
      occurrence.budgeted_currency &&
      occurrence.budgeted_currency.toLowerCase() !== currency.toLowerCase()
    )
      continue;
    const amount = monthlyBudgetAmount(item, occurrence);
    const {
      recurring_expected,
      recurring_remaining,
      recurring_activity,
      other_activity,
    } = item.totals;
    const floor = Math.max(
      0,
      recurring_expected,
      (recurring_activity ?? 0) +
        (other_activity ?? 0) +
        (recurring_remaining ?? 0)
    );
    if ((amount ?? 0) >= Math.max(0, recurring_expected))
      limits.set(id, { amount, floor });
  }
  return limits;
}
export function moveAmounts(
  input: PlanMove,
  limits: ReturnType<typeof moveLimits>
) {
  const { fromId, toId, fromAmount, toAmount, amount } = input;
  const source = limits.get(fromId),
    target = limits.get(toId);
  if (
    !source ||
    !target ||
    fromId === toId ||
    source.amount !== fromAmount ||
    target.amount !== toAmount ||
    !(amount > 0)
  )
    return;
  const from = Number((fromAmount - amount).toFixed(4));
  const to = Number(((toAmount ?? 0) + amount).toFixed(4));
  if (from < source.floor || to > 1_000_000_000) return;
  return { from, to };
}
