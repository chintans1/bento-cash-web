import type { RecurringItem, Transaction } from "@/lib/lunchmoney/client";
import { expectedRecurringDate } from "@/lib/lunchmoney/recurring-match";

type Charge = Pick<
  Transaction,
  | "id"
  | "date"
  | "category_id"
  | "recurring_id"
  | "is_pending"
  | "status"
  | "to_base"
>;
type Bill = { id: number; date: string; payee: string; amount: number };

function isPosted(charge: Charge, through: string) {
  return (
    !charge.is_pending &&
    charge.status !== "delete_pending" &&
    charge.to_base > 0 &&
    charge.date <= through
  );
}

function outstandingDates(
  item: RecurringItem,
  linked: Charge[],
  chargesById: ReadonlyMap<number, Charge>,
  through: string,
  month = through.slice(0, 7)
) {
  const missing = item.matches?.missing_transaction_dates;
  const expected = item.matches?.expected_occurrence_dates;
  const inMonth = (date: string) => date.startsWith(`${month}-`);
  const outstanding = new Set((missing ?? expected ?? []).filter(inMonth));
  const unmatched = new Set([
    ...(expected ?? []).filter(inMonth),
    ...outstanding,
  ]);
  const knownDates = new Set(unmatched);
  const reportedMatches = missing
    ? new Set([...unmatched].filter((date) => !outstanding.has(date)))
    : unmatched;
  const foundIds = new Set<number>();

  // Lunch Money can match an occurrence before the corresponding charge posts.
  for (const { transaction_id: id, date } of item.matches?.found_transactions ??
    []) {
    const transaction = id === undefined ? undefined : chargesById.get(id);
    const matchedDate = date ?? transaction?.date;
    if (id !== undefined) foundIds.add(id);
    if (!matchedDate) continue;
    const occurrence = expectedRecurringDate([...reportedMatches], matchedDate);
    if (!occurrence) continue;
    reportedMatches.delete(occurrence);
    unmatched.delete(occurrence);
    if (transaction ? isPosted(transaction, through) : matchedDate <= through) {
      outstanding.delete(occurrence);
    } else {
      outstanding.add(occurrence);
    }
  }

  // Reconcile newer ledger entries with the schedule. Consume exact matches
  // before matching early or late charges to nearby occurrences.
  const posted = linked.filter(
    (charge) => !foundIds.has(charge.id) && isPosted(charge, through)
  );
  for (const { date } of posted) {
    if (!unmatched.delete(date)) continue;
    outstanding.delete(date);
  }
  for (const { date } of posted) {
    if (knownDates.has(date)) continue;
    const occurrence = expectedRecurringDate([...unmatched], date);
    if (!occurrence) continue;
    unmatched.delete(occurrence);
    outstanding.delete(occurrence);
  }
  return outstanding;
}

export function scheduledBills(
  items: RecurringItem[],
  transactions: Charge[],
  ids: ReadonlySet<number> | null,
  through: string,
  month = through.slice(0, 7)
) {
  const chargesById = new Map<number, Charge>();
  const chargesByRecurringId = new Map<number, Charge[]>();
  for (const tx of transactions) {
    if (!tx.date.startsWith(`${month}-`)) continue;
    chargesById.set(tx.id, tx);
    if (tx.recurring_id == null || tx.status === "delete_pending") continue;
    const charges = chargesByRecurringId.get(tx.recurring_id) ?? [];
    charges.push(tx);
    chargesByRecurringId.set(tx.recurring_id, charges);
  }

  const bills: Bill[] = [];
  for (const item of items) {
    const criteria = item.transaction_criteria;
    if (
      item.status !== "reviewed" ||
      !Number.isFinite(criteria.to_base) ||
      criteria.to_base <= 0
    )
      continue;
    const matches = chargesByRecurringId.get(item.id) ?? [];
    if (ids) {
      const category =
        item.overrides.category_id ??
        matches.find((tx) => tx.is_pending || tx.date > through)?.category_id ??
        matches[0]?.category_id;
      if (category == null || !ids.has(category)) continue;
    }

    for (const date of outstandingDates(
      item,
      matches,
      chargesById,
      through,
      month
    )) {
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
  return bills.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}
