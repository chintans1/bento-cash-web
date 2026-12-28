"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/use-auth";

export function useConnectionSetting(key: string, defaultValue: string) {
  const { activeConnection, isDemo } = useAuth();
  const scope = isDemo ? "demo" : (activeConnection?.id ?? null);
  const [stored, setStored] = useState<{
    scope: string;
    key: string;
    value: string;
    failed?: boolean;
    saveFailed?: boolean;
    saving?: boolean;
  } | null>(null);
  const revision = useRef(0);
  const writeQueue = useRef(Promise.resolve());

  useEffect(() => {
    if (!scope) return;
    if (scope === "demo") {
      const value = localStorage.getItem(`${key}:demo`) ?? defaultValue;
      const timeout = window.setTimeout(
        () => setStored({ scope, key, value }),
        0
      );
      return () => window.clearTimeout(timeout);
    }

    let cancelled = false;
    const startingRevision = revision.current;
    fetch(
      `/api/settings/${encodeURIComponent(key)}?connectionId=${encodeURIComponent(scope)}`
    )
      .then(async (response) => {
        if (!response.ok) throw new Error("Couldn't load setting");
        return (await response.json()) as { value: string | null };
      })
      .then(({ value }) => {
        if (!cancelled && revision.current === startingRevision) {
          setStored({ scope, key, value: value ?? defaultValue });
        }
      })
      .catch(() => {
        if (!cancelled && revision.current === startingRevision) {
          setStored({ scope, key, value: defaultValue, failed: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [defaultValue, key, scope]);

  function setValue(value: string) {
    if (!scope) return;
    revision.current += 1;
    const previous =
      stored?.scope === scope && stored.key === key
        ? stored.value
        : defaultValue;
    const write = { scope, key, value, saving: true };
    setStored(write);
    function finish(ok: boolean) {
      setStored((current) =>
        current === write
          ? {
              scope: write.scope,
              key,
              value: ok ? value : previous,
              saveFailed: !ok,
            }
          : current
      );
    }
    if (scope === "demo") {
      try {
        localStorage.setItem(`${key}:demo`, value);
        finish(true);
      } catch {
        finish(false);
      }
      return;
    }
    writeQueue.current = writeQueue.current
      .catch(() => undefined)
      .then(async () => {
        const response = await fetch(
          `/api/settings/${encodeURIComponent(key)}?connectionId=${encodeURIComponent(scope)}`,
          {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ value }),
          }
        );
        finish(response.ok);
      })
      .catch(() => finish(false));
  }

  const current = stored?.scope === scope && stored.key === key ? stored : null;
  return {
    saving: current?.saving,
    loadFailed: current?.failed,
    saveFailed: current?.saveFailed,
    ready: stored?.scope === scope && stored.key === key && !stored.failed,
    value:
      stored?.scope === scope && stored.key === key
        ? stored.value
        : defaultValue,
    setValue,
  };
}
