import { z } from "zod";
import type {
  AlignedSummaryResponse,
  RecurringItem,
  Transaction,
} from "@/lib/lunchmoney/client";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import type { CategoryGroupEntry } from "@/lib/lunchmoney/analytics";
import { UNCATEGORIZED_ID } from "@/lib/lunchmoney/categories";
import { federalWithholding, ficaWithholding } from "@/lib/payroll-withholding";
import { federalPayrollRules } from "@/lib/payroll-tax-tables";

export const SALARY_PLAN_KEY = "salary_cash_flow";

export const PAY_SCHEDULES = {
  monthly: "Monthly",
  semimonthly: "Twice a month",
  biweekly: "Every two weeks",
  weekly: "Weekly",
} as const;

const checksPerYear = {
  monthly: 12,
  semimonthly: 24,
  biweekly: 26,
  weekly: 52,
};

const round = (amount: number) => Math.round(amount * 100) / 100;
const deductionPerCheck = (
  line: { unit: "fixed" | "percent"; amount: number },
  gross: number
) => round(line.unit === "percent" ? (gross * line.amount) / 100 : line.amount);

const money = z.number().min(0).max(1_000_000_000);
export const MAX_RECORDED_PAYCHECKS = 120;

export const paycheckSchema = z
  .object({
    date: z.iso.date(),
    gross: money.positive(),
    pretax: money,
    federal: money,
    stateAndLocal: money,
    socialSecurity: money,
    medicare: money,
    posttax: money,
    investments: money,
  })
  .refine(
    (check) =>
      paycheckNet(check) >= 0 &&
      check.investments <= round(check.pretax + check.posttax),
    {
      message:
        "Deductions must fit within gross pay, and investments must be included in those deductions.",
    }
  );
export type RecordedPaycheck = z.infer<typeof paycheckSchema>;

export function paycheckNet(check: {
  gross: number;
  pretax: number;
  federal: number;
  stateAndLocal: number;
  socialSecurity: number;
  medicare: number;
  posttax: number;
}) {
  return round(
    check.gross -
      check.pretax -
      check.federal -
      check.stateAndLocal -
      check.socialSecurity -
      check.medicare -
      check.posttax
  );
}

const deduction = z
  .object({
    label: z.string().trim().min(1).max(40),
    type: z.enum([
      "tax",
      "federal-tax",
      "other-tax",
      "benefit",
      "pretax-benefit",
      "pretax-investment",
      "posttax-investment",
    ]),
    unit: z.enum(["fixed", "percent"]),
    amount: money,
  })
  .refine((line) => line.unit !== "percent" || line.amount <= 100);

export const DEFAULT_US_WITHHOLDING = {
  status: "single",
  multipleJobs: false,
  credits: 0,
  otherIncome: 0,
  deductions: 0,
  extraPerCheck: 0,
} as const;

const salaryPlanFields = z.object({
  annualSalary: money,
  schedule: z.enum(["monthly", "semimonthly", "biweekly", "weekly"]),
  payday: z.iso.date().nullable(),
  deductions: z.array(deduction).max(20),
  rentCategoryId: z.number().int().positive().nullable(),
  paycheckCategoryId: z.number().int().positive().nullable(),
  cashSavingsTarget: money,
  employerMatchPerPaycheck: money.default(0),
  paychecks: z.array(paycheckSchema).max(MAX_RECORDED_PAYCHECKS).optional(),
  usWithholding: z
    .object({
      status: z.enum(["single", "joint", "household"]),
      multipleJobs: z.boolean(),
      credits: money,
      otherIncome: money,
      deductions: money,
      extraPerCheck: money,
      applyNonresidentWageAdjustment: z.boolean().optional(),
      exemptYear: z.number().int().min(2000).max(9999).optional(),
      taxableBenefitsPerCheck: money.optional(),
      ficaYearToDate: z
        .object({
          year: z.number().int().min(2000).max(9999),
          completedChecks: z.number().int().min(0).max(53),
          socialSecurityWages: money,
          medicareWages: money,
        })
        .optional(),
    })
    .optional(),
});

export type SalaryPlan = z.infer<typeof salaryPlanFields>;
export type PayrollDeduction = SalaryPlan["deductions"][number];

export function isReplacedByAutomaticWithholding(
  type: PayrollDeduction["type"]
) {
  return type === "tax" || type === "federal-tax";
}

type TaxBreakdown = {
  federal: number;
  stateAndLocal: number;
  fica: number;
  unspecified: number;
};

type PaycheckDeduction = PayrollDeduction & {
  perCheck: number;
  taxKind?: keyof TaxBreakdown;
};

export const salaryPlanSchema = salaryPlanFields
  .refine(
    (plan) =>
      (plan.schedule !== "weekly" && plan.schedule !== "biweekly") ||
      plan.payday !== null,
    { message: "Enter a known payday for this pay schedule." }
  )
  .refine(
    (plan) => {
      // Saved plans are shared across years, so only validate explicit amounts
      // here. The payroll editor checks estimated taxes for the selected month.
      const gross = round(plan.annualSalary / checksPerYear[plan.schedule]);
      const explicitDeductions = plan.deductions.reduce(
        (sum, line) =>
          plan.usWithholding && isReplacedByAutomaticWithholding(line.type)
            ? sum
            : sum + deductionPerCheck(line, gross),
        plan.usWithholding?.extraPerCheck ?? 0
      );
      return round(gross - explicitDeductions) >= 0;
    },
    {
      message: "Payroll deductions and withholding must fit within gross pay.",
    }
  );

export const EMPTY_SALARY_PLAN: SalaryPlan = {
  annualSalary: 0,
  schedule: "semimonthly",
  payday: null,
  deductions: [],
  rentCategoryId: null,
  paycheckCategoryId: null,
  cashSavingsTarget: 0,
  employerMatchPerPaycheck: 0,
};

export const DEMO_SALARY_PLAN: SalaryPlan = {
  ...EMPTY_SALARY_PLAN,
  annualSalary: 108_000,
  deductions: [
    {
      label: "Income tax withholding",
      type: "tax",
      unit: "percent",
      amount: 24,
    },
    { label: "Health insurance", type: "benefit", unit: "fixed", amount: 85 },
    {
      label: "Workplace retirement",
      type: "pretax-investment",
      unit: "percent",
      amount: 8,
    },
    {
      label: "Employee stock plan",
      type: "posttax-investment",
      unit: "percent",
      amount: 3,
    },
  ],
  rentCategoryId: 9,
  paycheckCategoryId: 10,
  cashSavingsTarget: 800,
  employerMatchPerPaycheck: 135,
};

export function readSalaryPlan(value: string) {
  try {
    return salaryPlanSchema.safeParse(JSON.parse(value)).data ?? null;
  } catch {
    return null;
  }
}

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

function projectPayroll(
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
  let takeHome = 0;
  for (let index = 0; index < checks; index++) {
    const check =
      index === 0 || !plan.usWithholding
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

function checksBeforeMonth(plan: SalaryPlan, year: number, month: number) {
  let checks = 0;
  for (let m = 1; m < month; m++) checks += paychecksInMonth(plan, year, m);
  return checks;
}

export function previewPaycheck(plan: SalaryPlan, year: number, month: number) {
  return calculatePaycheck(plan, year, checksBeforeMonth(plan, year, month));
}

function regularCheckIndex(plan: SalaryPlan, date: string, checks: number) {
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

function comparePaycheck(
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

export function salaryCashFlow(
  plan: SalaryPlan,
  year: number,
  month: number,
  transactions: Transaction[],
  categories: Map<number, CategoryInfo>,
  budget?: AlignedSummaryResponse,
  through?: string,
  categoryGroups: CategoryGroupEntry[] = []
) {
  const checks = paychecksInMonth(plan, year, month);
  const priorChecks = checksBeforeMonth(plan, year, month);
  const payroll = projectPayroll(plan, year, checks, priorChecks);
  let recordedPay = 0;
  const payDates = new Set<string>();
  const spendingByCategory = new Map<number, number>();
  for (const tx of transactions) {
    if (
      tx.is_pending ||
      tx.status === "delete_pending" ||
      tx.is_split_parent ||
      tx.group_parent_id != null ||
      (through && tx.date > through) ||
      !Number.isFinite(tx.to_base)
    )
      continue;
    if (
      plan.paycheckCategoryId != null &&
      tx.category_id === plan.paycheckCategoryId &&
      tx.to_base < 0
    ) {
      recordedPay -= tx.to_base;
      payDates.add(tx.date);
      continue;
    }
    const category =
      tx.category_id == null ? undefined : categories.get(tx.category_id);
    if (
      category?.exclude_from_totals ||
      category?.is_income ||
      (tx.to_base <= 0 && !category)
    )
      continue;
    const categoryId = tx.category_id ?? UNCATEGORIZED_ID;
    spendingByCategory.set(
      categoryId,
      (spendingByCategory.get(categoryId) ?? 0) + tx.to_base
    );
  }

  const budgetByCategory = new Map<
    number,
    { budgeted: number | null; recurring: number; remaining: number }
  >();
  for (const { category_id: id, totals } of budget?.categories ?? []) {
    const category = categories.get(id);
    if (
      category?.is_income ||
      category?.exclude_from_totals ||
      id === plan.paycheckCategoryId
    )
      continue;
    const budgeted = budget?.aligned ? (totals.budgeted ?? null) : null;
    const recurring = Math.max(0, totals.recurring_expected);
    const remaining = through ? Math.max(0, totals.recurring_remaining) : 0;
    if (budgeted !== null || recurring > 0 || remaining > 0) {
      budgetByCategory.set(id, { budgeted, recurring, remaining });
      if (!spendingByCategory.has(id)) spendingByCategory.set(id, 0);
    }
  }
  type SpendingRow = {
    id: number;
    label: string;
    amount: number;
    planned: number | null;
  };
  const rowsById = new Map<number, SpendingRow>();
  for (const [id, net] of spendingByCategory) {
    const amount = round(Math.max(0, net));
    const allocation = budgetByCategory.get(id);
    if (amount === 0 && !allocation) continue;
    rowsById.set(id, {
      id,
      amount,
      planned: allocation
        ? Math.max(allocation.budgeted ?? 0, allocation.recurring)
        : null,
      label:
        categories.get(id)?.name ??
        (id === UNCATEGORIZED_ID ? "Uncategorized" : "Unknown category"),
    });
  }
  const childrenByGroup = new Map<number, SpendingRow[]>();
  const childIds = new Set<number>();
  for (const { groupId, items } of categoryGroups) {
    if (groupId === null) continue;
    const children = items.flatMap(({ id }) => {
      childIds.add(id);
      const row = rowsById.get(id);
      return row ? [row] : [];
    });
    if (children.length > 0 || rowsById.has(groupId)) {
      childrenByGroup.set(groupId, children);
    }
  }

  let spending = 0;
  let plannedSpending = 0;
  let projectedSpending = 0;
  let recurring = 0;
  let recurringRemaining = 0;
  let unplannedSpending = 0;
  const hasBudget = [...budgetByCategory.values()].some(
    ({ budgeted }) => budgeted !== null
  );
  const spendingCategories: (SpendingRow & { children?: SpendingRow[] })[] = [];
  const topLevelIds = new Set([...rowsById.keys(), ...childrenByGroup.keys()]);
  for (const id of topLevelIds) {
    if (childIds.has(id)) continue;
    const row = rowsById.get(id);
    const children = childrenByGroup.get(id);
    const allocation = budgetByCategory.get(id);
    let amount = row?.amount ?? 0;
    let planned = row?.planned ?? null;
    let expected = allocation?.recurring ?? 0;
    let remaining = allocation?.remaining ?? 0;
    let projected = amount + remaining;

    if (children) {
      let childrenPlanned: number | null = null;
      let childrenExpected = 0;
      let childrenRemaining = 0;
      let childrenProjected = 0;
      for (const child of children) {
        const childBudget = budgetByCategory.get(child.id);
        const childRemaining = childBudget?.remaining ?? 0;
        amount += child.amount;
        if (child.planned !== null)
          childrenPlanned = (childrenPlanned ?? 0) + child.planned;
        else if (allocation?.budgeted == null)
          unplannedSpending += child.amount;
        childrenExpected += childBudget?.recurring ?? 0;
        childrenRemaining += childRemaining;
        childrenProjected += Math.max(
          child.planned ?? 0,
          child.amount + childRemaining
        );
      }
      // Lunch Money group amounts cover the children. Child totals also
      // provide a floor when the group has no budget or its allocation is lower.
      if (childrenPlanned !== null)
        planned = Math.max(planned ?? 0, childrenPlanned);
      expected = Math.max(expected, childrenExpected);
      remaining = Math.max(remaining, childrenRemaining);
      projected = amount + remaining;
      if (allocation?.budgeted == null) {
        projected = Math.max(projected, (row?.amount ?? 0) + childrenProjected);
      }
    }
    if (row?.planned == null && (!children || allocation?.budgeted == null)) {
      unplannedSpending += row?.amount ?? 0;
    }
    spending += amount;
    plannedSpending += planned ?? 0;
    projectedSpending += Math.max(planned ?? 0, projected);
    recurring += expected;
    recurringRemaining += remaining;
    spendingCategories.push({
      id,
      amount: round(amount),
      planned: planned === null ? null : round(planned),
      label: row?.label ?? categories.get(id)?.name ?? "Category group",
      children,
    });
  }
  spendingCategories.sort(
    (a, b) =>
      Math.max(b.amount, b.planned ?? 0) - Math.max(a.amount, a.planned ?? 0)
  );
  const rent =
    plan.rentCategoryId === null
      ? 0
      : round(Math.max(0, spendingByCategory.get(plan.rentCategoryId) ?? 0));
  const recorded = payDates.size > 0 ? round(recordedPay) : null;
  const monthPrefix = `${year}-${String(month).padStart(2, "0")}-`;
  const paycheckRecords = (plan.paychecks ?? [])
    .filter(
      ({ date }) =>
        date.startsWith(monthPrefix) && (!through || date <= through)
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const stubTotals = paycheckRecords.reduce(
    (sum, check) => ({
      net: sum.net + paycheckNet(check),
      gross: sum.gross + check.gross,
      investments: sum.investments + check.investments,
    }),
    { net: 0, gross: 0, investments: 0 }
  );
  // A stub can cover several bank deposits. Use its gross and investments
  // when the ledger has no deposits yet or the two sources reconcile.
  const usesPaycheckRecords =
    paycheckRecords.length > 0 &&
    (recorded === null || recorded === round(stubTotals.net));
  const postedPay = usesPaycheckRecords ? round(stubTotals.net) : recorded;
  const postedCash = postedPay === null ? null : round(postedPay - spending);
  const recordedChecks = Math.min(
    checks,
    usesPaycheckRecords ? paycheckRecords.length : payDates.size
  );
  const recordedInvestment = usesPaycheckRecords
    ? round(stubTotals.investments)
    : round(payroll.perCheckInvestment * recordedChecks);
  const recordedGross = usesPaycheckRecords
    ? round(stubTotals.gross)
    : checks > 0
      ? round((payroll.gross / checks) * recordedChecks)
      : 0;
  const actualSavings =
    postedCash === null ? null : round(postedCash + recordedInvestment);
  const plannedCash =
    hasBudget && payroll.takeHome !== null
      ? round(payroll.takeHome - plannedSpending)
      : null;
  const plannedSavings =
    plannedCash === null ? null : round(plannedCash + payroll.invested);
  const remainingTakeHome =
    through &&
    hasBudget &&
    (postedPay !== null || plan.paycheckCategoryId !== null)
      ? recordedChecks >= checks
        ? 0
        : projectPayroll(
            plan,
            year,
            checks - recordedChecks,
            priorChecks + recordedChecks
          ).takeHome
      : null;
  return {
    ...payroll,
    checks,
    employerMatch: round(plan.employerMatchPerPaycheck * checks),
    spending: round(spending),
    rent,
    plannedSpending: hasBudget ? round(plannedSpending) : null,
    recurring: round(recurring),
    recurringRemaining: round(recurringRemaining),
    unplannedSpending: round(unplannedSpending),
    postedCash,
    plannedCash,
    actualSavings,
    plannedSavings,
    remainingTakeHome,
    remainingSpending: round(projectedSpending - spending),
    projectedCash:
      remainingTakeHome !== null
        ? round((postedPay ?? 0) + remainingTakeHome - projectedSpending)
        : null,
    recordedInvestment,
    spendingCategories,
    actualSavingsRate:
      actualSavings !== null && recordedGross > 0
        ? actualSavings / recordedGross
        : null,
    plannedSavingsRate:
      plannedSavings !== null && payroll.gross > 0
        ? plannedSavings / payroll.gross
        : null,
    rentToTakeHome:
      plan.rentCategoryId !== null && postedPay !== null && postedPay > 0
        ? rent / postedPay
        : null,
    recordedPay: postedPay,
    paycheckRecords,
    paycheckComparisons: paycheckRecords.map((check) =>
      checks > 0
        ? comparePaycheck(
            check,
            calculatePaycheck(
              plan,
              year,
              priorChecks + regularCheckIndex(plan, check.date, checks)
            )
          )
        : null
    ),
    usesPaycheckRecords,
    cashAfterBills:
      postedCash !== null && through && budget
        ? round(postedCash - recurringRemaining)
        : null,
  };
}
