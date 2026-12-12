export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function isCurrentOrFutureMonth(year: number, month: number): boolean {
  const now = new Date();
  return (
    year > now.getFullYear() ||
    (year === now.getFullYear() && month >= now.getMonth() + 1)
  );
}

export function prevMonthOf(
  year: number,
  month: number
): { year: number; month: number } {
  return month === 1
    ? { year: year - 1, month: 12 }
    : { year, month: month - 1 };
}

/** Compare complete months or an equal number of calendar days for the current month. */
export function spendingComparisonPeriod(
  year: number,
  month: number,
  today: Date
) {
  const previous = prevMonthOf(year, month);
  const monthToDate =
    year === today.getFullYear() && month === today.getMonth() + 1;
  const days = monthToDate
    ? Math.min(
        today.getDate(),
        new Date(previous.year, previous.month, 0).getDate()
      )
    : null;
  const endOfPeriod = (period: { year: number; month: number }) =>
    days === null
      ? undefined
      : `${monthKeyOf(period.year, period.month)}-${String(days).padStart(2, "0")}`;

  return {
    previous,
    days,
    currentThrough: endOfPeriod({ year, month }),
    previousThrough: endOfPeriod(previous),
  };
}

export function nextMonthOf(
  year: number,
  month: number
): { year: number; month: number } {
  return month === 12
    ? { year: year + 1, month: 1 }
    : { year, month: month + 1 };
}

/** "2026-08" for August 2026 — the key format LM's balance history uses. */
export function monthKeyOf(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** "August 2026" from a YYYY-MM key. */
export function formatFullMonthKey(key: string): string {
  const [year, month] = key.split("-");
  return `${MONTH_NAMES[Number(month) - 1]} ${year}`;
}

/** "Aug 2026" from a YYYY-MM key. */
export function formatMonthKey(key: string): string {
  const [year, month] = key.split("-");
  return `${MONTH_NAMES[Number(month) - 1].slice(0, 3)} ${year}`;
}

/** The `count` complete months before the current one, oldest first. */
export function lastFullMonths(
  count: number
): { year: number; month: number }[] {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - count + i, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });
}
