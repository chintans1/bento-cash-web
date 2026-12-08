import type { RecurringItem, Transaction } from "@/lib/lunchmoney/client";
import { formatCurrency } from "@/lib/format";
import { transactionAccountKey } from "@/lib/lunchmoney/transaction-state";
import { amountForEditing } from "@/lib/lunchmoney/transaction-structure";

export type Draft = {
  payee: string;
  date: string;
  amount: string;
  direction: AmountDirection;
  currency: Transaction["currency"];
  categoryId: number | null;
  account: string;
  recurringId: string;
  tagIds: number[];
  notes: string;
};

export function makeDraft(transaction: Transaction): Draft {
  const amount = amountForEditing(transaction.amount);
  return {
    payee: transaction.payee ?? "",
    date: transaction.date,
    amount: amount.replace(/^-/, ""),
    direction: amount.startsWith("-") ? "income" : "spending",
    currency: transaction.currency,
    categoryId: transaction.category_id,
    account: transactionAccountKey(transaction),
    recurringId: transaction.recurring_id?.toString() ?? "none",
    tagIds: transaction.tag_ids,
    notes: transaction.notes ?? "",
  };
}

export type AmountDirection = "spending" | "income";

const currencyNames = new Intl.DisplayNames("en-US", { type: "currency" });

export const sourceLabels: Record<
  NonNullable<Transaction["source"]>,
  string
> = {
  api: "Added via API",
  csv: "CSV import",
  manual: "Manual entry",
  merge: "Account merge",
  plaid: "Plaid sync",
  recurring: "Recurring item",
  rule: "Transaction rule",
  split: "Split transaction",
  user: "User entry",
};

export function currencyLabel(code: string) {
  const upper = code.toUpperCase();
  const name = currencyNames.of(upper);
  return name && name !== upper ? `${upper} · ${name}` : upper;
}

export function recurringName(item: RecurringItem) {
  return (
    item.transaction_criteria.payee ?? item.description ?? "Recurring item"
  );
}

export function recurringValueName(items: RecurringItem[], value: string) {
  if (value === "none") return "Not recurring";
  const item = items.find(({ id }) => id === Number(value));
  return item ? recurringName(item) : `Recurring item #${value}`;
}

export function recurringAmount(item: RecurringItem) {
  const { amount, currency } = item.transaction_criteria;
  const value = Number(amount);
  if (!amount || !currency || !Number.isFinite(value)) return null;
  return `${value < 0 ? "+" : ""}${formatCurrency(Math.abs(value), currency, true)} ${currency.toUpperCase()}`;
}
