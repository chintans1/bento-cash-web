"use client";

import { useEffect, useState } from "react";
import {
  DEMO_SALARY_PLAN,
  EMPTY_SALARY_PLAN,
  readSalaryPlan,
  SALARY_PLAN_KEY,
  type SalaryPlan,
} from "@/lib/budget";

export function useBudgetPlan(
  connectionId: string | null,
  isDemo: boolean,
  enabled = true
) {
  const scope = enabled ? (isDemo ? "demo" : connectionId) : null;
  const [result, setResult] = useState<{
    scope: string;
    plan: SalaryPlan | null;
  }>();
  const [failedScope, setFailedScope] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const endpoint = `/api/settings/${SALARY_PLAN_KEY}?connectionId=${encodeURIComponent(connectionId ?? "")}`;
  const storageKey = `${SALARY_PLAN_KEY}:demo`;

  useEffect(() => {
    if (scope === null) return;
    const controller = new AbortController();
    async function load(requestedScope: string) {
      try {
        let value: string | null;
        if (isDemo) {
          value = localStorage.getItem(storageKey);
        } else {
          const response = await fetch(endpoint, {
            signal: controller.signal,
            cache: "no-store",
          });
          if (!response.ok) throw new Error();
          ({ value } = (await response.json()) as { value: string | null });
        }
        const next =
          value === null
            ? isDemo
              ? DEMO_SALARY_PLAN
              : EMPTY_SALARY_PLAN
            : readSalaryPlan(value);
        if (!next) throw new Error();
        if (!controller.signal.aborted) {
          setResult({ scope: requestedScope, plan: next });
          setFailedScope(null);
        }
      } catch {
        if (!controller.signal.aborted) setFailedScope(requestedScope);
      }
    }
    void load(scope);
    return () => controller.abort();
  }, [attempt, endpoint, isDemo, storageKey, scope]);

  async function save(next: SalaryPlan) {
    if (scope === null)
      throw new Error("Choose a budget before saving the salary plan.");
    const value = JSON.stringify(next);
    if (isDemo) {
      localStorage.setItem(storageKey, value);
    } else {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ value }),
      });
      if (!response.ok)
        throw new Error("Couldn’t save the salary plan. Try again.");
    }
    setResult({ scope, plan: next });
  }

  return {
    plan: result?.scope === scope ? result.plan : null,
    loadError: scope !== null && failedScope === scope,
    save,
    retry: () => {
      setFailedScope(null);
      setAttempt((current) => current + 1);
    },
  };
}
