import type { salaryCashFlow } from "./cash-flow";
import { round } from "./schema";
export type SpendingMonth = {
  label: string;
  totals: Map<number, number>;
  variable: Map<number, number>;
};
type Row = ReturnType<typeof salaryCashFlow>["spendingCategories"][number];

export function categoryForecasts(
  rows: Row[],
  history: SpendingMonth[],
  lastDay: boolean
) {
  const amounts = new Map<number, number>();
  function estimate(row: Row) {
    const children = row.children ?? [];
    let extra = 0;
    for (const child of children) extra += estimate(child);
    if (!lastDay && row.id > 0) {
      // Median spending after today's day of month. Cap by typical full-month
      // spend so an early payment isn't projected a second time.
      const median = (key: "totals" | "variable") =>
        history.map((m) => m[key].get(row.id) ?? 0).sort((a, b) => a - b)[1] ??
        0;
      extra += Math.max(
        0,
        Math.min(
          median("variable"),
          median("totals") - row.amount - row.upcoming
        )
      );
    }
    amounts.set(row.id, round(row.amount + row.upcoming + extra));
    return extra;
  }
  rows.forEach(estimate);
  return amounts;
}
