import { expect, it } from "vitest";
import {
  calculatePaycheck,
  projectAnnualPayroll,
  projectPayroll,
} from "../payroll";
import { EMPTY_SALARY_PLAN, type SalaryPlan } from "../schema";
import { is401k } from "../deferrals";

const plan: SalaryPlan = {
  ...EMPTY_SALARY_PLAN,
  annualSalary: 240000,
  employerMatchPerPaycheck: 100,
  deductions: [
    { label: "401(k)", type: "pretax-investment", unit: "percent", amount: 20 },
    {
      label: "Roth 401K",
      type: "posttax-investment",
      unit: "percent",
      amount: 10,
    },
    { label: "ESPP", type: "posttax-investment", unit: "fixed", amount: 50 },
  ],
};
it("reduces the last contribution, then restores take-home pay", () => {
  const last = calculatePaycheck(plan, 2026, 8);
  expect(last.deductions.map((l) => l.perCheck)).toEqual([333.33, 166.67, 50]);
  expect(last.takeHome).toBe(9450);
  expect(calculatePaycheck(plan, 2026, 9).takeHome).toBe(9950);
  expect(projectPayroll(plan, 2026, 2, 8).invested).toBe(600);
  expect(calculatePaycheck(plan, 2026, 0).takeHome).toBe(6950);
});
it.each([
  [2024, 23000],
  [2025, 23500],
  [2026, 24500],
  [2027, 25500],
])(
  "keeps employer match and stock purchases outside the %i cap",
  (year, limit) => {
    const annual = projectAnnualPayroll(plan, year);
    expect(annual.invested).toBe(limit + 24 * 150);
    expect(annual.takeHome).toBe(240000 - limit - 24 * 50);
  }
);
it("distinguishes employee deferrals from unrelated deductions", () => {
  for (const name of ["401k", "401 (k)", "ROTH 401-K", "Traditional 401(k)"])
    expect(is401k(name)).toBe(true);
  for (const name of [
    "401k loan",
    "Employer 401k match",
    "After-tax 401k",
    "Roth IRA",
    "SIMPLE 401k",
  ])
    expect(is401k(name)).toBe(false);
});
