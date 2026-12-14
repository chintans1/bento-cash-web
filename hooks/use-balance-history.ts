"use client";

import { useEffect, useState } from "react";
import {
  getBalanceHistory,
  type BalanceHistoryAccount,
} from "@/lib/lunchmoney/client";

/** All balance snapshots, or null while the request is pending. */
export function useBalanceHistory(dataScopeKey: string | null) {
  const [result, setResult] = useState<{
    scope: string;
    history: BalanceHistoryAccount[];
    error: string | null;
  } | null>(null);
  useEffect(() => {
    if (!dataScopeKey) return;
    let cancelled = false;

    getBalanceHistory()
      .then((result) => {
        if (!cancelled)
          setResult({ scope: dataScopeKey, history: result, error: null });
      })
      .catch(() => {
        if (!cancelled) {
          setResult({
            scope: dataScopeKey,
            history: [],
            error: "Could not load balance history. Reload to try again.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dataScopeKey]);

  return result?.scope === dataScopeKey
    ? result
    : { history: null, error: null };
}
