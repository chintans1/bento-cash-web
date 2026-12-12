import { useRef, useState } from "react";
import { CategoryPicker } from "@/components/transactions/category-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldTitle, FieldLabel } from "@/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { moveBudget } from "@/lib/lunchmoney/client";
import { moveAmounts } from "@/lib/lunchmoney/monthly-budget";
import type { BudgetEditor } from "./budget-preview";

export function MoveBudget({
  editor,
  available,
  monthKey,
  money,
  close,
}: {
  editor: BudgetEditor;
  available: Map<number, number>;
  monthKey: string;
  money: (n: number) => string;
  close: (refresh: boolean) => void;
}) {
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);
  const [year, month] = monthKey.split("-").map(Number);
  const options = editor.categories.filter((c) => editor.limits?.has(c.id));
  const source = from === null ? undefined : editor.amounts.get(from);
  const destination = to === null ? undefined : editor.amounts.get(to);
  const amount = Number(value);
  const max = from === null ? 0 : (available.get(from) ?? 0);
  const input =
    from !== null &&
    to !== null &&
    source != null &&
    destination !== undefined &&
    amount <= max &&
    /^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(value)
      ? {
          year,
          month,
          fromId: from,
          toId: to,
          fromAmount: source,
          toAmount: destination,
          amount,
        }
      : null;
  const next = input && editor.limits && moveAmounts(input, editor.limits);
  async function save() {
    if (!input || !next || pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      await moveBudget(input);
      close(true);
    } catch {
      setError(true);
      setSaving(false);
    }
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !saving) close(error);
      }}
    >
      <SheetContent className="bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Move budget</SheetTitle>
          <SheetDescription>
            {new Date(year, month - 1, 1).toLocaleString("en-US", {
              month: "long",
              year: "numeric",
            })}{" "}
            · Total planned spending stays the same.
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-panel text-sm">
          <Field>
            <FieldTitle>From</FieldTitle>
            <CategoryPicker
              appearance="field"
              ariaLabel="From"
              categoryId={from}
              categoryName={
                options.find((c) => c.id === from)?.name ?? "Choose a category"
              }
              options={options.filter((c) => available.has(c.id))}
              disabled={saving || error}
              onChange={(id) => {
                setFrom(id);
                if (id === to) setTo(null);
              }}
            />
            {from !== null && (
              <p className="text-muted-foreground">
                {money(max)} available after spending and bills
              </p>
            )}
          </Field>
          <Field>
            <FieldTitle>To</FieldTitle>
            <CategoryPicker
              appearance="field"
              ariaLabel="To"
              categoryId={to}
              categoryName={
                options.find((c) => c.id === to)?.name ?? "Choose a category"
              }
              options={options.filter((c) => c.id !== from)}
              disabled={saving || error}
              onChange={setTo}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="move-amount">Amount to move</FieldLabel>
            <Input
              id="move-amount"
              inputMode="decimal"
              placeholder="0.00"
              value={value}
              disabled={saving || error}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
          {from !== null && amount > max && (
            <p role="alert" className="text-negative">
              Enter up to {money(max)}.
            </p>
          )}
          {next && input && (
            <div
              className="space-y-2 border-t pt-3 tabular-nums"
              aria-live="polite"
            >
              {[
                [from, input.fromAmount, next.from],
                [to, input.toAmount ?? 0, next.to],
              ].map(([id, before, after]) => (
                <div className="flex justify-between gap-2" key={id}>
                  <span>{options.find((c) => c.id === id)?.name}</span>
                  <span>
                    {money(before!)} → {money(after!)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {error && (
            <p role="alert" className="text-negative">
              Couldn’t confirm the move. Close to refresh both plans before
              trying again.
            </p>
          )}
        </div>
        <SheetFooter>
          <Button disabled={!next || saving || error} onClick={save}>
            {saving
              ? "Saving…"
              : editor.isDemo
                ? "Move demo budget"
                : "Save to Lunch Money"}
          </Button>
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => close(error)}
          >
            {error ? "Close" : "Cancel"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
