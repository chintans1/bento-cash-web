import { type CSSProperties, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { formatCurrency } from "@/lib/format";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import { CategoryIcon } from "@/lib/lunchmoney/category-icons";
import { updateMonthlyBudget } from "@/lib/lunchmoney/client";
import { formatEditableBudgetAmount } from "@/lib/lunchmoney/monthly-budget";

export type BudgetEditor = {
  amounts: Map<number, number | null>;
  isDemo: boolean;
  preview: (categoryId: number, amount: number) => number | null;
};

export function BudgetPreview({
  editor,
  category,
  monthKey,
  currency,
  currentCash,
  gross,
  onClose,
  onSaved,
  finalFocus,
}: {
  editor: BudgetEditor;
  category: { id: number; label: string; planned: number | null };
  monthKey: string;
  currency: string;
  currentCash: number | null;
  gross: number;
  onClose: () => void;
  onSaved: () => void;
  finalFocus: () => HTMLButtonElement | null;
}) {
  const savedAmount = editor.amounts.get(category.id) ?? null;
  const initialAmount = savedAmount ?? category.planned;
  const [open, setOpen] = useState(true);
  const [amount, setAmount] = useState(() =>
    formatEditableBudgetAmount(initialAmount)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const savingRef = useRef(false);
  const saved = useRef(false);
  const editableAmount =
    /^(?:\d+\.?\d{0,4}|\.\d{1,4})$/.test(amount) &&
    Number(amount) <= 1_000_000_000;
  const changed = editableAmount && Number(amount) !== savedAmount;
  const previewChanged = editableAmount && Number(amount) !== initialAmount;
  const preview = previewChanged
    ? editor.preview(category.id, Number(amount))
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
        categoryId: category.id,
        amount: Number(amount),
      });
      saved.current = true;
      setOpen(false);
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
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!savingRef.current) setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) (saved.current ? onSaved : onClose)();
      }}
    >
      <SheetContent
        finalFocus={finalFocus}
        className="bg-card text-card-foreground data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="shrink-0 border-b border-border px-panel py-panel pr-14">
          <SheetTitle>Preview budget change</SheetTitle>
          <SheetDescription>{monthLabel}</SheetDescription>
        </SheetHeader>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-panel">
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Category</span>
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="grid size-6 shrink-0 place-items-center rounded-full bg-item-tint text-(--item-color)"
                  style={
                    {
                      "--item-color": categoryColor(category.label),
                    } as CSSProperties
                  }
                >
                  <CategoryIcon name={category.label} className="size-3.5" />
                </span>
                <span className="text-sm font-medium">{category.label}</span>
              </div>
            </div>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Budget amount ({currency.toUpperCase()})</span>
              <Input
                inputMode="decimal"
                value={amount}
                placeholder={
                  formatEditableBudgetAmount(initialAmount) || "0.00"
                }
                disabled={saving}
                onChange={(event) => setAmount(event.target.value)}
              />
            </label>
            <div aria-live="polite" className="rounded-2xl bg-muted/50 p-3">
              <p className="text-sm text-muted-foreground">
                {previewChanged
                  ? "Cash savings with this budget"
                  : "Cash savings with current budget"}
              </p>
              <p className="mt-1 text-lg font-semibold tabular-nums">
                {money(preview)}
                {preview !== null && gross > 0 && (
                  <span className="ml-2 text-sm font-medium text-muted-foreground">
                    {(preview / gross).toLocaleString("en-US", {
                      style: "percent",
                      maximumFractionDigits: 1,
                    })}{" "}
                    of gross pay
                  </span>
                )}
              </p>
              {difference !== null && previewChanged && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {difference === 0
                    ? "Same as current estimate"
                    : `${money(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than current estimate`}
                </p>
              )}
            </div>
            {error && (
              <p role="alert" className="text-sm text-negative">
                {error}
              </p>
            )}
          </div>
          <SheetFooter className="shrink-0 flex-row flex-wrap justify-end gap-2 border-t border-border px-panel py-panel-row">
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => setOpen(false)}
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
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
