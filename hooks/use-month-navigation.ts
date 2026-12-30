"use client";

import { useCallback, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { monthKeyOf, prevMonthOf, nextMonthOf } from "@/lib/date-utils";

/** Keep the selected month in the URL so drill-downs and browser history agree. */
export function useMonthNavigation(allowFuture = false) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentKey = monthKeyOf(currentYear, currentMonth);
  const requested = searchParams.get("month");
  const key =
    requested &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(requested) &&
    (allowFuture
      ? requested >= "2000-01" && requested <= "2100-12"
      : requested <= currentKey)
      ? requested
      : currentKey;
  const [year, month] = key.split("-").map(Number);

  const navigate = useCallback(
    (next: { year: number; month: number }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (pathname === "/transactions") params.delete("pages");
      if (pathname === "/recurring") params.delete("date");
      params.set("month", monthKeyOf(next.year, next.month));
      startTransition(() =>
        router.push(`${pathname}?${params}`, { scroll: false })
      );
    },
    [pathname, router, searchParams]
  );

  const onPrev = useCallback(
    () => navigate(prevMonthOf(year, month)),
    [navigate, year, month]
  );
  const onNext = useCallback(() => {
    if (allowFuture || key < currentKey) navigate(nextMonthOf(year, month));
  }, [navigate, year, month, key, currentKey, allowFuture]);
  const onToday = useCallback(
    () => navigate({ year: currentYear, month: currentMonth }),
    [navigate, currentYear, currentMonth]
  );

  return {
    year,
    month,
    pending,
    onSelectMonth: navigate,
    onPrev,
    onNext,
    onToday,
  };
}
