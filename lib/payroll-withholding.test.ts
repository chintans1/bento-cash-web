import { describe, expect, it } from "vitest";
import {
  federalWithholding,
  ficaWithholding,
  type WithholdingInputs,
} from "./payroll-withholding";

const w4: WithholdingInputs = {
  status: "single",
  multipleJobs: false,
  credits: 0,
  otherIncome: 0,
  deductions: 0,
  extraPerCheck: 0,
};

describe("federal payroll withholding", () => {
  // Pub. 15-T Section 1, tested at published column-A thresholds with the
  // corresponding column-C tax. The inputs include the Worksheet 1A offset.
  it.each([
    [2025, "single", false, 212300, 40199],
    [2025, "joint", false, 236700, 35302],
    [2025, "household", false, 125850, 15912],
    [2025, "single", true, 132763, 28615.5],
    [2025, "joint", true, 390800, 101077.25],
    [2025, "household", true, 324425, 93515.75],
    [2026, "single", false, 217875, 41024],
    [2026, "joint", false, 243600, 35932],
    [2026, "household", false, 129850, 16155],
    [2026, "single", true, 328350, 96489.63],
    [2026, "joint", true, 400450, 103291.75],
    [2026, "household", true, 332375, 95585.5],
  ] as const)(
    "uses %i %s published brackets (Step 2 checked: %s)",
    (year, status, multipleJobs, wages, annualTax) => {
      expect(
        federalWithholding(
          wages / 24,
          24,
          { ...w4, status, multipleJobs },
          year
        )
      ).toBeCloseTo(annualTax / 24, 6);
    }
  );

  it("applies other income and deductions before credits, and extra withholding after the zero floor", () => {
    expect(
      federalWithholding(
        2000,
        24,
        {
          ...w4,
          otherIncome: 4000,
          deductions: 1000,
          credits: 1500,
          extraPerCheck: 25,
        },
        2026
      )
    ).toBeCloseTo(126.666667);
    expect(
      federalWithholding(
        500,
        24,
        { ...w4, credits: 1000, extraPerCheck: 25 },
        2026
      )
    ).toBe(25);
  });

  it("applies exemption only for the selected year and does not guess at unsupported tables", () => {
    const exempt = { ...w4, exemptYear: 2026 };
    expect(federalWithholding(4000, 24, exempt, 2026)).toBe(0);
    expect(federalWithholding(4000, 24, exempt, 2025)).toBeGreaterThan(0);
    expect(federalWithholding(4000, 24, exempt, 1900)).toBeNull();
    expect(ficaWithholding(4000, 0, 0, 1900)).toBeNull();
  });

  it("uses the published nonresident adjustment for the year and pay frequency", () => {
    const inputs = { ...w4, applyNonresidentWageAdjustment: true };
    // Both wages are within the 24% bracket before and after the adjustment.
    for (const [year, periods, adjustment] of [
      [2025, 24, 625],
      [2026, 24, 670.8],
      [2026, 26, 619.2],
    ]) {
      expect(
        federalWithholding(160000 / periods, periods, inputs, year)! -
          federalWithholding(160000 / periods, periods, w4, year)!
      ).toBeCloseTo(adjustment * 0.24);
    }
  });

  it("uses separate employer wage balances and applies both thresholds within the paycheck", () => {
    expect(ficaWithholding(1000, 184100, 199300, 2026)).toEqual({
      socialSecurity: 24.8,
      medicare: 14.5,
      additionalMedicare: expect.closeTo(2.7),
    });
    expect(ficaWithholding(1000, 184100, 199300, 2025)?.socialSecurity).toBe(0);
    expect(
      ficaWithholding(1000, 184500, 220000, 2026)?.additionalMedicare
    ).toBe(9);
  });
});
