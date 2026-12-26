import { is401k, limitDeferrals } from "./deferrals";
import { z } from "zod";
import type { RecurringItem } from "@/lib/lunchmoney/client";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import { federalPayrollRules } from "./tax-tables";
import { federalWithholding, ficaWithholding } from "./withholding";
import {
  checksPerYear,
  deductionPerCheck,
  isReplacedByAutomaticWithholding,
  paycheckNet,
  round,
  type PaycheckDeduction,
  type RecordedPaycheck,
  type SalaryPlan,
  type TaxBreakdown,
} from "./schema";

export function inferSalaryCategories(categories: Map<number, CategoryInfo>) {
  const paychecks: number[] = [];
  const rent: number[] = [];
  for (const [id, category] of categories) {
    if (id <= 0 || category.exclude_from_totals) continue;
    const name = category.name.trim().toLowerCase();
    if (category.is_income && /^(salary|paychecks?|payroll|wages)$/.test(name))
      paychecks.push(id);
    if (!category.is_income && /^(rent|rent payment)$/.test(name))
      rent.push(id);
  }
  return {
    paycheckCategoryId: paychecks.length === 1 ? paychecks[0] : null,
    rentCategoryId: rent.length === 1 ? rent[0] : null,
  };
}

export function inferPaySchedule(
  items: RecurringItem[],
  categoryId: number | null,
  today = new Date()
) {
  if (categoryId === null) return null;
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const matches = items.filter(
    ({ status, overrides, transaction_criteria: criteria }) =>
      status === "reviewed" &&
      overrides.category_id === categoryId &&
      criteria.to_base < 0 &&
      (!criteria.start_date || criteria.start_date <= date) &&
      (!criteria.end_date || criteria.end_date >= date)
  );
  if (matches.length !== 1) return null;
  const { granularity, quantity, anchor_date } =
    matches[0].transaction_criteria;
  if (granularity === "month" && quantity === 1) {
    return { schedule: "monthly", payday: null } as const;
  }
  if (
    granularity === "week" &&
    (quantity === 1 || quantity === 2) &&
    z.iso.date().safeParse(anchor_date).success
  ) {
    return {
      schedule: quantity === 1 ? "weekly" : "biweekly",
      payday: anchor_date,
    } as const;
  }
  return null;
}

const dayMs = 86_400_000;

export function paychecksInMonth(
  plan: SalaryPlan,
  year: number,
  month: number
) {
  if (plan.schedule === "monthly") return 1;
  if (plan.schedule === "semimonthly") return 2;
  if (!plan.payday) return 0;
  const step = (plan.schedule === "weekly" ? 7 : 14) * dayMs;
  const anchor = Date.parse(plan.payday);
  const start = Date.UTC(year, month - 1, 1);
  const end = Date.UTC(year, month, 1);
  const first = anchor + Math.ceil((start - anchor) / step) * step;
  return Math.ceil((end - first) / step);
}

export function calculatePaycheck(
  plan: SalaryPlan,
  year: number,
  priorChecks = 0,
  useYearToDate = true
) {
  const periods = checksPerYear[plan.schedule];
  const gross = round(plan.annualSalary / periods);
  const deductions: PaycheckDeduction[] = plan.deductions.flatMap((line) =>
    plan.usWithholding && isReplacedByAutomaticWithholding(line.type)
      ? []
      : [
          {
            ...line,
            perCheck: deductionPerCheck(line, gross),
            taxKind:
              line.type === "other-tax"
                ? "stateAndLocal"
                : line.type === "federal-tax"
                  ? "federal"
                  : line.type === "tax"
                    ? "unspecified"
                    : undefined,
          },
        ]
  );
  const deferrals = deductions.filter(
    (line) => line.type.endsWith("-investment") && is401k(line.label)
  );
  if (deferrals.length) {
    const capped = limitDeferrals(
      year,
      deferrals.map((line) => Math.round(line.perCheck * 100)),
      priorChecks
    );
    capped?.allowed.forEach((amount, i) => {
      deferrals[i].perCheck = amount / 100;
    });
  }
  if (plan.usWithholding) {
    // Taxable noncash benefits affect withholding without increasing cash pay.
    let federalWages =
      gross + (plan.usWithholding.taxableBenefitsPerCheck ?? 0);
    let ficaWages = federalWages;
    for (const line of deductions) {
      if (line.type === "pretax-benefit") ficaWages -= line.perCheck;
      if (line.type === "pretax-benefit" || line.type === "pretax-investment")
        federalWages -= line.perCheck;
    }
    const federal = federalWithholding(
      Math.max(0, federalWages),
      periods,
      plan.usWithholding,
      year
    );
    const baseline = plan.usWithholding.ficaYearToDate;
    const ytd =
      useYearToDate &&
      baseline?.year === year &&
      priorChecks >= baseline.completedChecks
        ? baseline
        : undefined;
    const ficaPay = Math.max(0, ficaWages);
    const projectedPrior = round(
      ficaPay * (priorChecks - (ytd?.completedChecks ?? 0))
    );
    const fica = ficaWithholding(
      ficaPay,
      (ytd?.socialSecurityWages ?? 0) + projectedPrior,
      (ytd?.medicareWages ?? 0) + projectedPrior,
      year
    );
    if (federal !== null && fica)
      for (const [label, amount, taxKind] of [
        ["Federal income tax", federal, "federal"],
        ["Social Security", round(fica.socialSecurity), "fica"],
        [
          "Medicare",
          round(fica.medicare) + round(fica.additionalMedicare),
          "fica",
        ],
      ] as const) {
        deductions.push({
          label,
          type: "tax",
          unit: "fixed",
          amount,
          perCheck: round(amount),
          taxKind,
        });
      }
  }
  const cashAfterDeductions = round(
    gross - deductions.reduce((total, line) => total + line.perCheck, 0)
  );
  return {
    gross,
    deductions,
    takeHome:
      plan.usWithholding && !federalPayrollRules(year)
        ? null
        : cashAfterDeductions,
  };
}

export function projectPayroll(
  plan: SalaryPlan,
  year: number,
  checks: number,
  priorChecks: number,
  useYearToDate = true
) {
  const taxUnavailable = !!plan.usWithholding && !federalPayrollRules(year);
  const paycheck = calculatePaycheck(plan, year, priorChecks, useYearToDate);
  const deductions = paycheck.deductions.map((line) => ({
    ...line,
    monthly: 0,
  }));
  const varies =
    plan.usWithholding ||
    deductions.some(
      (line) => line.type.endsWith("-investment") && is401k(line.label)
    );
  let takeHome = 0;
  for (let index = 0; index < checks; index++) {
    const check =
      index === 0 || !varies
        ? paycheck
        : calculatePaycheck(plan, year, priorChecks + index, useYearToDate);
    takeHome += check.takeHome ?? 0;
    check.deductions.forEach((line, i) => {
      deductions[i].monthly += line.perCheck;
    });
  }
  const total = (suffix: string) =>
    round(
      deductions.reduce(
        (sum, line) => sum + (line.type.endsWith(suffix) ? line.monthly : 0),
        0
      )
    );
  const taxBreakdown: TaxBreakdown = {
    federal: 0,
    stateAndLocal: 0,
    fica: 0,
    unspecified: 0,
  };
  for (const line of deductions) {
    if (line.taxKind) taxBreakdown[line.taxKind] += line.monthly;
  }
  for (const kind of [
    "federal",
    "stateAndLocal",
    "fica",
    "unspecified",
  ] as const) {
    taxBreakdown[kind] = round(taxBreakdown[kind]);
  }
  return {
    gross: round(paycheck.gross * checks),
    takeHome: taxUnavailable ? null : round(takeHome),
    taxes: taxUnavailable
      ? null
      : round(
          Object.values(taxBreakdown).reduce((sum, amount) => sum + amount, 0)
        ),
    taxBreakdown,
    benefits: total("benefit"),
    invested: total("investment"),
    perCheckInvestment: round(
      paycheck.deductions.reduce(
        (sum, line) =>
          sum + (line.type.endsWith("investment") ? line.perCheck : 0),
        0
      )
    ),
    deductions: deductions.map((line) => ({
      ...line,
      monthly: round(line.monthly),
    })),
  };
}

export function checksBeforeMonth(
  plan: SalaryPlan,
  year: number,
  month: number
) {
  let checks = 0;
  for (let m = 1; m < month; m++) checks += paychecksInMonth(plan, year, m);
  return checks;
}

export function projectMonthlyPayroll(
  plan: SalaryPlan,
  year: number,
  month: number
) {
  const checks = paychecksInMonth(plan, year, month);
  const priorChecks = checksBeforeMonth(plan, year, month);
  return {
    checks,
    priorChecks,
    payroll: projectPayroll(plan, year, checks, priorChecks),
  };
}

export function previewPaycheck(plan: SalaryPlan, year: number, month: number) {
  return calculatePaycheck(plan, year, checksBeforeMonth(plan, year, month));
}

export function regularCheckIndex(
  plan: SalaryPlan,
  date: string,
  checks: number
) {
  if (plan.schedule === "semimonthly") return Number(date.slice(8) > "15");
  if (plan.schedule === "monthly" || !plan.payday) return 0;
  const step = (plan.schedule === "weekly" ? 7 : 14) * dayMs;
  const anchor = Date.parse(plan.payday);
  const start = Date.parse(`${date.slice(0, 7)}-01`);
  const first = anchor + Math.ceil((start - anchor) / step) * step;
  const nearest = Math.round((Date.parse(date) - first) / step);
  return Math.max(0, Math.min(nearest, checks - 1));
}

export function paycheckSuggestions(
  plan: SalaryPlan,
  date: string,
  dateSelected: boolean
) {
  let previous: RecordedPaycheck | undefined;
  for (const check of plan.paychecks ?? []) {
    if (
      (dateSelected ? check.date >= date : check.date > date) ||
      (previous && check.date < previous.date)
    )
      continue;
    previous = check;
  }

  const [year, month] = date.split("-").map(Number);
  const checks = paychecksInMonth(plan, year, month);
  if (checks === 0 || plan.annualSalary <= 0)
    return { previous, estimate: null };
  const forecast = calculatePaycheck(
    plan,
    year,
    checksBeforeMonth(plan, year, month) + regularCheckIndex(plan, date, checks)
  );
  const estimate: Omit<RecordedPaycheck, "date"> = {
    gross: forecast.gross,
    pretax: 0,
    federal: 0,
    stateAndLocal: 0,
    socialSecurity: 0,
    medicare: 0,
    posttax: 0,
    investments: 0,
  };
  let missingTaxBreakdown = forecast.takeHome === null;
  for (const { type, taxKind, label, perCheck } of forecast.deductions) {
    if (taxKind === "federal") estimate.federal += perCheck;
    else if (taxKind === "stateAndLocal") estimate.stateAndLocal += perCheck;
    else if (taxKind === "fica") {
      if (label === "Social Security") estimate.socialSecurity += perCheck;
      else if (label === "Medicare") estimate.medicare += perCheck;
    } else if (taxKind === "unspecified") {
      missingTaxBreakdown ||= perCheck > 0;
    } else {
      if (type.startsWith("pretax-")) estimate.pretax += perCheck;
      else estimate.posttax += perCheck;
      if (type.endsWith("investment")) estimate.investments += perCheck;
    }
  }
  for (const key of Object.keys(estimate) as (keyof typeof estimate)[])
    estimate[key] = round(estimate[key]);
  return { previous, estimate, missingTaxBreakdown };
}

export function comparePaycheck(
  actual: RecordedPaycheck,
  forecast: ReturnType<typeof calculatePaycheck>
) {
  if (forecast.takeHome === null) return null;

  const tax = { federal: 0, stateAndLocal: 0, fica: 0, unspecified: 0 };
  let benefits = 0;
  let investments = 0;
  for (const line of forecast.deductions) {
    if (line.taxKind) tax[line.taxKind] += line.perCheck;
    else if (line.type.endsWith("investment")) investments += line.perCheck;
    else benefits += line.perCheck;
  }
  const payrollTaxes = actual.socialSecurity + actual.medicare;
  const taxLines =
    tax.unspecified > 0
      ? [
          [
            "Tax withholding",
            actual.federal + actual.stateAndLocal + payrollTaxes,
            tax.federal + tax.stateAndLocal + tax.fica + tax.unspecified,
          ] as const,
        ]
      : ([
          ["Federal income tax", actual.federal, tax.federal],
          ["State and local tax", actual.stateAndLocal, tax.stateAndLocal],
          ["Social Security and Medicare", payrollTaxes, tax.fica],
        ] as const);

  return {
    forecastNet: forecast.takeHome,
    netDifference: round(paycheckNet(actual) - forecast.takeHome),
    lines: [
      ["Gross pay", actual.gross, forecast.gross] as const,
      ...taxLines,
      ["Payroll investments", actual.investments, investments] as const,
      [
        "Other deductions",
        actual.pretax + actual.posttax - actual.investments,
        benefits,
      ] as const,
    ].map(([label, posted, planned]) => ({
      label,
      posted: round(posted),
      planned: round(planned),
      difference: round(posted - planned),
    })),
  };
}

export function projectAnnualPayroll(plan: SalaryPlan, year: number) {
  const checks = checksBeforeMonth(plan, year, 13);
  const { takeHome, taxes, taxBreakdown, invested } = projectPayroll(
    plan,
    year,
    checks,
    0,
    false
  );
  return {
    checks,
    takeHome,
    taxes,
    taxBreakdown,
    invested: round(invested + plan.employerMatchPerPaycheck * checks),
  };
}
