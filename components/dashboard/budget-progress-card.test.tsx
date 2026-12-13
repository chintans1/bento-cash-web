import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AlignedSummaryResponse } from "@/lib/lunchmoney/client";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import { summarizeMonthlyBudget } from "@/lib/lunchmoney/monthly-budget";
import { BudgetProgressCard } from "./budget-progress-card";

const categoryInfo = (name: string): CategoryInfo => ({
  name,
  is_income: false,
  exclude_from_totals: false,
});

describe("BudgetProgressCard", () => {
  it("shows budget categories in configured order instead of percent spent", () => {
    const categoryMap = new Map<number, CategoryInfo>([
      [2, categoryInfo("Rent")],
      [1, categoryInfo("Groceries")],
      [3, categoryInfo("Travel")],
    ]);
    const summary: AlignedSummaryResponse = {
      aligned: true,
      categories: [
        {
          category_id: 3,
          totals: {
            budgeted: 100,
            other_activity: 90,
            recurring_activity: 0,
            recurring_expected: 0,
            recurring_remaining: 0,
          },
        },
        {
          category_id: 1,
          totals: {
            budgeted: 100,
            other_activity: 50,
            recurring_activity: 0,
            recurring_expected: 0,
            recurring_remaining: 0,
          },
        },
        {
          category_id: 2,
          totals: {
            budgeted: 100,
            other_activity: 10,
            recurring_activity: 0,
            recurring_expected: 0,
            recurring_remaining: 0,
          },
        },
      ],
    };

    const html = renderToStaticMarkup(
      <BudgetProgressCard
        budget={summarizeMonthlyBudget(summary, categoryMap, [])!}
        receivedIncome={null}
        primaryCurrency="usd"
      />
    );
    expect(html.indexOf("Rent")).toBeLessThan(html.indexOf("Groceries"));
    expect(html.indexOf("Groceries")).toBeLessThan(html.indexOf("Travel"));
  });
  it("counts a funded group once and displays income outside its spending plan", () => {
    const categoryMap = new Map([
      [1, categoryInfo("Home")],
      [2, categoryInfo("Rent")],
      [3, { ...categoryInfo("Paycheck"), is_income: true }],
      [4, { ...categoryInfo("Excluded"), exclude_from_budget: true }],
    ]);
    const summary: AlignedSummaryResponse = {
      aligned: true,
      categories: [
        [1, 1200, 700],
        [2, 1000, 650],
        [3, 2100, 1850],
        [4, 600, 100],
      ].map(([category_id, budgeted, other_activity]) => ({
        category_id,
        totals: {
          budgeted,
          other_activity,
          recurring_activity: 0,
          recurring_expected: 0,
          recurring_remaining: 0,
        },
      })),
    };

    const html = renderToStaticMarkup(
      <BudgetProgressCard
        budget={
          summarizeMonthlyBudget(summary, categoryMap, [
            {
              groupId: 1,
              groupName: "Home",
              items: [{ id: 2, name: "Rent" }],
            },
          ])!
        }
        receivedIncome={1900}
        receivedThrough="2026-12-13"
        primaryCurrency="usd"
      />
    );
    expect(html).toContain("$1,200");
    expect(html).toContain("$700");
    expect(html).toContain("$500");
    expect(html).toContain("Income received");
    expect(html).toContain("$1,900");
    expect(html).toContain("Through Dec 13");
    expect(html).toContain("Income still expected");
    expect(html).toContain("$200");
    expect(html).toContain("$2,100 expected this month");
    expect(html).not.toContain("Rent");
    expect(html).not.toContain("Excluded");
  });
  it("uses scheduled incoming payments when there is no income budget", () => {
    const html = renderToStaticMarkup(
      <BudgetProgressCard
        budget={{
          rows: [],
          planned: 0,
          spent: 0,
          over: 0,
          expectedIncome: null,
          recurringIncomeRemaining: 850,
        }}
        receivedIncome={1500}
        primaryCurrency="usd"
        receivedThrough="2026-12-13"
      />
    );
    expect(html).toContain("Income still expected");
    expect(html).toContain("$850");
    expect(html).toContain("Scheduled recurring income");
  });
  it("shows the payroll forecast even without a Lunch Money budget", () => {
    const html = renderToStaticMarkup(
      <BudgetProgressCard
        budget={null}
        receivedIncome={2200}
        receivedThrough="2026-12-13"
        payrollIncome={{ expected: 14440, received: 2157, remaining: 12283 }}
        primaryCurrency="usd"
      />
    );
    expect(html).toContain("Income still expected");
    expect(html).toContain("$12,283");
    expect(html).toContain("Payroll breakdown");
    expect(html).not.toContain("Monthly take-home plan");
    expect(html).not.toContain("Pay recorded");
  });
});
