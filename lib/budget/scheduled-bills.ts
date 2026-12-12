import type { RecurringItem, Transaction } from "@/lib/lunchmoney/client";
import { expectedRecurringDate } from "@/lib/lunchmoney/recurring-match";

type Charge = Pick<
  Transaction,
  "date" | "category_id" | "recurring_id" | "is_pending" | "status"
>;
type Bill = { id: number; date: string; payee: string; amount: number };

export function scheduledBills(
  items: RecurringItem[],
  transactions: Charge[],
  ids: Set<number>,
  through: string
) {
  const month = through.slice(0, 7);
  const charges = new Map<number, Charge[]>();
  for (const tx of transactions) {
    if (
      tx.recurring_id == null ||
      tx.status === "delete_pending" ||
      !tx.date.startsWith(month)
    )
      continue;
    const matches = charges.get(tx.recurring_id) ?? [];
    matches.push(tx);
    charges.set(tx.recurring_id, matches);
  }

  const bills: Bill[] = [];
  for (const item of items) {
    const criteria = item.transaction_criteria;
    if (item.status !== "reviewed" || !(criteria.to_base > 0)) continue;
    const matches = charges.get(item.id) ?? [];
    const category =
      item.overrides.category_id ??
      matches.find((tx) => tx.is_pending || tx.date > through)?.category_id ??
      matches[0]?.category_id;
    if (category == null || !ids.has(category)) continue;

    // A weekly bill can have both posted and outstanding occurrences.
    const dates = new Set(
      item.matches?.expected_occurrence_dates?.filter((date) =>
        date.startsWith(month)
      )
    );
    for (const tx of matches) {
      if (tx.is_pending || tx.date > through) continue;
      const date = expectedRecurringDate([...dates], tx.date);
      if (date) dates.delete(date);
    }
    for (const date of dates) {
      bills.push({
        id: item.id,
        date,
        payee:
          item.overrides.payee ||
          criteria.payee ||
          item.description ||
          "Recurring expense",
        amount: criteria.to_base,
      });
    }
  }
  return bills.sort((a, b) => a.date.localeCompare(b.date));
}
