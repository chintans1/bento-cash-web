import { expect, it } from "vitest";
import type { RecurringItem, Transaction } from "@/lib/lunchmoney/client";
import { groupPaymentDays, recurringCalendar } from "../recurring-calendar";

const item = {
  id: 1,
  status: "reviewed",
  transaction_criteria: { payee: "Rent", to_base: 100 },
  overrides: { category_id: 7 },
  matches: { expected_occurrence_dates: ["2026-12-10", "2026-12-20"] },
} as RecurringItem;
const logo = "https://plaid-merchant-logos.plaid.com/example.png";
const tx = {
  id: 11,
  date: "2026-12-09",
  recurring_id: 1,
  to_base: 95,
  category_id: 4,
  plaid_metadata: JSON.stringify({ logo_url: logo }),
} as unknown as Transaction;
it("separates actual posted amounts from pending scheduled expenses", () => {
  const result = recurringCalendar(
    [item],
    [tx, { ...tx, id: 12, date: "2026-12-20", is_pending: true }],
    "2026-12",
    "2027-01-01"
  );
  expect(result.paidTotal).toBe(95);
  expect(result.remaining).toBe(100);
  expect(result.categories.get(1)).toBe(7);
  expect(result.days.get(tx.date)?.[0].paid).toBe(true);
});
it("uses earlier charges only for icons on a future calendar", () => {
  const result = recurringCalendar(
    [{ ...item, overrides: {} }],
    [{ ...tx, date: "2026-11-09" }],
    "2026-12",
    "2026-11-20"
  );
  expect(result.logos.get(1)).toBe(logo);
  expect(result.categories.get(1)).toBe(4);
  expect(result.paidTotal).toBe(0);
  expect(result.remaining).toBe(200);
});
it("groups bills on the same date and skips suggestions", () => {
  const result = recurringCalendar(
    [item, { ...item, id: 2 }, { ...item, id: 3, status: "suggested" }],
    [],
    "2026-12",
    "2026-12-01"
  );
  expect(result.days.get("2026-12-10")).toHaveLength(2);
  expect(result.remaining).toBe(400);
});

it("keeps same-day charges together within their payment status", () => {
  const bill = {
    id: 1,
    key: "a",
    payee: "Example",
    date: "2026-12-24",
    amount: 10,
    paid: false,
  };
  const posted = { ...bill, key: "b", paid: true, amount: 5 };
  const other = { ...bill, key: "c", id: 2, amount: 12 };
  const later = { ...bill, key: "d", date: "2026-12-25" };
  expect(groupPaymentDays([bill, posted, other, later])).toEqual({
    due: { days: [[bill, other], [later]], total: 32 },
    paid: { days: [[posted]], total: 5 },
  });
});
