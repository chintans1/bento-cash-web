import { useRef, useState } from "react";
import {
  CategoryPicker,
  type CategoryOption,
} from "@/components/transactions/category-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format";
import { updateMonthlyBudget } from "@/lib/lunchmoney/client";

export type BudgetEditor = {
  categories: CategoryOption[];
  amounts: Map<number, number | null>;
  isDemo: boolean;
  preview: (categoryId: number, amount: number) => number | null;
};

export function BudgetPreview({
  editor,
  initialCategory,
  monthKey,
  currency,
  currentCash,
  gross,
  onClose,
  onSaved,
}: {
  editor: BudgetEditor;
  initialCategory: number;
  monthKey: string;
  currency: string;
  currentCash: number | null;
  gross: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [categoryId, setCategoryId] = useState(initialCategory);
  const [amount, setAmount] = useState(
    () => editor.amounts.get(initialCategory)?.toString() ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const savingRef = useRef(false);
  const editableAmount =
    /^(?:\d+\.?\d{0,4}|\.\d{1,4})$/.test(amount) &&
    Number(amount) <= 1_000_000_000;
  const changed =
    editableAmount && Number(amount) !== editor.amounts.get(categoryId);
  const preview = changed
    ? editor.preview(categoryId, Number(amount))
    : currentCash;
  const difference =
    preview === null || currentCash === null ? null : preview - currentCash;
  const money = (value: number | null) =>
    value === null ? "—" : formatCurrency(value, currency, true);
  const monthLabel = new Date(`${monthKey}-01T12:00:00Z`).toLocaleDateString(
    "en-US",
    { year: "numeric", month: "long", timeZone: "UTC" }
  );

  async function save() {
    if (!changed || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    const [year, month] = monthKey.split("-").map(Number);
    try {
      await updateMonthlyBudget({
        year,
        month,
        categoryId,
        amount: Number(amount),
      });
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t save this budget."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !savingRef.current) onClose();
      }}
    >
      <DialogTitle className="pr-10 text-lg font-semibold">
        Preview budget change
      </DialogTitle>
      <DialogDescription className="mt-1 text-sm text-bento-subtle">
        Change one category for {monthLabel}.
      </DialogDescription>
      <form
        className="mt-panel space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Category</span>
          <CategoryPicker
            categoryId={categoryId}
            categoryName={
              editor.categories.find(({ id }) => id === categoryId)?.name ??
              "Choose a category"
            }
            options={editor.categories}
            appearance="field"
            disabled={saving}
            onChange={(id) => {
              if (id === null) return;
              setCategoryId(id);
              setAmount(editor.amounts.get(id)?.toString() ?? "");
              setError(undefined);
            }}
          />
        </div>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Budget amount ({currency.toUpperCase()})</span>
          <Input
            inputMode="decimal"
            value={amount}
            placeholder="0.00"
            disabled={saving}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <div aria-live="polite" className="rounded-2xl bg-bento-raised p-3">
          <p className="text-sm text-bento-subtle">
            {changed
              ? "Cash savings with this budget"
              : "Cash savings with current budget"}
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums">
            {money(preview)}
            {preview !== null && gross > 0 && (
              <span className="ml-2 text-sm font-medium text-bento-subtle">
                {(preview / gross).toLocaleString("en-US", {
                  style: "percent",
                  maximumFractionDigits: 1,
                })}{" "}
                of gross pay
              </span>
            )}
          </p>
          {difference !== null && changed && (
            <p className="mt-1 text-xs text-bento-subtle">
              {difference === 0
                ? "Same as current estimate"
                : `${money(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than current estimate`}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-bento-negative">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !changed}>
            {saving
              ? "Saving…"
              : editor.isDemo
                ? "Save demo budget"
                : "Save to Lunch Money"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
