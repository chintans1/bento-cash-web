"use client";

import { useState, useEffect, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetHeader,
  SheetDescription,
} from "@/components/ui/sheet";
import { CostSummary } from "./cost-summary";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  expenseGroups,
  type ExpenseGroup,
} from "@/lib/budget/recurring-groups";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state-card";
import { useAppData } from "@/hooks/use-app-data";
import { accountKey } from "@/lib/accounts/normalize";
import {
  getRecurringHistory,
  type RecurringItem,
} from "@/lib/lunchmoney/client";
import type { PaymentHistory } from "@/lib/lunchmoney/recurring-history";
import { recurringItemName } from "@/lib/lunchmoney/transaction-structure";
import { frequency, costEstimate } from "@/lib/budget/recurring-insights";
import { formatCurrency } from "@/lib/format";

const fullDate = (date: string) => format(parseISO(date), "MMM d, yyyy");

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium wrap-anywhere tabular-nums">
        {children}
      </dd>
    </div>
  );
}

export function PaymentDetails({
  item,
  today,
  next,
  estimated,
  automatic,
  override,
  onGroupChange,
  editable,
  category,
  icon,
  close,
}: {
  item: RecurringItem;
  today: string;
  next: string | null;
  estimated: boolean;
  automatic: ExpenseGroup;
  override?: ExpenseGroup;
  editable: boolean;
  onGroupChange: (group?: ExpenseGroup) => void;
  category?: string;
  icon: ReactNode;
  close: () => void;
}) {
  const { primaryCurrency, accounts } = useAppData();
  const [history, setHistory] = useState<PaymentHistory | null>();
  const [attempt, setAttempt] = useState(0);
  const [limit, setLimit] = useState(12);
  const c = item.transaction_criteria;
  const suggested = item.status === "suggested";
  const { annual, monthly } = costEstimate(c);
  const money = (n: number) => formatCurrency(n, primaryCurrency, true);
  useEffect(() => {
    if (suggested) return;
    const request = new AbortController();
    getRecurringHistory(item.id, today, request.signal).then(
      (data) => {
        if (!request.signal.aborted) setHistory(data);
      },
      () => {
        if (!request.signal.aborted) setHistory(null);
      }
    );
    return () => request.abort();
  }, [attempt, item.id, today, suggested]);
  const [last, previous] = history?.payments ?? [];
  const account =
    c.plaid_account_id != null || c.manual_account_id != null ? c : last;
  const accountId =
    account?.plaid_account_id != null
      ? accountKey("plaid", account.plaid_account_id)
      : account?.manual_account_id != null
        ? accountKey("manual", account.manual_account_id)
        : null;
  const accountName = accounts.find((a) => a.id === accountId)?.name;
  const changed =
    last &&
    previous &&
    last.currency === previous.currency &&
    last.amount !== previous.amount;
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="flex-row items-center gap-3 pr-16">
          {icon}
          <div className="min-w-0">
            <SheetTitle className="wrap-anywhere">
              {recurringItemName(item)}
            </SheetTitle>
            <SheetDescription>
              {suggested ? "Suggested by Lunch Money" : frequency(c)}
            </SheetDescription>
          </div>
        </SheetHeader>
        <div className="space-y-6 px-6 pb-8">
          <dl className="space-y-3">
            <Fact label="Group">
              <Select
                disabled={!editable}
                value={override ?? "auto"}
                onValueChange={(value) => {
                  if (value)
                    onGroupChange(
                      expenseGroups.find((group) => group === value)
                    );
                }}
              >
                <SelectTrigger size="sm" aria-label="Expense group">
                  <SelectValue>{() => override ?? automatic}</SelectValue>
                </SelectTrigger>
                <SelectContent
                  alignItemWithTrigger={false}
                  align="end"
                  className="w-max max-w-(--available-width)"
                >
                  <SelectItem value="auto">Automatic ({automatic})</SelectItem>
                  {expenseGroups.map((group) => (
                    <SelectItem key={group} value={group}>
                      {group}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Fact>
            <Fact label={suggested ? frequency(c) : "Scheduled amount"}>
              {money(c.to_base)}
            </Fact>
            {c.currency.toLowerCase() !== primaryCurrency.toLowerCase() && (
              <Fact label="Original amount">
                {formatCurrency(Number(c.amount), c.currency, true)}{" "}
                {c.currency.toUpperCase()}
              </Fact>
            )}
            {next && (
              <Fact
                label={estimated ? "Estimated next payment" : "Next payment"}
              >
                {fullDate(next)}
              </Fact>
            )}
            {accountName && (
              <Fact label={account === last ? "Last paid from" : "Account"}>
                {accountName}
              </Fact>
            )}
            {category && <Fact label="Category">{category}</Fact>}
            {c.start_date && (
              <Fact label="Start date">{fullDate(c.start_date)}</Fact>
            )}
            {c.end_date && (
              <Fact label={c.end_date < today ? "Ended" : "Ends"}>
                {fullDate(c.end_date)}
              </Fact>
            )}
          </dl>
          <section className="border-t pt-5">
            <h3 className="mb-3 font-semibold">Estimated cost</h3>
            <CostSummary
              annual={annual}
              monthly={monthly}
              currency={primaryCurrency}
            />
          </section>
          {!suggested && (
            <section className="border-t pt-5">
              <h3 className="mb-3 font-semibold">Payment history</h3>
              {history === undefined ? (
                <Skeleton className="h-32" />
              ) : history === null ? (
                <ErrorState
                  title="Couldn’t load payments"
                  onRetry={() => {
                    setHistory(undefined);
                    setAttempt((a) => a + 1);
                  }}
                />
              ) : !last ? (
                <p className="text-muted-foreground">
                  No posted payments in the last 12 months.
                </p>
              ) : (
                <>
                  <dl className="mb-4 space-y-2">
                    <Fact label="Paid in the last 12 months">
                      {money(history.total)}
                    </Fact>
                    {changed && (
                      <Fact label="Last payment change">
                        {last.amount > previous.amount ? "+" : "−"}
                        {formatCurrency(
                          Math.abs(last.amount - previous.amount),
                          last.currency,
                          true
                        )}{" "}
                        {last.currency.toUpperCase()}
                      </Fact>
                    )}
                  </dl>
                  <ul className="divide-y border-t">
                    {history.payments.slice(0, limit).map((tx) => (
                      <li
                        key={tx.id}
                        className="flex justify-between gap-3 py-3 tabular-nums"
                      >
                        <span className="text-muted-foreground">
                          {fullDate(tx.date)}
                        </span>
                        <span className="text-right font-medium">
                          {money(tx.base)}
                          {tx.currency.toLowerCase() !==
                            primaryCurrency.toLowerCase() && (
                            <span className="block text-xs text-muted-foreground">
                              {formatCurrency(tx.amount, tx.currency, true)}{" "}
                              {tx.currency.toUpperCase()}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {limit < history.payments.length && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setLimit((n) => n + 12)}
                    >
                      Show more
                    </Button>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
