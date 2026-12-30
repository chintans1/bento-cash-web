import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { EMPTY_SALARY_PLAN, type SalaryPlan } from "@/lib/budget";
import { PayrollForm } from "../payroll-form";

function renderPlan(plan: Partial<SalaryPlan> = {}) {
  return renderToStaticMarkup(
    <PayrollForm
      plan={{ ...EMPTY_SALARY_PLAN, ...plan }}
      categories={[]}
      categoryMap={new Map()}
      recurringItems={[]}
      currency="USD"
      year={2026}
      month={1}
      referenceDate="2026-01-30"
      onSave={async () => {}}
      onCancel={() => {}}
    />
  );
}

it("starts setup without presenting a zero-dollar paycheck", () => {
  const form = renderPlan();
  expect(form).toContain("Set up paycheck");
  expect(form).toContain("Enter your salary to preview a paycheck.");
  expect(form).not.toContain("$0.00");
  expect(form).not.toContain("Known payday");
});

it("distinguishes pre-tax pay and explains the date for weekly pay", () => {
  const form = renderPlan({
    annualSalary: 52000,
    schedule: "weekly",
    payday: "2026-01-02",
  });
  expect(form).toContain("Known payday");
  expect(form).toContain("Pay per check before taxes");
  expect(form).toContain("$1,000.00");
  expect(form).not.toContain("Estimated take-home per paycheck");
});

it("shows both manual taxes and non-tax deductions in the take-home preview", () => {
  const form = renderPlan({
    annualSalary: 48000,
    deductions: [
      { type: "tax", unit: "fixed", amount: 300, label: "Taxes" },
      { type: "benefit", unit: "percent", amount: 10, label: "Benefits" },
    ],
  });
  expect(form).toContain("Estimated take-home per paycheck");
  expect(form).toContain("$1,500.00");
  expect(form).toContain("-$300.00");
  expect(form).toContain("-$200.00");
});
