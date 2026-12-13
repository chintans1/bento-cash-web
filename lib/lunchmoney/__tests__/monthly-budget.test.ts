import { describe, expect, it } from "vitest";
import type { AlignedSummaryResponse } from "../client";
import {
  formatEditableBudgetAmount,
  monthlyBudgetAmount,
  monthlyBudgetOccurrence,
  previewBudgetAmount,
  recurringOnlyBudgetCandidates,
  summarizeMonthlyBudget,
} from "../monthly-budget";

type SummaryCategory = AlignedSummaryResponse["categories"][number];

function categoryWith(
  overrides: Omit<Partial<SummaryCategory>, "totals"> & {
    totals?: Partial<SummaryCategory["totals"]>;
  } = {}
): SummaryCategory {
  return {
    category_id: 10,
    ...overrides,
    totals: {
      other_activity: 0,
      recurring_activity: 0,
      budgeted: null,
      recurring_expected: 0,
      recurring_remaining: 0,
      ...overrides.totals,
    },
  };
}

function decemberOccurrence(
  overrides: Partial<NonNullable<SummaryCategory["occurrences"]>[number]> = {}
): NonNullable<SummaryCategory["occurrences"]>[number] {
  return {
    in_range: true,
    start_date: "2026-12-01",
    end_date: "2026-12-31",
    other_activity: 0,
    recurring_activity: 0,
    budgeted: null,
    budgeted_amount: null,
    budgeted_currency: null,
    notes: null,
    ...overrides,
  };
}

describe("monthlyBudgetAmount", () => {
  it("reads the numeric budgeted amount from the matching month occurrence", () => {
    const category = categoryWith({
      totals: { budgeted: 600 },
      occurrences: [
        decemberOccurrence({
          budgeted: 600,
          budgeted_amount: "600.0000",
          budgeted_currency: "usd",
        }),
      ],
    });
    const occurrence = monthlyBudgetOccurrence(category, 2026, 12);
    expect(monthlyBudgetAmount(category, occurrence)).toBe(600);
  });

  it("falls back to occurrence.budgeted_amount or totals.budgeted when occurrence.budgeted is null", () => {
    const fromAmountString = categoryWith({
      totals: { budgeted: 450 },
      occurrences: [
        decemberOccurrence({
          budgeted_amount: "450.2500",
          budgeted_currency: "usd",
        }),
      ],
    });
    expect(
      monthlyBudgetAmount(
        fromAmountString,
        monthlyBudgetOccurrence(fromAmountString, 2026, 12)
      )
    ).toBe(450.25);

    const fromTotals = categoryWith({
      totals: { budgeted: 320 },
      occurrences: [decemberOccurrence()],
    });
    expect(
      monthlyBudgetAmount(
        fromTotals,
        monthlyBudgetOccurrence(fromTotals, 2026, 12)
      )
    ).toBe(320);
  });

  it("preserves an explicit zero budget and returns null when unbudgeted", () => {
    const zeroBudget = categoryWith({
      totals: { budgeted: 0 },
      occurrences: [
        decemberOccurrence({
          budgeted: 0,
          budgeted_amount: "0.0000",
          budgeted_currency: "usd",
        }),
      ],
    });
    expect(
      monthlyBudgetAmount(
        zeroBudget,
        monthlyBudgetOccurrence(zeroBudget, 2026, 12)
      )
    ).toBe(0);

    const unbudgeted = categoryWith({
      occurrences: [decemberOccurrence()],
    });
    expect(
      monthlyBudgetAmount(
        unbudgeted,
        monthlyBudgetOccurrence(unbudgeted, 2026, 12)
      )
    ).toBeNull();
  });
});

describe("recurringOnlyBudgetCandidates", () => {
  it("selects recurring-only eligible expense categories and preserves notes and currency", () => {
    const summary: AlignedSummaryResponse = {
      aligned: true,
      categories: [
        categoryWith({
          category_id: 1,
          totals: { recurring_expected: 145.98000000000002 },
          occurrences: [
            decemberOccurrence({
              budgeted_currency: "usd",
              notes: "Internet + phone",
            }),
          ],
        }),
        categoryWith({
          category_id: 2,
          totals: { recurring_expected: 50 },
          occurrences: [decemberOccurrence()],
        }),
      ],
    };
    const categories = new Map([
      [1, {}],
      [2, {}],
    ]);

    expect(
      recurringOnlyBudgetCandidates(summary, categories, 2026, 12, "USD")
    ).toEqual([
      {
        categoryId: 1,
        startDate: "2026-12-01",
        amount: 145.98,
        currency: "usd",
        notes: "Internet + phone",
      },
      {
        categoryId: 2,
        startDate: "2026-12-01",
        amount: 50,
        notes: null,
      },
    ]);
  });

  it("skips budgeted, non-recurring, non-expense, excluded, foreign-currency, and non-monthly categories", () => {
    const summary: AlignedSummaryResponse = {
      aligned: true,
      categories: [
        // Already budgeted (non-zero)
        categoryWith({
          category_id: 1,
          totals: { budgeted: 100, recurring_expected: 100 },
          occurrences: [decemberOccurrence({ budgeted: 100 })],
        }),
        // Explicitly budgeted at 0
        categoryWith({
          category_id: 2,
          totals: { budgeted: 0, recurring_expected: 40 },
          occurrences: [decemberOccurrence({ budgeted: 0 })],
        }),
        // No recurring expected
        categoryWith({
          category_id: 3,
          totals: { recurring_expected: 0 },
          occurrences: [decemberOccurrence()],
        }),
        // Group, income, excluded from totals, excluded from budget
        categoryWith({
          category_id: 4,
          totals: { recurring_expected: 200 },
          occurrences: [decemberOccurrence()],
        }),
        categoryWith({
          category_id: 5,
          totals: { recurring_expected: 5000 },
          occurrences: [decemberOccurrence()],
        }),
        categoryWith({
          category_id: 6,
          totals: { recurring_expected: 80 },
          occurrences: [decemberOccurrence()],
        }),
        categoryWith({
          category_id: 7,
          totals: { recurring_expected: 80 },
          occurrences: [decemberOccurrence()],
        }),
        // Different currency
        categoryWith({
          category_id: 8,
          totals: { recurring_expected: 60 },
          occurrences: [decemberOccurrence({ budgeted_currency: "eur" })],
        }),
        // Split / non-monthly occurrence
        categoryWith({
          category_id: 9,
          totals: { recurring_expected: 75 },
          occurrences: [
            decemberOccurrence({ end_date: "2026-12-15" }),
            decemberOccurrence({ start_date: "2026-12-16" }),
          ],
        }),
        // Not in leafIds
        categoryWith({
          category_id: 10,
          totals: { recurring_expected: 90 },
          occurrences: [decemberOccurrence()],
        }),
      ],
    };
    const categories = new Map([
      [1, {}],
      [2, {}],
      [3, {}],
      [4, { is_group: true }],
      [5, { is_income: true }],
      [6, { exclude_from_totals: true }],
      [7, { exclude_from_budget: true }],
      [8, {}],
      [9, {}],
      [10, {}],
    ]);

    expect(
      recurringOnlyBudgetCandidates(
        summary,
        categories,
        2026,
        12,
        "usd",
        new Set([1, 2, 3, 4, 5, 6, 7, 8, 9])
      )
    ).toEqual([]);
  });

  it("returns an empty list when the budget summary is missing or unaligned", () => {
    const unaligned: AlignedSummaryResponse = {
      aligned: false,
      categories: [
        categoryWith({
          category_id: 1,
          totals: { recurring_expected: 120 },
          occurrences: [decemberOccurrence()],
        }),
      ],
    };
    const categories = new Map([[1, {}]]);

    expect(
      recurringOnlyBudgetCandidates(undefined, categories, 2026, 12, "usd")
    ).toEqual([]);
    expect(
      recurringOnlyBudgetCandidates(unaligned, categories, 2026, 12, "usd")
    ).toEqual([]);
  });
});

describe("formatEditableBudgetAmount", () => {
  it("formats non-negative numbers cleanly for the budget input", () => {
    expect(formatEditableBudgetAmount(500)).toBe("500");
    expect(formatEditableBudgetAmount(125.5)).toBe("125.5");
    expect(formatEditableBudgetAmount(145.98000000000002)).toBe("145.98");
    expect(formatEditableBudgetAmount(0)).toBe("0");
    expect(formatEditableBudgetAmount(null)).toBe("");
    expect(formatEditableBudgetAmount(undefined)).toBe("");
    expect(formatEditableBudgetAmount(-10)).toBe("");
  });
});

describe("previewBudgetAmount", () => {
  it("replaces only the target category budgeted total", () => {
    const summary: AlignedSummaryResponse = {
      aligned: true,
      categories: [
        categoryWith({ category_id: 1, totals: { budgeted: 100 } }),
        categoryWith({ category_id: 2, totals: { budgeted: 200 } }),
      ],
    };
    const updated = previewBudgetAmount(summary, 2, 350);
    expect(updated.categories[0].totals.budgeted).toBe(100);
    expect(updated.categories[1].totals.budgeted).toBe(350);
  });
});

it("counts remaining recurring income once across an income group and its categories", () => {
  const categoryMap = new Map([
    [10, { name: "Income", is_income: true, exclude_from_totals: false }],
    [11, { name: "Paycheck", is_income: true, exclude_from_totals: false }],
    [12, { name: "Rent", is_income: false, exclude_from_totals: false }],
  ]);
  const budget = summarizeMonthlyBudget(
    {
      aligned: true,
      categories: [10, 11, 12].map((id) =>
        categoryWith({
          category_id: id,
          totals: { recurring_expected: 2000, recurring_remaining: 1000 },
        })
      ),
    },
    categoryMap,
    [
      {
        groupId: 10,
        groupName: "Income",
        items: [{ id: 11, name: "Paycheck" }],
      },
    ]
  );
  expect(budget).toMatchObject({
    expectedIncome: null,
    recurringIncomeRemaining: 1000,
  });
});
