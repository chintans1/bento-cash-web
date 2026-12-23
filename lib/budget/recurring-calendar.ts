import type { RecurringItem, Transaction } from "@/lib/lunchmoney/client";
import {
  parsePlaidMetadata,
  plaidMerchantLogo,
} from "@/lib/lunchmoney/plaid-metadata";
import { scheduledBills } from "./scheduled-bills";

export function recurringCalendar(
  items: RecurringItem[],
  transactions: Transaction[],
  month: string,
  today: string
) {
  const byId = new Map<number, RecurringItem>();
  const categories = new Map<number, number>();
  const found = new Map<number, number>();
  for (const item of items) {
    if (!(item.transaction_criteria.to_base > 0)) continue;
    byId.set(item.id, item);
    if (item.overrides.category_id != null)
      categories.set(item.id, item.overrides.category_id);
    for (const match of item.matches?.found_transactions ?? []) {
      if (match.transaction_id != null)
        found.set(match.transaction_id, item.id);
    }
  }
  const logos = new Map<number, string>();
  const paid = [];
  let paidTotal = 0;
  for (const tx of transactions) {
    const id = tx.recurring_id ?? found.get(tx.id);
    if (id == null || tx.status === "delete_pending") continue;
    const item = byId.get(id);
    if (!item) continue;
    if (tx.category_id != null && !categories.has(id))
      categories.set(id, tx.category_id);
    if (!logos.has(id)) {
      const logo = plaidMerchantLogo(parsePlaidMetadata(tx.plaid_metadata));
      if (logo) logos.set(id, logo);
    }
    if (
      item.status !== "reviewed" ||
      tx.is_pending ||
      tx.date > today ||
      !tx.date.startsWith(month + "-") ||
      !(tx.to_base > 0)
    )
      continue;
    paid.push({
      id,
      date: tx.date,
      payee:
        item.overrides.payee || item.transaction_criteria.payee || tx.payee,
      amount: tx.to_base,
      paid: true,
      key: `tx-${tx.id}`,
    });
    paidTotal += tx.to_base;
  }
  const current = today.slice(0, 7);
  const due = scheduledBills(
    items,
    month > current ? [] : transactions,
    null,
    today,
    month
  ).map((b) => ({ ...b, paid: false, key: `${b.id}-${b.date}` }));
  const rows = [...due, ...paid].sort((a, b) => a.date.localeCompare(b.date));
  const days = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = days.get(row.date) ?? [];
    group.push(row);
    days.set(row.date, group);
  }
  return {
    due,
    byId,
    days,
    rows,
    categories,
    logos,
    paidTotal,
    remaining: due.reduce((sum, b) => sum + b.amount, 0),
  };
}
