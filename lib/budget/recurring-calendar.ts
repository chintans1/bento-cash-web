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
  return { byId, categories, logos, ...paymentSummary(rows) };
}

type Payment = {
  id: number;
  payee: string;
  amount: number;
  date: string;
  paid: boolean;
  key: string;
};

function paymentSummary(rows: Payment[]) {
  const days = new Map<string, Payment[]>();
  const due: Payment[] = [];
  let remaining = 0,
    paidTotal = 0;
  for (const row of rows) {
    const group = days.get(row.date) ?? [];
    group.push(row);
    days.set(row.date, group);
    if (row.paid) paidTotal += row.amount;
    else {
      due.push(row);
      remaining += row.amount;
    }
  }
  return { days, rows, due, remaining, paidTotal };
}

export function filterCalendar(
  all: ReturnType<typeof recurringCalendar>,
  includes: (item: RecurringItem) => boolean
) {
  const byId = new Map<number, RecurringItem>();
  for (const [id, item] of all.byId) if (includes(item)) byId.set(id, item);
  return {
    ...all,
    byId,
    ...paymentSummary(all.rows.filter((row) => byId.has(row.id))),
  };
}

// Calendar rows are chronological. Keep the two lists separate even when
// a posted payment and an outstanding payment share a date.
export function groupPaymentDays(rows: Payment[]) {
  const due = { days: [] as Payment[][], total: 0 };
  const paid = { days: [] as Payment[][], total: 0 };
  for (const row of rows) {
    const group = row.paid ? paid : due;
    const last = group.days.at(-1);
    if (last?.[0].date === row.date) last.push(row);
    else group.days.push([row]);
    group.total += row.amount;
  }
  return { due, paid };
}
