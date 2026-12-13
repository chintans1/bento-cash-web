import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency, formatShortDate } from "@/lib/format";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { forecastPayrollIncome } from "@/lib/budget";
import type { MonthlyBudget } from "@/lib/lunchmoney/monthly-budget";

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

export function BudgetProgressCard({
  budget,
  receivedIncome,
  receivedThrough,
  payrollIncome,
  primaryCurrency,
  budgetHref,
}: {
  budget: MonthlyBudget | null;
  receivedIncome: number | null;
  payrollIncome?: ReturnType<typeof forecastPayrollIncome> | null;
  receivedThrough?: string;
  primaryCurrency: string;
  budgetHref?: string;
}) {
  const rows = budget?.rows ?? [];
  const planned = budget?.planned ?? 0;
  const spent = budget?.spent ?? 0;
  const expectedIncome = budget?.expectedIncome ?? null;
  const recurringIncomeRemaining = budget?.recurringIncomeRemaining ?? null;
  const isCurrentMonth = receivedThrough !== undefined;
  const incomePlanRemaining =
    expectedIncome !== null && receivedIncome !== null
      ? Math.max(0, expectedIncome - receivedIncome)
      : null;
  const payrollRemaining = payrollIncome?.remaining ?? null;
  const payrollExpected = payrollIncome?.expected ?? null;
  const useScheduledIncome =
    recurringIncomeRemaining !== null &&
    (incomePlanRemaining === null ||
      recurringIncomeRemaining > incomePlanRemaining);
  const remainingIncome =
    payrollRemaining ??
    (useScheduledIncome ? recurringIncomeRemaining : incomePlanRemaining);
  const showMonthlyPayroll =
    remainingIncome === null && payrollExpected !== null;
  if (
    rows.length === 0 &&
    expectedIncome === null &&
    (!isCurrentMonth || (remainingIncome === null && payrollExpected === null))
  )
    return null;

  const remaining = planned - spent;
  const money = (value: number) => formatCurrency(value, primaryCurrency);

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
        {rows.length > 0 && (
          <div className="mb-5 flex items-center gap-4">
            <dl className="grid flex-1 grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted-foreground">Planned</dt>
                <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums">
                  {money(planned)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Spent</dt>
                <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums">
                  {money(spent)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Remaining</dt>
                <dd
                  className={cn(
                    "mt-0.5 font-mono text-sm font-medium tabular-nums",
                    remaining < 0 ? "text-negative" : "text-positive"
                  )}
                >
                  {money(remaining)}
                </dd>
              </div>
            </dl>
            <BudgetGauge pct={(spent / planned) * 100} over={remaining < 0} />
          </div>
        )}

        {(isCurrentMonth ||
          receivedIncome !== null ||
          expectedIncome !== null) && (
          <dl
            className={cn(
              "grid grid-cols-2 gap-2 text-xs",
              rows.length > 0 && "mb-5 border-b pb-4"
            )}
          >
            <div>
              <dt className="text-muted-foreground">Income received</dt>
              <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums">
                {receivedIncome === null ? "—" : money(receivedIncome)}
              </dd>
              {receivedThrough && receivedIncome !== null && (
                <dd className="mt-0.5 text-muted-foreground">
                  Through {formatShortDate(receivedThrough)}
                </dd>
              )}
            </div>
            {isCurrentMonth ? (
              <div>
                <dt className="text-muted-foreground">
                  {showMonthlyPayroll
                    ? "Planned paycheck income"
                    : "Income still expected"}
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums">
                  {remainingIncome !== null
                    ? money(remainingIncome)
                    : showMonthlyPayroll
                      ? money(payrollExpected)
                      : "—"}
                </dd>
                {payrollIncome &&
                payrollRemaining !== null &&
                payrollExpected !== null ? (
                  <dd>
                    <Popover>
                      <PopoverTrigger className="pointer-press inline-flex min-h-8 items-center gap-1 rounded-sm text-left font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                        Payroll breakdown
                        <ChevronDown
                          aria-hidden="true"
                          className="size-3 shrink-0"
                        />
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        aria-label="Payroll breakdown"
                        className="w-max max-w-64 rounded-xl p-3"
                      >
                        <dl className="space-y-2 text-xs">
                          <div className="flex justify-between gap-4">
                            <dt className="text-muted-foreground">
                              Monthly take-home plan
                            </dt>
                            <dd className="font-mono font-medium tabular-nums">
                              {money(payrollExpected)}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-muted-foreground">
                              Pay recorded
                            </dt>
                            <dd className="font-mono font-medium tabular-nums">
                              {money(payrollIncome.received)}
                            </dd>
                          </div>
                        </dl>
                      </PopoverContent>
                    </Popover>
                  </dd>
                ) : (
                  <dd className="mt-0.5 text-muted-foreground">
                    {showMonthlyPayroll
                      ? "Link a paycheck category to track remaining pay"
                      : useScheduledIncome
                        ? "Scheduled recurring income"
                        : expectedIncome !== null
                          ? `${money(expectedIncome)} expected this month`
                          : "No income forecast"}
                  </dd>
                )}
              </div>
            ) : (
              expectedIncome !== null && (
                <div>
                  <dt className="text-muted-foreground">Expected income</dt>
                  <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums">
                    {money(expectedIncome)}
                  </dd>
                </div>
              )
            )}
          </dl>
        )}

        {rows.length > 0 && (
          <ul className="flex flex-col gap-3">
            {rows.map((item) => {
              const pct = Math.max(
                0,
                Math.min((item.spent / item.planned) * 100, 100)
              );
              const over = item.spent > item.planned;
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
                      {money(item.spent)}{" "}
                      <span className="text-muted-foreground">
                        / {money(item.planned)}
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
        )}
      </CardContent>
    </Card>
  );
}
