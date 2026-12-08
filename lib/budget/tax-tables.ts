export type FilingStatus = "single" | "joint" | "household";
type Bracket = readonly [threshold: number, baseTax: number];
type Schedule = Record<FilingStatus, readonly Bracket[]>;

type TaxYear = {
  standardAdjustment: Record<FilingStatus, number>;
  nonresidentWageAdjustment: Readonly<Partial<Record<number, number>>>;
  marginalRates: readonly number[];
  standard: Schedule;
  multipleJobs: Schedule;
  socialSecurityWageLimit: number;
  socialSecurityRate: number;
  medicareRate: number;
  additionalMedicareThreshold: number;
  additionalMedicareRate: number;
};

const employeeFica = {
  socialSecurityRate: 0.062,
  medicareRate: 0.0145,
  additionalMedicareThreshold: 200_000,
  additionalMedicareRate: 0.009,
};
const standardAdjustment = { single: 8600, joint: 12900, household: 8600 };
const marginalRates = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37] as const;

// Pub. 15-T, Table 2, Worksheet 1A and Section 1, columns A/C for the 10%–37% rows.
// Use the published base tax, especially where IRS rounded a bracket boundary.
// https://www.irs.gov/pub/irs-prior/p15t--2025.pdf
// https://www.irs.gov/pub/irs-prior/p15t--2026.pdf
// FICA limits: https://www.ssa.gov/oact/cola/cbb.html
const taxYears: Readonly<Partial<Record<number, TaxYear>>> = {
  2025: {
    ...employeeFica,
    socialSecurityWageLimit: 176_100,
    standardAdjustment,
    nonresidentWageAdjustment: { 12: 1250, 24: 625, 26: 576.9, 52: 288.5 },
    marginalRates,
    standard: {
      single: [
        [6400, 0],
        [18325, 1192.5],
        [54875, 5578.5],
        [109750, 17651],
        [203700, 40199],
        [256925, 57231],
        [632750, 188769.75],
      ],
      joint: [
        [17100, 0],
        [40950, 2385],
        [114050, 11157],
        [223800, 35302],
        [411700, 80398],
        [518150, 114462],
        [768700, 202154.5],
      ],
      household: [
        [13900, 0],
        [30900, 1700],
        [78750, 7442],
        [117250, 15912],
        [211200, 38460],
        [264400, 55484],
        [640250, 187031.5],
      ],
    },
    multipleJobs: {
      single: [
        [7500, 0],
        [13463, 596.25],
        [31738, 2789.25],
        [59175, 8825.5],
        [106150, 20099.5],
        [132763, 28615.5],
        [320675, 94384.88],
      ],
      joint: [
        [15000, 0],
        [26925, 1192.5],
        [63475, 5578.5],
        [118350, 17651],
        [212300, 40199],
        [265525, 57231],
        [390800, 101077.25],
      ],
      household: [
        [11250, 0],
        [19750, 850],
        [43675, 3721],
        [62925, 7956],
        [109900, 19230],
        [136500, 27742],
        [324425, 93515.75],
      ],
    },
  },
  2026: {
    ...employeeFica,
    socialSecurityWageLimit: 184_500,
    standardAdjustment,
    nonresidentWageAdjustment: { 12: 1341.7, 24: 670.8, 26: 619.2, 52: 309.6 },
    marginalRates,
    standard: {
      single: [
        [7500, 0],
        [19900, 1240],
        [57900, 5800],
        [113200, 17966],
        [209275, 41024],
        [263725, 58448],
        [648100, 192979.25],
      ],
      joint: [
        [19300, 0],
        [44100, 2480],
        [120100, 11600],
        [230700, 35932],
        [422850, 82048],
        [531750, 116896],
        [788000, 206583.5],
      ],
      household: [
        [15550, 0],
        [33250, 1770],
        [83000, 7740],
        [121250, 16155],
        [217300, 39207],
        [271750, 56631],
        [656150, 191171],
      ],
    },
    multipleJobs: {
      single: [
        [8050, 0],
        [14250, 620],
        [33250, 2900],
        [60900, 8983],
        [108938, 20512],
        [136163, 29224],
        [328350, 96489.63],
      ],
      joint: [
        [16100, 0],
        [28500, 1240],
        [66500, 5800],
        [121800, 17966],
        [217875, 41024],
        [272325, 58448],
        [400450, 103291.75],
      ],
      household: [
        [12075, 0],
        [20925, 885],
        [45800, 3870],
        [64925, 8077.5],
        [112950, 19603.5],
        [140175, 28315.5],
        [332375, 95585.5],
      ],
    },
  },
};

export function federalPayrollRules(year: number) {
  return taxYears[year];
}
