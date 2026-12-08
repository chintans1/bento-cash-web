import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { AlignedSummaryResponse } from "@/lib/lunchmoney/client";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";

/** Ring gauge showing what share of the month's budget has been spent. */
function BudgetGauge({ pct, over }: { pct: number; over: boolean }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const filled = (Math.max(0, Math.min(pct, 100)) / 100) * circumference;

  return (
    <div className="relative size-16 shrink-0">
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth="7"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={over ? "var(--negative)" : "var(--positive)"}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
        />
      </svg>
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center font-mono text-xs font-semibold tabular-nums",
          over && "text-negative"
        )}
      >
        {Math.round(pct)}%
      </span>
    </div>
  );
}

/**
 * Budget vs. actual for the month: a headline gauge across all budgeted
 * categories, then per-category progress. Returns null when the user has no
 * budgets configured, so the parent doesn't need to check before rendering.
 */
export function BudgetProgressCard({
  summary,
  categoryMap,
  primaryCurrency,
  budgetHref,
}: {
  summary: AlignedSummaryResponse;
  categoryMap: Map<number, CategoryInfo>;
  primaryCurrency: string;
  budgetHref?: string;
}) {
  const categoryPosition = new Map(
    Array.from(categoryMap.keys(), (id, index) => [id, index])
  );
  const budgeted = summary.categories
    .filter((c) => c.totals.budgeted != null && c.totals.budgeted > 0)
    .map((c) => {
      const spent = c.totals.other_activity + c.totals.recurring_activity;
      const budget = c.totals.budgeted!;
      const catInfo = categoryMap.get(c.category_id);
      return {
        id: c.category_id,
        name: catInfo?.name ?? "Unknown",
        spent,
        budget,
      };
    })
    .sort(
      (a, b) =>
        (categoryPosition.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
          (categoryPosition.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
        a.name.localeCompare(b.name) ||
        a.id - b.id
    );

  if (budgeted.length === 0) return null;

  const totalBudget = budgeted.reduce((sum, b) => sum + b.budget, 0);
  const totalSpent = budgeted.reduce((sum, b) => sum + b.spent, 0);
  const remaining = totalBudget - totalSpent;
  const totalPct = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Budget</CardTitle>
        {budgetHref && (
          <CardAction>
            <Link
              href={budgetHref}
              className="pointer-press -my-3 inline-flex min-h-10 items-center pl-3 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Details →
            </Link>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <div className="mb-5 flex items-center gap-4">
          <div className="grid flex-1 grid-cols-3 gap-2 text-xs">
            <div>
              <p className="text-muted-foreground">Budget</p>
              <p className="mt-0.5 font-mono text-sm font-medium tabular-nums">
                {formatCurrency(totalBudget, primaryCurrency)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Actual</p>
              <p className="mt-0.5 font-mono text-sm font-medium tabular-nums">
                {formatCurrency(totalSpent, primaryCurrency)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Remaining</p>
              <p
                className={cn(
                  "mt-0.5 font-mono text-sm font-medium tabular-nums",
                  remaining < 0 ? "text-negative" : "text-positive"
                )}
              >
                {formatCurrency(remaining, primaryCurrency)}
              </p>
            </div>
          </div>
          <BudgetGauge pct={totalPct} over={remaining < 0} />
        </div>

        <ul className="flex flex-col gap-3">
          {budgeted.map((item) => {
            const pct = Math.max(
              0,
              Math.min((item.spent / item.budget) * 100, 100)
            );
            const over = item.spent > item.budget;
            return (
              <li key={item.id}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium">{item.name}</span>
                  <span
                    className={cn(
                      "font-mono tabular-nums",
                      over && "text-negative"
                    )}
                  >
                    {formatCurrency(item.spent, primaryCurrency, false)}{" "}
                    <span className="text-muted-foreground">
                      / {formatCurrency(item.budget, primaryCurrency, false)}
                    </span>
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-border">
                  <div
                    className={cn(
                      "w-(--progress-width)",
                      "h-full rounded-full",
                      over ? "bg-negative/85" : "bg-primary"
                    )}
                    style={
                      { "--progress-width": `${pct}%` } as React.CSSProperties
                    }
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
