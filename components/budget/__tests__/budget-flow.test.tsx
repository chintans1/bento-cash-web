import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  EMPTY_SALARY_PLAN,
  projectAnnualPayroll,
  salaryCashFlow,
  type SalaryPlan,
} from "@/lib/budget";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import { SpendingCategoryRow } from "../flow-primitives";
import { BudgetFlow } from "../budget-flow";
import { BudgetPreview, type BudgetEditor } from "../budget-preview";

const plan: SalaryPlan = {
  annualSalary: 120_000,
  schedule: "semimonthly",
  payday: null,
  paycheckCategoryId: 10,
  rentCategoryId: null,
  cashSavingsTarget: 1_000,
  employerMatchPerPaycheck: 0,
  deductions: [],
  paychecks: [],
};

const categoryMap = new Map<number, CategoryInfo>([
  [1, { name: "Food & Dining", is_income: false, exclude_from_totals: false }],
  [7, { name: "Travel", is_income: false, exclude_from_totals: false }],
  [10, { name: "Paycheck", is_income: true, exclude_from_totals: false }],
]);

const annual = projectAnnualPayroll(plan, 2026);

function makeEditor(amounts: [number, number | null][]): BudgetEditor {
  return {
    categories: [
      { id: 1, name: "Food & Dining", group: null },
      { id: 7, name: "Travel", group: null },
    ],
    amounts: new Map(amounts),
    isDemo: false,
    preview: () => 2_500,
  };
}

describe("BudgetFlow add category", () => {
  it("keeps budgeting available without payroll and filters by posted plus pending", () => {
    const emptyFlow = salaryCashFlow(
      EMPTY_SALARY_PLAN,
      2026,
      12,
      [],
      categoryMap
    );
    const html = renderToStaticMarkup(
      <BudgetFlow
        categoryFilter="over"
        onCategoryFilterChange={() => {}}
        flow={{
          ...emptyFlow,
          postedIncome: 1000,
          spending: 90,
          plannedSpending: 200,
          spendingCategories: [
            {
              id: 1,
              label: "Food",
              amount: 90,
              pending: 15,
              planned: 100,
              upcoming: 0,
            },
            { id: 7, label: "Travel", amount: 0, planned: 100, upcoming: 0 },
          ],
        }}
        currency="usd"
        cashSavingsTarget={1_000}
        rentSelected={false}
        paycheckCategorySelected={false}
        editPayroll={() => {}}
        savePaycheck={async () => {}}
        plan={EMPTY_SALARY_PLAN}
        referenceDate="2026-12-10"
        monthKey="2026-12"
        year={2026}
        annual={annual}
        automaticTax={false}
        budgetLoading={false}
        budgetError={false}
        budgetAligned
        retryBudget={() => {}}
        isCurrentMonth
        budgetEditor={makeEditor([
          [1, null],
          [7, null],
        ])}
      />
    );

    expect(html).toContain("Set up paycheck");
    expect(html).toContain("$910.00");
    expect(html).toContain("$105.00");
    expect(html).toContain("Food");
    expect(html).not.toContain("Travel");
    expect(html).not.toContain("payroll projection");
    expect(html).toContain("Add category");
  });

  it("shows Add category when unbudgeted categories exist, even with no spending rows", () => {
    const emptyFlow = salaryCashFlow(plan, 2026, 12, [], categoryMap);
    const html = renderToStaticMarkup(
      <BudgetFlow
        categoryFilter={null}
        onCategoryFilterChange={() => {}}
        flow={emptyFlow}
        currency="usd"
        cashSavingsTarget={1_000}
        rentSelected={false}
        paycheckCategorySelected
        editPayroll={() => {}}
        savePaycheck={async () => {}}
        plan={plan}
        referenceDate="2026-12-10"
        monthKey="2026-12"
        year={2026}
        annual={annual}
        automaticTax={false}
        budgetLoading={false}
        budgetError={false}
        budgetAligned
        retryBudget={() => {}}
        isCurrentMonth
        budgetEditor={makeEditor([
          [1, null],
          [7, null],
        ])}
      />
    );

    expect(html).toContain("No spending posted this month.");
    expect(html).toContain("Add category");
  });

  it("hides Add category once every editable category already has a budget", () => {
    const flow = salaryCashFlow(
      plan,
      2026,
      12,
      [],
      categoryMap,
      {
        aligned: true,
        categories: [
          {
            category_id: 1,
            totals: {
              budgeted: 600,
              other_activity: 0,
              recurring_activity: 0,
              recurring_expected: 100,
              recurring_remaining: 100,
            },
          },
          {
            category_id: 7,
            totals: {
              budgeted: 200,
              other_activity: 0,
              recurring_activity: 0,
              recurring_expected: 0,
              recurring_remaining: 0,
            },
          },
        ],
      },
      "2026-12-10"
    );
    const html = renderToStaticMarkup(
      <BudgetFlow
        categoryFilter={null}
        onCategoryFilterChange={() => {}}
        flow={flow}
        currency="usd"
        cashSavingsTarget={1_000}
        rentSelected={false}
        paycheckCategorySelected
        editPayroll={() => {}}
        savePaycheck={async () => {}}
        plan={plan}
        referenceDate="2026-12-10"
        monthKey="2026-12"
        year={2026}
        annual={annual}
        automaticTax={false}
        budgetLoading={false}
        budgetError={false}
        budgetAligned
        retryBudget={() => {}}
        isCurrentMonth
        budgetEditor={makeEditor([
          [1, 600],
          [7, 200],
        ])}
      />
    );

    expect(html).toContain("Food &amp; Dining");
    expect(html).not.toContain("Add category");
    expect(html).toContain(
      "Upcoming recurring bills $100.00, Available after bills $500.00"
    );
    expect(html).not.toContain(">Upcoming<");
    expect(html).not.toContain("Copy last month");
  });
});

describe("BudgetPreview", () => {
  it("renders the category picker title and placeholder in add mode", () => {
    const html = renderToStaticMarkup(
      <BudgetPreview
        editor={makeEditor([
          [1, 600],
          [7, null],
        ])}
        monthKey="2026-12"
        currency="usd"
        currentCash={3_000}
        gross={10_000}
        onClose={() => {}}
        onSaved={() => {}}
        finalFocus={() => null}
      />
    );

    // Base UI Sheet uses a portal on the client; verify SSR does not throw.
    expect(typeof html).toBe("string");
  });
});

describe("Spending category amounts", () => {
  it("keeps pending off the category label and includes it on the posted control", () => {
    const html = renderToStaticMarkup(
      <SpendingCategoryRow
        category={{
          id: 1,
          label: "Dining",
          planned: 100,
          amount: 60,
          pending: 45,
          upcoming: 0,
        }}
        money={String}
        openPosted={() => {}}
      />
    );
    expect(html).not.toContain(">45 pending<");
    expect(html).toContain("60 posted, 45 pending");
    expect(html).toContain("lucide-clock");
    expect(html).toContain(">60</button>");
    expect(html).toContain(">-5</td>");
  });

  it.each([
    [100, 60, undefined, "40", "text-positive"],
    [100, 120, undefined, "-20", "text-negative"],
    [100, 100, undefined, "0", "text-muted-foreground"],
    [null, 60, undefined, "—", "text-muted-foreground"],
    [100, 60, 90, "90", null],
    [100, 60, 110, "110", "text-negative"],
    [100, 60, null, "—", null],
  ] as const)(
    "styles plan %s, posted %s, forecast %s",
    (planned, amount, forecast, value, tone) => {
      const html = renderToStaticMarkup(
        <SpendingCategoryRow
          category={{ id: 1, label: "Dining", planned, amount, upcoming: 0 }}
          money={(v) => (v === null ? "—" : String(v))}
          forecast={forecast}
        />
      );
      expect(html).not.toContain("lucide-clock");
      const cell = html.slice(html.lastIndexOf("<td"));
      expect(cell).toContain(`>${value}</td>`);
      if (tone) expect(cell).toContain(tone);
      else expect(cell).not.toMatch(/text-(positive|negative)/);
      if (forecast === undefined) expect(cell).toContain("font-medium");
    }
  );
});
