import type { Transaction, TransactionPatch } from "./client";
import { accountKey, type NormalizedAccount } from "@/lib/accounts/normalize";
import { amountUnits } from "./transaction-structure";

export type { TransactionPatch } from "./client";

export type ReviewFilter = "all" | "unreviewed" | "pending" | "attention";

export function transactionAccountKey(
  transaction: Pick<Transaction, "manual_account_id" | "plaid_account_id">
): string {
  if (transaction.manual_account_id != null)
    return accountKey("manual", transaction.manual_account_id);
  if (transaction.plaid_account_id != null)
    return accountKey("plaid", transaction.plaid_account_id);
  return "cash";
}

/** Keeps pending bank activity above posted transactions in every sorted view. */
export function comparePendingFirst(
  a: Pick<Transaction, "is_pending">,
  b: Pick<Transaction, "is_pending">
): number {
  if (a.is_pending === b.is_pending) return 0;
  return a.is_pending ? -1 : 1;
}

export function isTransactionAccountOption(
  account: Pick<NormalizedAccount, "status" | "allowTransactionModifications">
): boolean {
  return account.status !== "closed" && account.allowTransactionModifications;
}

export function canEditTransactionCurrency(
  transaction: Pick<
    Transaction,
    | "source"
    | "plaid_account_id"
    | "is_split_parent"
    | "split_parent_id"
    | "is_group_parent"
    | "group_parent_id"
  >
): boolean {
  return (
    transaction.source === "manual" &&
    transaction.plaid_account_id == null &&
    !transaction.is_split_parent &&
    transaction.split_parent_id == null &&
    !transaction.is_group_parent &&
    transaction.group_parent_id == null
  );
}

export function isCurrencyUpdateAllowed(
  transaction: Transaction,
  patch: TransactionPatch
): boolean {
  return (
    patch.currency === undefined ||
    patch.currency === transaction.currency ||
    (canEditTransactionCurrency(transaction) && patch.plaid_account_id == null)
  );
}

export function isStructurallyLockedTransaction(
  transaction: Pick<
    Transaction,
    | "is_split_parent"
    | "split_parent_id"
    | "is_group_parent"
    | "group_parent_id"
    | "recurring_id"
  >
): boolean {
  return Boolean(
    transaction.is_split_parent ||
    (transaction.split_parent_id && transaction.recurring_id != null) ||
    transaction.group_parent_id
  );
}

export function isReviewableTransaction(transaction: Transaction): boolean {
  return (
    !transaction.is_pending &&
    transaction.status !== "delete_pending" &&
    !isStructurallyLockedTransaction(transaction)
  );
}

export type BulkTransactionEdit = {
  date?: string;
  categoryId?: number | null;
  tagIds: number[];
  markReviewed: boolean;
};

export function bulkTransactionPatch(
  transaction: Transaction,
  edit: BulkTransactionEdit
): TransactionPatch {
  if (!isReviewableTransaction(transaction)) return {};
  return changedPatch(transaction, {
    ...(edit.date && { date: edit.date }),
    ...(edit.categoryId !== undefined &&
      transaction.recurring_id == null && { category_id: edit.categoryId }),
    ...(edit.tagIds.length > 0 && {
      tag_ids: [...new Set([...transaction.tag_ids, ...edit.tagIds])],
    }),
    ...(edit.markReviewed && { status: "reviewed" }),
  });
}

/** Inline category changes complete review for eligible transactions. */
export function inlineCategoryPatch(
  transaction: Transaction,
  categoryId: number | null
): TransactionPatch {
  return {
    category_id: categoryId,
    ...(transaction.status === "unreviewed" &&
      isReviewableTransaction(transaction) && { status: "reviewed" }),
  };
}

export function transactionAccountPatch(account?: {
  source: "manual" | "plaid";
  rawId: number;
}): Pick<TransactionPatch, "manual_account_id" | "plaid_account_id"> {
  return {
    manual_account_id: account?.source === "manual" ? account.rawId : null,
    plaid_account_id: account?.source === "plaid" ? account.rawId : null,
  };
}

export function isInMonth(date: string, year: number, month: number): boolean {
  return date.startsWith(`${year}-${String(month).padStart(2, "0")}-`);
}

export function matchesReviewFilter(
  transaction: Transaction,
  filter: ReviewFilter
): boolean {
  if (filter === "unreviewed") {
    return (
      transaction.status === "unreviewed" &&
      isReviewableTransaction(transaction)
    );
  }
  if (filter === "pending") return transaction.is_pending;
  if (filter === "attention") {
    return transaction.status === "delete_pending";
  }
  return true;
}

export function reviewCounts(transactions: Transaction[]) {
  return transactions.reduce(
    (counts, transaction) => {
      if (
        transaction.status === "unreviewed" &&
        isReviewableTransaction(transaction)
      ) {
        counts.unreviewed++;
      }
      if (transaction.is_pending) counts.pending++;
      if (transaction.status === "delete_pending") counts.attention++;
      return counts;
    },
    { unreviewed: 0, pending: 0, attention: 0 }
  );
}

export function changedPatch(
  transaction: Transaction,
  next: TransactionPatch
): TransactionPatch {
  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) => {
      const before = transaction[key as keyof Transaction];
      if (key === "amount" && typeof value === "string") {
        const nextUnits = amountUnits(value);
        if (nextUnits !== null && nextUnits === amountUnits(String(before)))
          return false;
      }
      // Optional API fields may be omitted or explicitly null. Both mean empty.
      if (value == null && before == null) return false;
      return Array.isArray(value)
        ? JSON.stringify(value) !== JSON.stringify(before)
        : value !== before;
    })
  ) as TransactionPatch;
}

export function fieldsAtRevision<T extends object>(
  values: T,
  revisions: Map<string, number>,
  transactionId: number,
  revision: number
): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => revisions.get(`${transactionId}:${key}`) === revision
    )
  ) as Partial<T>;
}

export function canonicalFieldsAtRevision(
  canonical: Partial<Transaction>,
  requested: TransactionPatch,
  revisions: Map<string, number>,
  transactionId: number,
  revision: number
): Partial<Transaction> {
  const accepted = fieldsAtRevision(
    canonical,
    revisions,
    transactionId,
    revision
  );
  const conversionFields = (["amount", "currency"] as const).filter(
    (field) => field in requested
  );

  if (
    canonical.to_base !== undefined &&
    conversionFields.length > 0 &&
    conversionFields.every(
      (field) => revisions.get(`${transactionId}:${field}`) === revision
    )
  ) {
    accepted.to_base = canonical.to_base;
  }

  return accepted;
}
