import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { useAppData } from "@/hooks/use-app-data";
import { categoryFilterIds } from "@/lib/lunchmoney/analytics";
import { formatCompactCurrency } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { useSpendingHistory, type HistoryContext } from "./spending-history";
export type { HistoryContext } from "./spending-history";

export function SpendingSuggestions({
  history,
  monthKey,
  id,
  posted,
  currency,
  money,
  apply,
  disabled,
  selectedAmount,
}: {
  history: HistoryContext;
  monthKey: string;
  id: number;
  posted: number;
  currency: string;
  money: (amount: number) => string;
  apply: (amount: number) => void;
  disabled: boolean;
  selectedAmount?: number;
}) {
  const { catGroups } = useAppData();
  const ids = useMemo(() => categoryFilterIds(catGroups, id), [catGroups, id]);
  const [historyRequested, setHistoryRequested] = useState(false);
  const recent = useSpendingHistory(monthKey, history, 3);
  const older = useSpendingHistory(
    monthKey,
    historyRequested && recent ? history : undefined,
    3,
    3
  );
  const months = [...(recent ?? []), ...(older ?? [])];
  const totals = months.map(({ totals }) => {
    let value = 0;
    for (const categoryId of ids) value += totals.get(categoryId) ?? 0;
    return Math.max(0, value);
  });
  const peak = Math.max(0, ...totals);
  const rows: [string, number][] = [
    ["3-month average", totals.slice(0, 3).reduce((a, b) => a + b, 0) / 3],
    [
      recent?.[0] ? recent[0].label + " spending" : "Last month",
      totals[0] ?? 0,
    ],
    ["Posted spending", posted],
  ];
  const choices = new Map<number, string>();
  for (const [label, value] of rows) {
    const amount = Number(value.toFixed(2));
    if (amount > 0 && !choices.has(amount)) choices.set(amount, label);
  }
  return (
    <div className="space-y-2 text-sm">
      {choices.size > 0 && (
        <div
          role="group"
          aria-label="Use a suggested budget amount"
          className="space-y-1.5"
        >
          <p className="font-medium">Use a suggested amount</p>
          {Array.from(choices, ([amount, label]) => {
            const selected = selectedAmount === amount;
            return (
              <Button
                key={amount}
                type="button"
                variant="outline"
                className="h-auto min-h-10 w-full justify-between gap-2 py-2 text-left whitespace-normal"
                disabled={disabled}
                aria-label={`Use ${money(amount)} from ${label}${selected ? ", current amount" : ""}`}
                onClick={() => apply(amount)}
              >
                <span className="text-muted-foreground">{label}</span>
                <span className="flex items-center gap-1.5 tabular-nums">
                  {selected && (
                    <Check className="text-sidebar-primary" aria-hidden />
                  )}
                  {money(amount)}
                </span>
              </Button>
            );
          })}
        </div>
      )}
      <div role="status" className="text-xs text-muted-foreground">
        {recent === undefined
          ? "Loading recent spending…"
          : recent === null
            ? "Recent spending unavailable."
            : !choices.size
              ? "No spending in the last three full months."
              : null}
      </div>
      {recent && (
        <details
          onToggle={(event) => {
            if (event.currentTarget.open) setHistoryRequested(true);
          }}
        >
          <summary className="cursor-pointer py-1 font-medium">
            6-month spending history
          </summary>
          {historyRequested &&
            (older === undefined ? (
              <p role="status">Loading history…</p>
            ) : older === null ? (
              <p role="status">Older spending unavailable.</p>
            ) : peak === 0 ? (
              <p role="status">No spending in these months.</p>
            ) : (
              <ol className="mt-2 flex items-end gap-1 border-b pb-1">
                {months
                  .map(({ label }, i) => (
                    <li
                      key={label}
                      className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs text-muted-foreground"
                      title={label + ", " + money(totals[i])}
                    >
                      <span
                        aria-hidden="true"
                        className="max-w-full truncate text-(length:--text-caption) tabular-nums"
                      >
                        {formatCompactCurrency(totals[i], currency)}
                      </span>
                      <span
                        aria-hidden
                        className="h-(--bar-height) w-2/3 rounded-t-sm bg-primary"
                        style={
                          {
                            "--bar-height":
                              (totals[i] === 0
                                ? 0
                                : Math.max(1, (totals[i] / peak) * 72)) + "px",
                          } as React.CSSProperties
                        }
                      />
                      <span>{label}</span>
                      <span className="sr-only">{money(totals[i])}</span>
                    </li>
                  ))
                  .reverse()}
              </ol>
            ))}
        </details>
      )}
    </div>
  );
}
