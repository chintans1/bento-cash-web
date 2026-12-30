import { SummaryLine } from "./flow-primitives";
import {
  SpendingSuggestions,
  type HistoryContext,
} from "./spending-suggestions";
import { type CSSProperties, useId, useRef, useState } from "react";
import {
  CategoryPicker,
  type CategoryOption,
} from "@/components/transactions/category-picker";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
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
  categories: CategoryOption[];
  amounts: Map<number, number | null>;
  isDemo: boolean;
  preview: (categoryId: number, amount: number) => number | null;
};

export function BudgetPreview({
  editor,
  category,
  history,
  postedById,
  plannedById,
  monthKey,
  currency,
  currentCash,
  gross,
  onClose,
  onSaved,
  finalFocus,
}: {
  editor: BudgetEditor;
  category?: { id: number; label: string; planned: number | null };
  history?: HistoryContext;
  postedById?: ReadonlyMap<number, number>;
  plannedById?: ReadonlyMap<number, number | null>;
  monthKey: string;
  currency: string;
  currentCash: number | null;
  gross: number;
  onClose: () => void;
  onSaved: () => void;
  finalFocus: () => HTMLButtonElement | null;
}) {
  const amountId = useId();
  const isAdding = category === undefined;
  const addableCategories = editor.categories.filter(
    ({ id }) => editor.amounts.get(id) === null
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(
    () => category?.id ?? null
  );
  const activeCategoryId = category?.id ?? selectedCategoryId;
  const savedAmount =
    activeCategoryId === null
      ? null
      : (editor.amounts.get(activeCategoryId) ?? null);
  const plannedAmount = category
    ? category.planned
    : activeCategoryId === null
      ? null
      : (plannedById?.get(activeCategoryId) ?? null);
  const initialAmount = savedAmount ?? plannedAmount;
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
  const changed =
    activeCategoryId !== null &&
    editableAmount &&
    Number(amount) !== savedAmount;
  const previewChanged =
    activeCategoryId !== null &&
    editableAmount &&
    Number(amount) !== initialAmount;
  const preview =
    activeCategoryId !== null && previewChanged
      ? editor.preview(activeCategoryId, Number(amount))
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
    if (activeCategoryId === null || !changed || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    const [year, month] = monthKey.split("-").map(Number);
    try {
      await updateMonthlyBudget({
        year,
        month,
        categoryId: activeCategoryId,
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
          <SheetTitle>
            {isAdding ? "Add category to budget" : "Preview budget change"}
          </SheetTitle>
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
            <Field>
              <FieldTitle>Category</FieldTitle>
              {isAdding ? (
                <CategoryPicker
                  categoryId={selectedCategoryId}
                  categoryName={
                    addableCategories.find(
                      ({ id }) => id === selectedCategoryId
                    )?.name ?? "Choose a category"
                  }
                  options={addableCategories}
                  appearance="field"
                  disabled={saving}
                  onChange={(id) => {
                    if (id === null) return;
                    const prevInitial =
                      formatEditableBudgetAmount(initialAmount);
                    const nextInitial = formatEditableBudgetAmount(
                      editor.amounts.get(id) ?? plannedById?.get(id) ?? null
                    );
                    setSelectedCategoryId(id);
                    if (amount === "" || amount === prevInitial) {
                      setAmount(nextInitial);
                    }
                    setError(undefined);
                  }}
                />
              ) : (
                <div className="flex items-center gap-2 px-1">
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
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor={amountId}>
                Budget amount ({currency.toUpperCase()})
              </FieldLabel>
              <Input
                id={amountId}
                inputMode="decimal"
                value={amount}
                placeholder={
                  formatEditableBudgetAmount(initialAmount) || "0.00"
                }
                disabled={saving}
                aria-invalid={!!amount && !editableAmount}
                aria-describedby={
                  amount && !editableAmount ? amountId + "-error" : undefined
                }
                onChange={(event) => {
                  setAmount(event.target.value);
                  setError(undefined);
                }}
              />
              {amount && !editableAmount && (
                <p id={amountId + "-error"} className="text-xs text-negative">
                  Enter 0 to 1,000,000,000 with up to four decimal places,
                  without commas or currency symbols.
                </p>
              )}
            </Field>
            {activeCategoryId !== null && history && (
              <SpendingSuggestions
                currency={currency}
                monthKey={monthKey}
                history={history}
                id={activeCategoryId}
                selectedAmount={editableAmount ? Number(amount) : undefined}
                posted={postedById?.get(activeCategoryId) ?? 0}
                money={money}
                disabled={saving}
                apply={(value) => setAmount(formatEditableBudgetAmount(value))}
              />
            )}
            {preview === null ? (
              activeCategoryId !== null &&
              editableAmount && (
                <div aria-live="polite" className="rounded-2xl bg-muted/50 p-3">
                  <SummaryLine
                    label="Budget amount"
                    value={money(Number(amount))}
                  />
                  <SummaryLine
                    label="Already posted"
                    value={money(postedById?.get(activeCategoryId) ?? 0)}
                  />
                  <div className="mt-2 border-t pt-2">
                    <SummaryLine
                      label="After posted spending"
                      value={money(
                        Number(amount) -
                          (postedById?.get(activeCategoryId) ?? 0)
                      )}
                    />
                  </div>
                </div>
              )
            ) : (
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
            )}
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
