"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteTransaction,
  getTransactionsForMonth,
  updateTransaction,
  updateTransactions,
  type Transaction,
} from "@/lib/lunchmoney/client";
import {
  bulkTransactionPatch,
  canonicalFieldsAtRevision,
  fieldsAtRevision,
  isInMonth,
  type BulkTransactionEdit,
  type TransactionPatch,
} from "@/lib/lunchmoney/transaction-state";

export type MonthTransactions = {
  transactions: Transaction[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  savingIds: Set<number>;
  errors: Map<number, string>;
  update: (id: number, patch: TransactionPatch) => Promise<boolean>;
  remove: (id: number) => Promise<boolean>;
  editMany: (ids: number[], edit: BulkTransactionEdit) => Promise<void>;
  refresh: () => Promise<void>;
};

const EMPTY_TRANSACTION_IDS = new Set<number>();
const EMPTY_TRANSACTION_ERRORS = new Map<number, string>();

export function useMonthTransactions(
  year: number,
  month: number,
  session: string | null
): MonthTransactions {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState<{
    key: string;
    ids: Set<number>;
  } | null>(null);
  const [saveErrors, setSaveErrors] = useState<{
    key: string;
    values: Map<number, string>;
  } | null>(null);
  const latest = useRef(transactions);
  const nextRevision = useRef(0);
  const fieldRevisions = useRef(new Map<string, number>());
  const pendingWrites = useRef(new Map<string, Map<number, number>>());

  const monthKey = `${year}-${month}`;
  const requestKey = session === null ? null : `${session}:${monthKey}`;
  const activeRequestKey = useRef(requestKey);
  activeRequestKey.current = requestKey;
  const pending =
    requestKey !== null &&
    loadedKey !== requestKey &&
    failure?.key !== requestKey;
  const savingIds =
    saving?.key === requestKey ? saving.ids : EMPTY_TRANSACTION_IDS;
  const errors =
    saveErrors?.key === requestKey
      ? saveErrors.values
      : EMPTY_TRANSACTION_ERRORS;

  const updateLocal = useCallback(
    (change: (current: Transaction[]) => Transaction[]) => {
      const next = change(latest.current);
      latest.current = next;
      setTransactions(next);
    },
    []
  );

  useEffect(() => {
    if (requestKey === null) return;
    let cancelled = false;

    getTransactionsForMonth(year, month)
      .then((result) => {
        if (cancelled) return;
        latest.current = result.transactions;
        setTransactions(result.transactions);
        setLoadedKey(requestKey);
        setFailure(null);
        setSaveErrors({ key: requestKey, values: new Map() });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFailure({
          key: requestKey,
          message:
            error instanceof Error ? error.message : "Something went wrong",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, year, month]);

  const markSaving = useCallback(
    (key: string, ids: number[], value: boolean) => {
      const writes =
        pendingWrites.current.get(key) ?? new Map<number, number>();
      ids.forEach((id) => {
        const count = (writes.get(id) ?? 0) + (value ? 1 : -1);
        if (count > 0) writes.set(id, count);
        else writes.delete(id);
      });
      if (writes.size > 0) pendingWrites.current.set(key, writes);
      else pendingWrites.current.delete(key);

      if (activeRequestKey.current === key) {
        setSaving({ key, ids: new Set(writes.keys()) });
      }
    },
    []
  );

  const update = useCallback(
    async (id: number, patch: TransactionPatch) => {
      const key = activeRequestKey.current;
      const before = latest.current.find(
        (transaction) => transaction.id === id
      );
      if (!key || loadedKey !== key || !before) return false;
      if (Object.keys(patch).length === 0) return true;

      const revision = ++nextRevision.current;
      Object.keys(patch).forEach((key) =>
        fieldRevisions.current.set(`${id}:${key}`, revision)
      );
      updateLocal((current) =>
        current.map((transaction) =>
          transaction.id === id ? { ...transaction, ...patch } : transaction
        )
      );
      setSaveErrors((current) => {
        const next = new Map(current?.key === key ? current.values : []);
        next.delete(id);
        return { key, values: next };
      });
      markSaving(key, [id], true);

      try {
        const canonical = await updateTransaction(id, patch);
        const accepted = canonicalFieldsAtRevision(
          canonical,
          patch,
          fieldRevisions.current,
          id,
          revision
        );
        if (activeRequestKey.current === key) {
          updateLocal((current) =>
            current
              .map((transaction) =>
                transaction.id === id
                  ? { ...transaction, ...accepted }
                  : transaction
              )
              .filter((transaction) => isInMonth(transaction.date, year, month))
          );
        }
        return true;
      } catch (error) {
        const rollback = fieldsAtRevision(
          Object.fromEntries(
            Object.keys(patch).map((key) => [
              key,
              before[key as keyof Transaction],
            ])
          ) as TransactionPatch,
          fieldRevisions.current,
          id,
          revision
        );
        if (
          activeRequestKey.current === key &&
          Object.keys(rollback).length > 0
        ) {
          updateLocal((current) =>
            current.map((transaction) =>
              transaction.id === id
                ? { ...transaction, ...rollback }
                : transaction
            )
          );
          setSaveErrors((current) => {
            const next = new Map(current?.key === key ? current.values : []);
            next.set(
              id,
              error instanceof Error ? error.message : "Couldn't save changes"
            );
            return { key, values: next };
          });
        }
        return false;
      } finally {
        markSaving(key, [id], false);
      }
    },
    [loadedKey, markSaving, month, updateLocal, year]
  );

  const remove = useCallback(
    async (id: number) => {
      const key = activeRequestKey.current;
      if (
        !key ||
        loadedKey !== key ||
        !latest.current.some((tx) => tx.id === id)
      )
        return false;

      setSaveErrors((current) => {
        const next = new Map(current?.key === key ? current.values : []);
        next.delete(id);
        return { key, values: next };
      });
      markSaving(key, [id], true);
      try {
        await deleteTransaction(id);
        if (activeRequestKey.current === key) {
          updateLocal((current) => current.filter((tx) => tx.id !== id));
        }
        return true;
      } catch (error) {
        if (activeRequestKey.current === key) {
          setSaveErrors((current) => {
            const next = new Map(current?.key === key ? current.values : []);
            next.set(
              id,
              error instanceof Error
                ? error.message
                : "Couldn't delete transaction"
            );
            return { key, values: next };
          });
        }
        return false;
      } finally {
        markSaving(key, [id], false);
      }
    },
    [loadedKey, markSaving, updateLocal]
  );

  const editMany = useCallback(
    async (ids: number[], edit: BulkTransactionEdit) => {
      const key = activeRequestKey.current;
      if (!key || loadedKey !== key) {
        throw new Error("The selected transactions are no longer available.");
      }
      const requestedIds = new Set(ids);
      const changes = new Map<number, TransactionPatch>();
      for (const transaction of latest.current) {
        if (!requestedIds.has(transaction.id)) continue;
        const patch = bulkTransactionPatch(transaction, edit);
        if (Object.keys(patch).length > 0) changes.set(transaction.id, patch);
      }
      const transactionIds = [...changes.keys()];
      if (transactionIds.length === 0) return;
      if (
        transactionIds.some((id) => pendingWrites.current.get(key)?.has(id))
      ) {
        throw new Error("Wait for the selected transactions to finish saving.");
      }

      const revision = ++nextRevision.current;
      for (const [id, patch] of changes) {
        for (const field of Object.keys(patch)) {
          fieldRevisions.current.set(`${id}:${field}`, revision);
        }
      }
      markSaving(key, transactionIds, true);
      try {
        const updated = await updateTransactions(
          [...changes].map(([id, patch]) => ({ id, ...patch }))
        );
        const byId = new Map(
          updated.map((transaction) => [transaction.id, transaction])
        );
        if (activeRequestKey.current === key) {
          updateLocal((current) =>
            current.flatMap((transaction) => {
              const patch = changes.get(transaction.id);
              const canonical = byId.get(transaction.id);
              if (!patch || !canonical) return transaction;
              const next = {
                ...transaction,
                ...canonicalFieldsAtRevision(
                  canonical,
                  patch,
                  fieldRevisions.current,
                  transaction.id,
                  revision
                ),
              };
              return patch.date && !isInMonth(next.date, year, month)
                ? []
                : next;
            })
          );
        }
        if (transactionIds.some((id) => !byId.has(id))) {
          throw new Error("Some transactions could not be saved. Try again.");
        }
      } finally {
        markSaving(key, transactionIds, false);
      }
    },
    [loadedKey, markSaving, month, updateLocal, year]
  );

  const refresh = useCallback(async () => {
    const key = activeRequestKey.current;
    if (!key || loadedKey !== key) return;
    try {
      const result = await getTransactionsForMonth(year, month);
      if (activeRequestKey.current === key) {
        latest.current = result.transactions;
        setTransactions(result.transactions);
        setFailure(null);
      }
    } catch (error) {
      if (activeRequestKey.current === key) {
        setFailure({
          key,
          message:
            error instanceof Error
              ? error.message
              : "Could not refresh transactions",
        });
      }
      throw error;
    }
  }, [loadedKey, month, year]);

  return {
    transactions: loadedKey === requestKey ? transactions : [],
    loading: pending,
    refreshing: pending && loadedKey !== null,
    error: failure?.key === requestKey ? failure.message : null,
    savingIds,
    errors,
    update,
    remove,
    editMany,
    refresh,
  };
}
