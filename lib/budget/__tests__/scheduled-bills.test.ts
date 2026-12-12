import { describe, expect, it } from "vitest";
import type { RecurringItem } from "@/lib/lunchmoney/client";
import { scheduledBills } from "../scheduled-bills";

const item = {
  id: 10,
  status: "reviewed",
  transaction_criteria: { payee: "Lessons", to_base: 40 },
  overrides: { category_id: 7 },
  matches: {
    expected_occurrence_dates: ["2026-12-17", "2026-12-10", "2027-01-07"],
  },
} as RecurringItem;
const charge = {
  date: "2026-12-09",
  recurring_id: 10,
  category_id: 7,
  status: "reviewed",
  is_pending: false,
} as const;
const ids = new Set([2, 7]);
const today = "2026-12-12";

describe("scheduled budget expenses", () => {
  it("removes only the posted occurrence even after a category change", () => {
    expect(
      scheduledBills([item], [{ ...charge, category_id: 8 }], ids, today)
    ).toEqual([{ id: 10, date: "2026-12-17", payee: "Lessons", amount: 40 }]);
  });
  it("keeps pending and future charges in date order without duplicating them", () => {
    expect(
      scheduledBills(
        [{ ...item, overrides: {} }],
        [
          { ...charge, is_pending: true },
          { ...charge, date: "2026-12-17" },
        ],
        ids,
        today
      ).map((b) => b.date)
    ).toEqual(["2026-12-10", "2026-12-17"]);
  });
  it("excludes other categories, suggestions and income", () => {
    expect(
      scheduledBills(
        [
          { ...item, overrides: { category_id: 3 } },
          { ...item, status: "suggested" },
          {
            ...item,
            transaction_criteria: {
              ...item.transaction_criteria,
              to_base: -10,
            },
          },
        ],
        [],
        ids,
        today
      )
    ).toEqual([]);
  });
  it("clears the schedule once all charges post", () => {
    expect(
      scheduledBills(
        [item],
        [charge, { ...charge, date: "2026-12-17" }],
        ids,
        "2026-12-18"
      )
    ).toEqual([]);
  });
});
