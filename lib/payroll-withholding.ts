export const US_PAYROLL_TAX_YEAR = 2026;

export const FILING_STATUSES = {
  single: "Single or married filing separately",
  joint: "Married filing jointly",
  household: "Head of household",
} as const;

export type FilingStatus = keyof typeof FILING_STATUSES;

// IRS Publication 15-T (2026), Worksheet 1A and annual percentage method
// schedules. Each threshold starts the corresponding marginal rate.
const rates = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];
const standard = {
  single: [7500, 19900, 57900, 113200, 209275, 263725, 648100],
  joint: [19300, 44100, 120100, 230700, 422850, 531750, 788000],
  household: [15550, 33250, 83000, 121250, 217300, 271750, 656150],
};
const multipleJobs = {
  single: [8050, 14250, 33250, 60900, 108938, 136163, 328350],
  joint: [16100, 28500, 66500, 121800, 217875, 272325, 400450],
  household: [12075, 20925, 45800, 64925, 112950, 140175, 332375],
};

export type WithholdingInputs = {
  status: FilingStatus;
  multipleJobs: boolean;
  credits: number;
  otherIncome: number;
  deductions: number;
  extraPerCheck: number;
};

export function federalWithholding(
  taxablePay: number,
  checksPerYear: number,
  inputs: WithholdingInputs
) {
  const adjustment = inputs.multipleJobs
    ? 0
    : inputs.status === "joint"
      ? 12900
      : 8600;
  const wages =
    taxablePay * checksPerYear +
    inputs.otherIncome -
    inputs.deductions -
    adjustment;
  const thresholds = (inputs.multipleJobs ? multipleJobs : standard)[
    inputs.status
  ];
  const annual = thresholds.reduce(
    (sum, lower, index) =>
      sum +
      Math.max(0, Math.min(wages, thresholds[index + 1] ?? Infinity) - lower) *
        rates[index],
    0
  );
  return (
    Math.max(0, annual - inputs.credits) / checksPerYear + inputs.extraPerCheck
  );
}

// IRS Publication 15 (2026). Apply the caps against projected wages at this employer.
export function ficaWithholding(taxablePay: number, priorChecks: number) {
  const priorWages = taxablePay * priorChecks;
  const socialSecurity =
    0.062 * Math.max(0, Math.min(taxablePay, 184500 - priorWages));
  const additionalMedicare = Math.max(
    0,
    Math.min(taxablePay, priorWages + taxablePay - 200000)
  );
  return {
    socialSecurity,
    medicare: taxablePay * 0.0145 + additionalMedicare * 0.009,
  };
}
