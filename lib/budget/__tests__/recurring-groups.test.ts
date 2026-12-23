import { expect, it } from "vitest";
import type { RecurringItem } from "@/lib/lunchmoney/client";
import { inferGroup, readGroups } from "../recurring-groups";
import { filterCalendar, recurringCalendar } from "../recurring-calendar";
import { activeCosts } from "../recurring-insights";
const item = {
  id: 1,
  status: "reviewed",
  overrides: {},
  transaction_criteria: {
    payee: "Property Management",
    to_base: 1200,
    quantity: 1,
    granularity: "month",
  },
  matches: { expected_occurrence_dates: ["2026-12-01"] },
} as RecurringItem;
it("uses category and parent names, leaving ambiguous merchants in Other", () => {
  expect(inferGroup(item, "Rent")).toBe("Housing");
  expect(inferGroup(item, "Utilities", "Housing")).toBe("Housing");
  expect(inferGroup(item, "Car rent")).toBe("Other");
  expect(inferGroup(item, "Current account")).toBe("Other");
  expect(inferGroup(item, "Memberships")).toBe("Subscriptions");
  expect(inferGroup({ ...item, overrides: { payee: "Disney+" } })).toBe(
    "Subscriptions"
  );
  expect(inferGroup({ ...item, overrides: { payee: "Disney World" } })).toBe(
    "Other"
  );
});
it("keeps rent out of subscription totals and shared calendar dates", () => {
  const netflix = {
    ...item,
    id: 2,
    transaction_criteria: {
      ...item.transaction_criteria,
      payee: "Netflix",
      to_base: 15,
    },
  };
  const all = recurringCalendar([item, netflix], [], "2026-12", "2026-12-01");
  const filtered = filterCalendar(
    all,
    (i) => inferGroup(i) === "Subscriptions"
  );
  expect(filtered.remaining).toBe(15);
  expect(filtered.days.get("2026-12-01")).toHaveLength(1);
  expect(activeCosts([...filtered.byId.values()], "2026-12-01").annual).toBe(
    180
  );
  expect(all.remaining).toBe(1215);
});
it("accepts only known group overrides keyed by schedule ID", () => {
  expect(readGroups('{"1":"Housing","2":"invalid","bad":"Other"}')).toEqual({
    1: "Housing",
  });
  expect(readGroups("invalid")).toEqual({});
});
