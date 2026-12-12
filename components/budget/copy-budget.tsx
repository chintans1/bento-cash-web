import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { useBudgetSummary } from "@/hooks/use-budget-summary";
import { formatCurrency } from "@/lib/format";
import { updateMonthlyBudget } from "@/lib/lunchmoney/client";
import { previousPlans } from "@/lib/lunchmoney/monthly-budget";
import type { BudgetEditor } from "./budget-preview";

export function CopyBudget({
  editor,
  monthKey,
  currency,
  close,
}: {
  editor: BudgetEditor;
  monthKey: string;
  currency: string;
  close: (changed: boolean) => void;
}) {
  const [year, month] = monthKey.split("-").map(Number);
  const from = new Date(year, month - 2, 1);
  const summary = useBudgetSummary(
    from.getFullYear(),
    from.getMonth() + 1,
    monthKey
  );
  const label = (date: Date) =>
    date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const [toggled, setToggled] = useState(new Set<number>());
  const [limit, setLimit] = useState(20);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const plans = summary.summary
    ? previousPlans(
        summary.summary,
        from.getFullYear(),
        from.getMonth() + 1,
        currency,
        editor.amounts
      )
    : new Map<number, number>();
  const rows = editor.categories.filter((c) => plans.has(c.id));
  const checked = (id: number) =>
    (editor.amounts.get(id) === null) !== toggled.has(id);
  const selected = rows.filter((c) => checked(c.id));
  const money = (amount: number) => formatCurrency(amount, currency, true);
  const saving = progress !== undefined && !error;
  async function copy() {
    if (busy.current || !selected.length) return;
    busy.current = true;
    setProgress(0);
    let count = 0;
    for (const { id, name } of selected) {
      if (!mounted.current) return;
      try {
        await updateMonthlyBudget({
          year,
          month,
          categoryId: id,
          amount: plans.get(id)!,
          expectedAmount: editor.amounts.get(id),
        });
        setProgress(++count);
      } catch {
        setError(
          `Copied ${count} of ${selected.length}. Couldn’t confirm ${name}. Close and reopen to check the latest plans.`
        );
        return;
      }
    }
    if (mounted.current) close(true);
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !saving) close(!!error);
      }}
    >
      <SheetContent className="bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="pr-12">
          <SheetTitle>Copy last month</SheetTitle>
          <SheetDescription>
            {label(from)} to {label(new Date(year, month - 1, 1))}. Existing
            plans start unchecked.
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-panel text-sm">
          {summary.loading ? (
            <p role="status">Loading plans…</p>
          ) : summary.error ? (
            <Button onClick={summary.retry}>Retry loading plans</Button>
          ) : !summary.summary?.aligned ? (
            <p>Last month’s budget doesn’t match a calendar month.</p>
          ) : !rows.length ? (
            <p>No different monthly plans to copy.</p>
          ) : (
            <>
              {rows.slice(0, limit).map(({ id, name, group }) => {
                const current = editor.amounts.get(id);
                return (
                  <label
                    key={id}
                    className="flex min-h-12 items-center gap-3 border-b py-2"
                  >
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={checked(id)}
                      disabled={progress !== undefined}
                      onChange={() => {
                        const next = new Set(toggled);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        setToggled(next);
                      }}
                    />
                    <span className="mr-auto wrap-anywhere">
                      {group && (
                        <span className="block text-xs text-muted-foreground">
                          {group}
                        </span>
                      )}
                      {name}
                    </span>
                    <span className="text-right tabular-nums">
                      {current != null && (
                        <span className="block text-xs text-muted-foreground">
                          Replaces {money(current)}
                        </span>
                      )}
                      {money(plans.get(id)!)}
                    </span>
                  </label>
                );
              })}
              {limit < rows.length && (
                <Button variant="ghost" onClick={() => setLimit((n) => n + 20)}>
                  Show more ({rows.length - limit})
                </Button>
              )}
            </>
          )}
        </div>
        <SheetFooter>
          {error && (
            <p role="alert" className="text-sm text-negative">
              {error}
            </p>
          )}
          {!error && (
            <Button disabled={!selected.length || saving} onClick={copy}>
              {saving
                ? `Copying ${progress} of ${selected.length}…`
                : `Copy ${selected.length} ${editor.isDemo ? "demo " : ""}${selected.length === 1 ? "plan" : "plans"}`}
            </Button>
          )}
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => close(!!error)}
          >
            {error ? "Close" : "Cancel"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
