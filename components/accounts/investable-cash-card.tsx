"use client";

import Link from "next/link";
import { type InvestableState } from "@/lib/accounts/investable";
import { formatCurrency } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function InvestableCashCard({
  state,
  primaryCurrency,
  compact = false,
}: {
  state: InvestableState;
  primaryCurrency: string;
  compact?: boolean;
}) {
  const ready = state.status === "ready" ? state : null;
  const checkingOk =
    !!ready && ready.totalCheckingBalance >= ready.checkingFloor;
  const checkingSurplus = ready
    ? Math.max(0, ready.totalCheckingBalance - ready.checkingFloor)
    : 0;

  return (
    <Card
      size={compact ? "sm" : "default"}
      className={compact ? "gap-3" : "mb-6"}
    >
      <CardHeader className="pb-2">
        <div className="flex items-baseline justify-between">
          <CardTitle className={compact ? "text-sm font-semibold" : "text-lg"}>
            Investable cash
          </CardTitle>
          <Link
            href="/settings"
            className="-my-2 inline-flex min-h-10 items-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Adjust target
          </Link>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {state.status === "loading" ? (
          <div className="space-y-3">
            <Skeleton className="h-9 w-40 rounded-lg" />
            <Skeleton className="h-5 w-full rounded" />
            <Skeleton className="h-5 w-full rounded" />
          </div>
        ) : state.status === "error" ? (
          <p className="text-sm text-muted-foreground">
            Could not compute — {state.message}
          </p>
        ) : (
          <>
            <div>
              <p
                className={cn(
                  "font-mono text-3xl font-bold tabular-nums",
                  compact && "text-2xl",
                  state.investableAmount > 0
                    ? "text-positive"
                    : "text-muted-foreground"
                )}
              >
                {formatCurrency(state.investableAmount, primaryCurrency, true)}
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {state.investableAmount > 0
                  ? "above your cash buffers"
                  : state.savingsFunded
                    ? "checking is at its floor"
                    : "fund your savings first"}
              </p>
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "text-sm",
                      checkingOk ? "text-positive" : "text-negative"
                    )}
                  >
                    {checkingOk ? "✓" : "✗"}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    Checking buffer (1mo)
                  </span>
                </div>
                <span
                  className={cn(
                    "shrink-0 font-mono text-sm text-muted-foreground tabular-nums",
                    compact && "w-full pl-5 text-xs"
                  )}
                >
                  {formatCurrency(
                    state.totalCheckingBalance,
                    primaryCurrency,
                    true
                  )}
                  {" − "}
                  {formatCurrency(state.checkingFloor, primaryCurrency, true)}
                  {" = "}
                  <span
                    className={cn(
                      "font-medium",
                      checkingOk ? "text-foreground" : "text-primary"
                    )}
                  >
                    {formatCurrency(checkingSurplus, primaryCurrency, true)}
                  </span>
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "text-sm",
                      state.savingsFunded ? "text-positive" : "text-primary"
                    )}
                  >
                    {state.savingsFunded ? "✓" : "✗"}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    Emergency fund ({state.savingsMonths}mo)
                  </span>
                </div>
                <span
                  className={cn(
                    "shrink-0 font-mono text-sm text-muted-foreground tabular-nums",
                    compact && "w-full pl-5 text-xs"
                  )}
                >
                  {formatCurrency(
                    state.totalSavingsBalance,
                    primaryCurrency,
                    true
                  )}
                  {" / "}
                  <span
                    className={cn(
                      "font-medium",
                      state.savingsFunded ? "text-foreground" : "text-primary"
                    )}
                  >
                    {formatCurrency(state.savingsTarget, primaryCurrency, true)}
                  </span>
                  {!state.savingsFunded && (
                    <span className="text-primary">
                      {" (−"}
                      {formatCurrency(
                        state.savingsShortfall,
                        primaryCurrency,
                        true
                      )}
                      {")"}
                    </span>
                  )}
                </span>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              Average spending of{" "}
              {formatCurrency(state.avgMonthlySpend, primaryCurrency, false)}/mo
              over the last 3 months
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
