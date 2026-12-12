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
}: {
  history: HistoryContext;
  monthKey: string;
  id: number;
  posted: number;
  currency: string;
  money: (amount: number) => string;
  apply: (amount: number) => void;
  disabled: boolean;
}) {
  const months = useSpendingHistory(monthKey, history, 6);
  const totals = months?.map((m) => Math.max(0, m.totals.get(id) ?? 0)) ?? [];
  const peak = Math.max(0, ...totals);
  const rows: [string, number][] = [
    ["3-month average", totals.slice(0, 3).reduce((a, b) => a + b, 0) / 3],
    ["Last completed month", totals[0] ?? 0],
    ["Posted spending", posted],
  ];
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      {months && peak > 0 && (
        <figure className="mb-4">
          <figcaption className="mb-2 font-medium">Monthly spending</figcaption>
          <ol className="flex items-end gap-1 border-b pb-1">
            {months
              .map(({ label }, i) => (
                <li
                  key={label}
                  className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs text-muted-foreground"
                  title={label + " · " + money(totals[i])}
                >
                  <span
                    aria-hidden="true"
                    className="text-(length:--text-caption) tabular-nums"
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
        </figure>
      )}
      {months === null && (
        <p className="text-muted-foreground">Spending history unavailable.</p>
      )}
      {rows.map(([label, value]) => {
        const amount = Number(value.toFixed(2));
        return (
          amount > 0 && (
            <div className="flex items-center gap-2" key={label}>
              <span className="mr-auto text-muted-foreground">{label}</span>
              <span className="tabular-nums">{money(amount)}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-lg border-sidebar-primary/30 bg-transparent text-xs text-sidebar-primary hover:text-sidebar-primary"
                disabled={disabled}
                aria-label={`Use ${money(amount)} from ${label}`}
                onClick={() => apply(amount)}
              >
                Use
              </Button>
            </div>
          )
        );
      })}
    </div>
  );
}
