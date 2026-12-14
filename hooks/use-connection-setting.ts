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
    loadFailed?: boolean;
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
          setStored({ scope, key, value: defaultValue, loadFailed: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [defaultValue, key, scope]);

  async function setValue(value: string) {
    if (!scope) return false;
    const request = ++revision.current;
    const previous =
      stored?.scope === scope && stored.key === key
        ? stored.value
        : defaultValue;
    setStored({ scope, key, value });
    try {
      if (scope === "demo") {
        localStorage.setItem(`${key}:demo`, value);
      } else {
        const write = writeQueue.current.then(async () => {
          const response = await fetch(
            `/api/settings/${encodeURIComponent(key)}?connectionId=${encodeURIComponent(scope)}`,
            {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ value }),
            }
          );
          if (!response.ok) throw new Error("Couldn't save setting");
        });
        writeQueue.current = write.catch(() => undefined);
        await write;
      }
      return true;
    } catch {
      if (request === revision.current) {
        setStored((current) =>
          current?.scope === scope && current.key === key
            ? { scope, key, value: previous }
            : current
        );
      }
      return false;
    }
  }

  const loaded = stored?.scope === scope && stored.key === key;
  return {
    loaded,
    loadFailed: loaded && stored.loadFailed,
    value: loaded ? stored.value : defaultValue,
    setValue,
  };
}
