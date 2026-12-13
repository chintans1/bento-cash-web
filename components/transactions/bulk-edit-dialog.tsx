"use client";

import { useRef, useState } from "react";
import { parseISO, format } from "date-fns";
import { DatePicker } from "@/components/ui/date-picker";
import { formatFullMonthKey } from "@/lib/date-utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import type { Tag, Transaction } from "@/lib/lunchmoney/client";
import { formatCurrency, formatShortDate } from "@/lib/format";
import {
  bulkTransactionPatch,
  type BulkTransactionEdit,
} from "@/lib/lunchmoney/transaction-state";
import { CategoryPicker, type CategoryOption } from "./category-picker";
import { TagPicker } from "./tag-picker";

export function BulkEditDialog({
  transactions,
  skippedCount,
  visibleIds,
  accountName,
  categories,
  tags,
  onClose,
  onSave,
}: {
  transactions: Transaction[];
  skippedCount: number;
  visibleIds: ReadonlySet<number>;
  accountName: (transaction: Transaction) => string | undefined;
  categories: CategoryOption[];
  tags: Tag[];
  onClose: () => void;
  onSave: (edit: BulkTransactionEdit) => Promise<void>;
}) {
  const [date, setDate] = useState("");
  const [categoryId, setCategoryId] = useState<number | null>();
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [markReviewed, setMarkReviewed] = useState(false);
  const [previewLimit, setPreviewLimit] = useState(12);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const savingRef = useRef(false);
  const edit = { date: date || undefined, categoryId, tagIds, markReviewed };
  let changeCount = 0;
  let linkedCount = 0;
  let moving = 0;
  const hidden: Transaction[] = [];
  const visible: Transaction[] = [];
  for (const tx of transactions) {
    const patch = bulkTransactionPatch(tx, edit);
    if (Object.keys(patch).length) changeCount++;
    if (tx.recurring_id != null) linkedCount++;
    if (patch.date && patch.date.slice(0, 7) !== tx.date.slice(0, 7)) moving++;
    (visibleIds.has(tx.id) ? visible : hidden).push(tx);
  }
  const preview = hidden
    .slice(0, previewLimit)
    .concat(visible.slice(0, Math.max(0, previewLimit - hidden.length)));
  const dateLabel = date ? format(parseISO(date), "MMM d, yyyy") : "";
  async function save() {
    if (savingRef.current || changeCount === 0) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      await onSave(edit);
      onClose();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Couldn't update transactions."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !savingRef.current) onClose();
      }}
    >
      <SheetContent
        showCloseButton={!saving}
        className="overflow-hidden bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="border-b px-panel py-4 pr-14">
          <SheetTitle>Bulk edit</SheetTitle>
          <SheetDescription>
            {transactions.length}{" "}
            {transactions.length === 1 ? "transaction" : "transactions"}{" "}
            selected
            {hidden.length > 0 && ` · ${hidden.length} hidden from the list`}
            {skippedCount > 0 && ` · ${skippedCount} skipped`}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-panel py-4 text-sm">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium">Transaction date</span>
              {date && (
                <button
                  type="button"
                  className="text-xs text-sidebar-primary hover:underline"
                  disabled={saving}
                  onClick={() => setDate("")}
                >
                  Keep original dates
                </button>
              )}
            </div>
            <DatePicker
              label="Transaction date"
              placeholder="Keep original dates"
              value={date}
              defaultMonth={
                transactions[0] ? parseISO(transactions[0].date) : undefined
              }
              disabled={saving}
              onChange={setDate}
            />
            {moving > 0 && (
              <p role="status" className="text-xs text-muted-foreground">
                {moving}{" "}
                {moving === 1
                  ? "transaction will move"
                  : "transactions will move"}{" "}
                to {formatFullMonthKey(date.slice(0, 7))}.
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium">Category</span>
              {categoryId !== undefined && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setCategoryId(undefined)}
                  className="text-xs text-sidebar-primary hover:underline"
                >
                  Keep original categories
                </button>
              )}
            </div>
            <CategoryPicker
              categoryId={categoryId}
              categoryName={
                categoryId === undefined
                  ? "Keep original categories"
                  : (categories.find((c) => c.id === (categoryId ?? -1))
                      ?.name ?? "Uncategorized")
              }
              options={categories}
              onChange={setCategoryId}
              disabled={saving || linkedCount === transactions.length}
              appearance="field"
            />
            {linkedCount > 0 && (
              <p className="text-xs text-muted-foreground">
                Recurring transactions keep their existing category.
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <p className="font-medium">Tags</p>
            <TagPicker
              tags={tags}
              value={tagIds}
              disabled={saving}
              onChange={setTagIds}
            />
          </div>
          <label className="flex min-h-8 items-center gap-2 font-medium">
            <input
              type="checkbox"
              className="size-4 accent-sidebar-primary"
              disabled={saving}
              checked={markReviewed}
              onChange={(e) => setMarkReviewed(e.target.checked)}
            />
            Mark as reviewed
          </label>
          <section className="border-t pt-4">
            <h3 className="font-medium">Selected transactions</h3>
            <ul className="divide-y divide-border">
              {preview.map((transaction) => {
                const amount = Number(transaction.amount);
                return (
                  <li
                    key={transaction.id}
                    className="flex items-center gap-3 py-2 text-xs"
                  >
                    <div className="min-w-0 grow">
                      <p className="truncate text-sm font-medium">
                        {transaction.payee ||
                          transaction.original_name ||
                          "Unnamed transaction"}
                      </p>
                      <p className="text-muted-foreground">
                        {formatShortDate(transaction.date)}
                        {date && transaction.date !== date && (
                          <span className="font-medium text-sidebar-primary">
                            {" "}
                            → {dateLabel}
                          </span>
                        )}
                        {accountName(transaction) &&
                          ` · ${accountName(transaction)}`}
                      </p>
                    </div>
                    {!visibleIds.has(transaction.id) && (
                      <span className="rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground">
                        Hidden
                      </span>
                    )}
                    <span
                      className="shrink-0 tabular-nums data-[credit=true]:text-positive"
                      data-credit={amount < 0}
                    >
                      {amount < 0 ? "+" : "−"}
                      {formatCurrency(
                        Math.abs(amount),
                        transaction.currency,
                        true
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            {previewLimit < transactions.length && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="m-1.5"
                onClick={() => setPreviewLimit((limit) => limit + 12)}
              >
                Show more selected transactions
              </Button>
            )}
          </section>
        </div>
        <SheetFooter className="border-t px-panel py-3">
          {error && (
            <p role="alert" className="text-sm text-negative">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void save()}
              type="button"
              disabled={saving || changeCount === 0}
            >
              {saving
                ? "Saving…"
                : changeCount === 0
                  ? "Apply changes"
                  : `Update ${changeCount} ${changeCount === 1 ? "transaction" : "transactions"}`}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
