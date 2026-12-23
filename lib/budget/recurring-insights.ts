import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  format,
  isValid,
  parseISO,
} from "date-fns";
import type { RecurringItem } from "@/lib/lunchmoney/client";
import { recurringItemName } from "@/lib/lunchmoney/transaction-structure";

type Criteria = RecurringItem["transaction_criteria"];
const labels = {
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
  year: "Yearly",
};
export function frequency({ granularity, quantity }: Criteria) {
  return quantity === 1
    ? labels[granularity]
    : `Every ${quantity} ${granularity}s`;
}
export function costEstimate({ granularity, quantity, to_base }: Criteria) {
  const annual =
    (to_base * { day: 365, week: 52, month: 12, year: 1 }[granularity]) /
    quantity;
  return { annual, monthly: annual / 12 };
}

export function activeCosts(items: RecurringItem[], today: string) {
  let annual = 0;
  for (const item of items) {
    const c = item.transaction_criteria;
    if (
      item.status !== "reviewed" ||
      !(c.to_base > 0) ||
      !(c.quantity > 0) ||
      (c.start_date && c.start_date > today) ||
      (c.end_date && c.end_date < today)
    )
      continue;
    const estimate = costEstimate(c);
    if (Number.isFinite(estimate.annual)) annual += estimate.annual;
  }
  return { annual, monthly: annual / 12 };
}

// Always step from the anchor so a short February doesn't shift a 31st schedule.
export function nextOccurrence(c: Criteria, from: string) {
  const anchor = parseISO(c.anchor_date);
  const start = parseISO(
    c.start_date && c.start_date > from ? c.start_date : from
  );
  if (!isValid(anchor) || !isValid(start) || !(c.quantity > 0)) return null;
  const monthly = c.granularity === "month" || c.granularity === "year";
  const step =
    c.quantity *
    (c.granularity === "year" ? 12 : c.granularity === "week" ? 7 : 1);
  const distance = monthly
    ? differenceInCalendarMonths(start, anchor)
    : differenceInCalendarDays(start, anchor);
  const advance = monthly ? addMonths : addDays;
  const offset = Math.floor(distance / step) * step;
  let date = advance(anchor, offset);
  if (date < start) date = advance(anchor, offset + step);
  const key = format(date, "yyyy-MM-dd");
  return c.end_date && key > c.end_date ? null : key;
}

function suggestionRank(item: RecurringItem) {
  return [
    item.updated_at ?? item.created_at ?? "",
    item.transaction_criteria.anchor_date,
    item.created_at,
    String(item.id).padStart(16, "0"),
  ].join("|");
}

export function reviewItems(
  items: Iterable<RecurringItem>,
  today: string,
  includes: (item: RecurringItem) => boolean = () => true
) {
  // Price changes often produce several suggestions for a single service.
  // Keep reviewed schedules intact, including their separate duplicate check.
  const candidates = new Map<string, RecurringItem>();
  const active = new Set<string>();
  const ending: RecurringItem[] = [];
  const buckets = new Map<string, RecurringItem[]>();
  const cutoff = format(addDays(parseISO(today), 30), "yyyy-MM-dd");
  for (const item of items) {
    const c = item.transaction_criteria;
    if (!(c.to_base > 0) || (c.end_date && c.end_date < today)) continue;
    const name = recurringItemName(item)
      .normalize("NFKC")
      .toLowerCase()
      .replace(/\+/g, "plus")
      .replace(/[^\p{L}\p{N}]/gu, "");
    const schedule = JSON.stringify([
      name || item.id,
      c.currency?.toLowerCase(),
      c.quantity,
      c.granularity,
    ]);
    if (item.status === "suggested") {
      const previous = candidates.get(schedule);
      if (!previous || suggestionRank(item) > suggestionRank(previous))
        candidates.set(schedule, item);
      continue;
    }
    if (!c.start_date || c.start_date <= today) active.add(schedule);
    if (!includes(item)) continue;
    if (c.end_date && c.end_date <= cutoff) ending.push(item);
    if (c.start_date && c.start_date > today) continue;
    if (!name || !(Number(c.amount) > 0)) continue;
    const key = JSON.stringify([
      name,
      c.currency,
      Number(c.amount),
      c.quantity,
      c.granularity,
    ]);
    const group = buckets.get(key) ?? [];
    group.push(item);
    buckets.set(key, group);
  }
  const suggested: RecurringItem[] = [];
  for (const [schedule, item] of candidates)
    if (!active.has(schedule) && includes(item)) suggested.push(item);
  const duplicates = [...buckets.values()]
    .filter((group) => group.length > 1)
    .flat();
  return { suggested, ending, duplicates };
}

export function weekEnd(today: string) {
  return format(addDays(parseISO(today), 6), "yyyy-MM-dd");
}

export function upcomingBills<T extends { date: string; amount: number }>(
  today: string,
  rows: T[],
  extra: T[] = []
) {
  const end = weekEnd(today);
  const bills: T[] = [];
  let total = 0;
  for (const list of [rows, extra]) {
    for (const bill of list) {
      if (bill.date < today || bill.date > end) continue;
      bills.push(bill);
      total += bill.amount;
    }
  }
  return { bills, total };
}
