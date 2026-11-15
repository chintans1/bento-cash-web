import type { AlignedSummaryResponse } from "./client";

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
