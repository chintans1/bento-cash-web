import { formatCurrency } from "@/lib/format";
import { round } from "@/lib/budget/schema";
import { Button } from "@/components/ui/button";
import { SummaryAmount, SummaryCard } from "@/components/ui/summary-card";
import { type BudgetFlowData, SummaryLine } from "./flow-primitives";

export function DepositSummary({
  flow,
  currency,
  onSetup,
}: {
  flow: BudgetFlowData;
  currency: string;
  onSetup: () => void;
}) {
  const money = (amount: number) => formatCurrency(amount, currency, true);
  const net = round(flow.postedIncome - flow.spending);
  return (
    <SummaryCard>
      <SummaryAmount
        label="Income minus spending"
        amount={net}
        primaryCurrency={currency}
        emphasizePositive
      />
      <dl className="mt-panel space-y-2">
        <SummaryLine label="Posted income" value={money(flow.postedIncome)} />
        <SummaryLine label="Posted spending" value={money(flow.spending)} />
      </dl>
      <div className="mt-panel space-y-3 border-t pt-panel">
        <p className="text-sm text-pretty text-muted-foreground">
          Add your pay schedule to estimate month-end cash and track a savings
          target.
        </p>
        <Button variant="outline" size="sm" onClick={onSetup}>
          Set up paycheck
        </Button>
      </div>
    </SummaryCard>
  );
}

export function MonthlySpending({
  flow,
  pending,
  currency,
}: {
  flow: BudgetFlowData;
  pending: number;
  currency: string;
}) {
  const money = (amount: number) => formatCurrency(amount, currency, true);
  const plan = flow.plannedSpending;
  const used = round(flow.spending + pending);
  const remaining = plan === null ? null : round(plan - used);
  const over = remaining !== null && remaining < 0;
  return (
    <div className="space-y-3 border-b px-(--card-spacing) py-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-2xl font-semibold tracking-tight tabular-nums">
            {money(used)}
          </span>
          <span className="text-sm text-muted-foreground">
            {plan === null ? "spent" : `of ${money(plan)} planned`}
          </span>
        </div>
        {remaining !== null && (
          <span
            className={
              over ? "text-sm font-medium text-negative" : "text-sm font-medium"
            }
          >
            {money(Math.abs(remaining))} {over ? "over plan" : "left in plan"}
          </span>
        )}
      </div>
      {plan !== null && plan > 0 && (
        <div
          aria-hidden
          className={
            over
              ? "h-2 overflow-hidden rounded-full bg-negative"
              : "h-2 overflow-hidden rounded-full bg-muted"
          }
        >
          <div
            className={
              over
                ? "h-full w-(--share) bg-sidebar-primary"
                : "h-full w-(--share) rounded-full bg-sidebar-primary"
            }
            style={
              {
                "--share":
                  Math.max(0, (over ? plan / used : used / plan) * 100) + "%",
              } as React.CSSProperties
            }
          />
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {pending > 0 && <span>Includes {money(pending)} pending</span>}
        {flow.unplannedSpending > 0 && (
          <span>{money(flow.unplannedSpending)} unplanned</span>
        )}
        {flow.recurring > 0 && (
          <span>
            {money(flow.recurring)} in recurring bills
            {flow.recurringRemaining > 0
              ? ` · ${money(flow.recurringRemaining)} still due`
              : ""}
          </span>
        )}
      </div>
    </div>
  );
}
