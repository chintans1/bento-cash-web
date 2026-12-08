import { z } from "zod";

export const SALARY_PLAN_KEY = "salary_cash_flow";

export const PAY_SCHEDULES = {
  monthly: "Monthly",
  semimonthly: "Twice a month",
  biweekly: "Every two weeks",
  weekly: "Weekly",
} as const;

export const checksPerYear = {
  monthly: 12,
  semimonthly: 24,
  biweekly: 26,
  weekly: 52,
};

export const round = (amount: number) => Math.round(amount * 100) / 100;
export const deductionPerCheck = (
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

export type TaxBreakdown = {
  federal: number;
  stateAndLocal: number;
  fica: number;
  unspecified: number;
};

export type PaycheckDeduction = PayrollDeduction & {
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
