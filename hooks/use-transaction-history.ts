"use client";

import { useEffect, useState } from "react";
import {
  getTransactionsForMonth,
  type Transaction,
} from "@/lib/lunchmoney/client";
import { lastFullMonths } from "@/lib/date-utils";

type History = {
  /** One entry per month, oldest first; null while the requests are out. */
  months: Transaction[][] | null;
  error: string | null;
};

const PENDING: History = { months: null, error: null };

/** Pass a complete-month count (optionally for a calendar year) or a memoized list of report months. */
export function useTransactionHistory(
  range: number | readonly { year: number; month: number }[],
  session: string | null,
  attempt = 0,
  calendarYear?: number
): History {
  const [history, setHistory] = useState<(History & { key: string }) | null>(
    null
  );
  const windowKey =
    typeof range === "number"
      ? `${calendarYear ?? "rolling"}:${range}`
      : range.map(({ year, month }) => `${year}-${month}`).join(",");
  const key = `${session}:${windowKey}:${attempt}`;

  useEffect(() => {
    if (!session) return;

    let cancelled = false;

    async function load() {
      const periods =
        typeof range !== "number"
          ? range
          : calendarYear === undefined
            ? lastFullMonths(range)
            : Array.from({ length: range }, (_, i) => ({
                year: calendarYear,
                month: i + 1,
              }));
      const months: Transaction[][] = [];
      for (let end = periods.length; end > 0 && !cancelled; end -= 6) {
        const chunk = await Promise.all(
          periods
            .slice(Math.max(0, end - 6), end)
            .map(({ year, month }) =>
              getTransactionsForMonth(year, month).then((r) => r.transactions)
            )
        );
        months.unshift(...chunk);
      }
      return months;
    }

    void load()
      .then((months) => {
        if (!cancelled) setHistory({ key, months, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setHistory({
          key,
          months: null,
          error:
            err instanceof Error ? err.message : "Could not load transactions",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [calendarYear, range, key, session]);

  return history?.key === key ? history : PENDING;
}
