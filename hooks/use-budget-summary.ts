"use client";

import { useEffect, useMemo, useState } from "react";
import type { CategoryGroupEntry } from "@/lib/lunchmoney/analytics";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import { summarizeMonthlyBudget } from "@/lib/lunchmoney/monthly-budget";
import {
  getBudgetSummary,
  type AlignedSummaryResponse,
} from "@/lib/lunchmoney/client";

export function useBudgetSummary(
  year: number,
  month: number,
  scope: string | null
) {
  const key = scope === null ? null : JSON.stringify([scope, year, month]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    attempt: number;
    summary?: AlignedSummaryResponse;
  }>();

  useEffect(() => {
    if (key === null) return;
    let stale = false;
    getBudgetSummary(year, month).then(
      (summary) => {
        if (!stale) setResult({ key, attempt, summary });
      },
      () => {
        if (!stale) setResult({ key, attempt });
      }
    );
    return () => {
      stale = true;
    };
  }, [key, attempt, year, month]);

  const current =
    result?.key === key && result.attempt === attempt ? result : undefined;
  return {
    summary: result?.key === key ? result.summary : undefined,
    loading: key !== null && !current,
    error: !!current && !current.summary,
    retry: () => setAttempt((value) => value + 1),
  };
}

export function useMonthlyBudget(
  year: number,
  month: number,
  scope: string | null,
  categoryMap: ReadonlyMap<number, CategoryInfo>,
  catGroups: CategoryGroupEntry[]
) {
  const { summary, loading, error } = useBudgetSummary(year, month, scope);
  const monthlyBudget = useMemo(
    () =>
      summary ? summarizeMonthlyBudget(summary, categoryMap, catGroups) : null,
    [summary, categoryMap, catGroups]
  );
  return { monthlyBudget, loading, error };
}
