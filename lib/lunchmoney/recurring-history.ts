import { addDays, format, parseISO, subYears } from "date-fns";
import type { Transaction } from "./client";

export function historyStart(end: string) {
  return format(addDays(subYears(parseISO(end), 1), 1), "yyyy-MM-dd");
}

export function paymentHistory(
  transactions: Transaction[],
  id: number,
  end: string
) {
  const start = historyStart(end);
  const payments = [];
  let total = 0;
  for (const tx of transactions) {
    if (
      tx.recurring_id !== id ||
      tx.date < start ||
      tx.date > end ||
      tx.is_pending ||
      tx.status === "delete_pending" ||
      !(tx.to_base > 0)
    )
      continue;
    total += tx.to_base;
    payments.push({
      id: tx.id,
      date: tx.date,
      amount: Number(tx.amount),
      currency: tx.currency,
      base: tx.to_base,
      plaid_account_id: tx.plaid_account_id,
      manual_account_id: tx.manual_account_id,
    });
  }
  payments.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  return { total, payments };
}
export type PaymentHistory = ReturnType<typeof paymentHistory>;
