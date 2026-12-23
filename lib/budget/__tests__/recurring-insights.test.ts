import { upcomingBills } from "../recurring-insights";
import { it, expect } from "vitest";
import type { RecurringItem, Transaction } from "@/lib/lunchmoney/client";
import {
  activeCosts,
  costEstimate,
  nextOccurrence,
  reviewItems,
  frequency,
} from "../recurring-insights";
import {
  paymentHistory,
  historyStart,
} from "@/lib/lunchmoney/recurring-history";

const item = {
  id: 1,
  status: "reviewed",
  transaction_criteria: {
    payee: "Studio",
    amount: "120",
    currency: "usd",
    to_base: 120,
    granularity: "month",
    quantity: 1,
    anchor_date: "2026-01-31",
  },
  overrides: {},
} as RecurringItem;
const c = item.transaction_criteria;
it("keeps month-end anchors through February and respects contract dates", () => {
  expect(nextOccurrence(c, "2026-02-01")).toBe("2026-02-28");
  expect(nextOccurrence(c, "2026-03-01")).toBe("2026-03-31");
  expect(
    nextOccurrence({ ...c, end_date: "2026-03-30" }, "2026-03-01")
  ).toBeNull();
  expect(nextOccurrence({ ...c, start_date: "2026-04-20" }, "2026-03-01")).toBe(
    "2026-04-30"
  );
});
it("normalizes annual and multiweek estimates", () => {
  expect(costEstimate({ ...c, granularity: "year" })).toEqual({
    annual: 120,
    monthly: 10,
  });
  const fortnight = { ...c, granularity: "week" as const, quantity: 2 };
  expect(frequency(fortnight)).toBe("Every 2 weeks");
  expect(costEstimate(fortnight).annual).toBe(3120);
  expect(nextOccurrence(fortnight, "2026-02-01")).toBe("2026-02-14");
});
it("separates suggestions, expired schedules and different currencies from duplicate candidates", () => {
  const review = reviewItems(
    [
      item,
      {
        ...item,
        id: 2,
        transaction_criteria: {
          ...c,
          payee: "STUDIO!",
          end_date: "2026-03-12",
        },
      },
      { ...item, id: 3, status: "suggested" },
      { ...item, id: 4, transaction_criteria: { ...c, currency: "cad" } },
      {
        ...item,
        id: 5,
        transaction_criteria: { ...c, end_date: "2026-02-01" },
      },
    ],
    "2026-03-01"
  );
  expect(review.duplicates.map((i) => i.id)).toEqual([1, 2]);
  expect(review.ending.map((i) => i.id)).toEqual([2]);
  expect(review.suggested.map((i) => i.id)).toEqual([3]);
});
it("uses only the selected schedule's posted payments in the trailing year", () => {
  const tx = {
    id: 1,
    recurring_id: 1,
    date: "2026-03-01",
    amount: "100",
    to_base: 120,
    currency: "usd",
  } as Transaction;
  const end = "2026-12-23";
  expect(historyStart(end)).toBe("2025-12-24");
  const result = paymentHistory(
    [
      tx,
      { ...tx, id: 2, date: end },
      { ...tx, date: "2025-12-23" },
      { ...tx, is_pending: true },
      { ...tx, recurring_id: 2 },
      { ...tx, status: "delete_pending" },
      { ...tx, to_base: -1 },
    ],
    1,
    end
  );
  expect(result.total).toBe(240);
  expect(result.payments.map((p) => p.id)).toEqual([2, 1]);
});

it("includes today and six more days across the year boundary", () => {
  const result = upcomingBills(
    "2026-12-29",
    [
      { date: "2026-12-28", amount: 5 },
      { date: "2026-12-29", amount: 10 },
    ],
    [
      { date: "2027-01-04", amount: 15 },
      { date: "2027-01-05", amount: 20 },
    ]
  );
  expect(result.total).toBe(25);
  expect(result.bills).toHaveLength(2);
});

it("annualizes active expenses once per schedule, including off-month bills", () => {
  const items: RecurringItem[] = [
    item,
    { ...item, id: 2, transaction_criteria: { ...c, granularity: "year" } },
    { ...item, id: 3, status: "suggested" },
    { ...item, id: 4, transaction_criteria: { ...c, to_base: -120 } },
    {
      ...item,
      id: 5,
      transaction_criteria: { ...c, start_date: "2027-01-01" },
    },
    { ...item, id: 6, transaction_criteria: { ...c, end_date: "2026-12-22" } },
  ];
  expect(activeCosts(items, "2026-12-23")).toEqual({
    annual: 1560,
    monthly: 130,
  });
});
