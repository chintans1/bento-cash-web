"use client";

import { useState, useEffect, useMemo } from "react";
import { upcomingBills, weekEnd } from "@/lib/budget/recurring-insights";
import { ChevronDown } from "lucide-react";
import { getRecurringItems, type RecurringItem } from "@/lib/lunchmoney/client";
import { scheduledBills } from "@/lib/budget/scheduled-bills";
import { formatCurrency, formatShortDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import type { recurringCalendar } from "@/lib/budget/recurring-calendar";

type Bill = Pick<
  ReturnType<typeof recurringCalendar>["rows"][number],
  "id" | "date" | "amount" | "payee"
>;

export function Upcoming({
  today,
  rows,
  includes,
  currency,
}: {
  today: string;
  rows: Bill[];
  includes: (item: RecurringItem) => boolean;
  currency: string;
}) {
  const end = weekEnd(today);
  const month = end.slice(0, 7);
  const crosses = month !== today.slice(0, 7);
  const [extra, setExtra] = useState<RecurringItem[] | null>();
  const [attempt, setAttempt] = useState(0);
  const [limit, setLimit] = useState(7);
  useEffect(() => {
    if (!crosses) return;
    let active = true;
    const [year, m] = month.split("-").map(Number);
    getRecurringItems({ year, month: m }).then(
      (items) => {
        if (active) setExtra(items);
      },
      () => {
        if (active) setExtra(null);
      }
    );
    return () => {
      active = false;
    };
  }, [crosses, month, today, attempt]);
  const { bills, total } = useMemo(
    () =>
      upcomingBills(
        today,
        rows,
        extra
          ? scheduledBills(extra.filter(includes), [], null, today, month)
          : []
      ),
    [today, rows, extra, includes, month]
  );
  if (crosses && !extra)
    return extra === null ? (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setExtra(undefined);
          setAttempt((n) => n + 1);
        }}
      >
        Retry next seven days
      </Button>
    ) : null;
  if (!bills.length)
    return (
      <div className="mt-3 flex justify-between text-sm">
        <span className="text-muted-foreground">Next 7 days</span>
        <span className="font-medium tabular-nums">
          {formatCurrency(0, currency, true)}
        </span>
      </div>
    );
  return (
    <details className="group/week mt-3 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm focus-visible:outline-ring">
        <span className="mr-auto text-muted-foreground">Next 7 days</span>
        <span className="font-medium tabular-nums">
          {formatCurrency(total, currency, true)}
        </span>
        <ChevronDown className="size-4 text-muted-foreground group-open/week:rotate-180" />
      </summary>
      <ul className="mt-2 space-y-2">
        {bills.slice(0, limit).map((bill) => (
          <li key={bill.id + "-" + bill.date} className="flex gap-2 text-xs">
            <span className="shrink-0 text-muted-foreground">
              {formatShortDate(bill.date)}
            </span>
            <span className="mr-auto truncate">{bill.payee}</span>
            <span className="tabular-nums">
              {formatCurrency(bill.amount, currency, true)}
            </span>
          </li>
        ))}
      </ul>
      {limit < bills.length && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLimit((n) => n + 7)}
        >
          Show more
        </Button>
      )}
    </details>
  );
}
