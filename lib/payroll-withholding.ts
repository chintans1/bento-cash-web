import { federalPayrollRules, type FilingStatus } from "./payroll-tax-tables";

export const FILING_STATUSES = {
  single: "Single or married filing separately",
  joint: "Married filing jointly",
  household: "Head of household",
} as const satisfies Record<FilingStatus, string>;

export type WithholdingInputs = {
  status: FilingStatus;
  multipleJobs: boolean;
  credits: number;
  otherIncome: number;
  deductions: number;
  extraPerCheck: number;
  applyNonresidentWageAdjustment?: boolean;
  exemptYear?: number;
  taxableBenefitsPerCheck?: number;
  ficaYearToDate?: {
    year: number;
    completedChecks: number;
    socialSecurityWages: number;
    medicareWages: number;
  };
};

// IRS Pub. 15-T Worksheet 1A, for regular wages and a 2020-or-newer W-4.
export function federalWithholding(
  taxablePay: number,
  checksPerYear: number,
  inputs: WithholdingInputs,
  year: number
) {
  const rules = federalPayrollRules(year);
  if (!rules) return null;
  if (inputs.exemptYear === year) return 0;

  const adjustment = inputs.multipleJobs
    ? 0
    : rules.standardAdjustment[inputs.status];
  const nonresidentAdjustment = inputs.applyNonresidentWageAdjustment
    ? (rules.nonresidentWageAdjustment[checksPerYear] ?? 0)
    : 0;
  const wages =
    (taxablePay + nonresidentAdjustment) * checksPerYear +
    inputs.otherIncome -
    inputs.deductions -
    adjustment;
  const brackets = (inputs.multipleJobs ? rules.multipleJobs : rules.standard)[
    inputs.status
  ];
  const index = brackets.findLastIndex(([threshold]) => wages >= threshold);
  const [threshold, base] = brackets[index] ?? [0, 0];
  const annual =
    index < 0 ? 0 : base + (wages - threshold) * rules.marginalRates[index];
  return (
    Math.max(0, annual - inputs.credits) / checksPerYear + inputs.extraPerCheck
  );
}

// IRS Pub. 15. Use employer-level wages before this check for each tax.
export function ficaWithholding(
  taxablePay: number,
  priorSocialSecurityWages: number,
  priorMedicareWages: number,
  year: number
) {
  const rules = federalPayrollRules(year);
  if (!rules) return null;
  const socialSecurity =
    rules.socialSecurityRate *
    Math.max(
      0,
      Math.min(
        taxablePay,
        rules.socialSecurityWageLimit - priorSocialSecurityWages
      )
    );
  const additionalMedicareWages = Math.min(
    taxablePay,
    Math.max(
      0,
      priorMedicareWages + taxablePay - rules.additionalMedicareThreshold
    )
  );
  return {
    socialSecurity,
    medicare: taxablePay * rules.medicareRate,
    additionalMedicare: additionalMedicareWages * rules.additionalMedicareRate,
  };
}
