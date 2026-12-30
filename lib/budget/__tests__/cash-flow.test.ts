import { describe, expect, it } from "vitest";
import type {
  AlignedSummaryResponse,
  RecurringItem,
  Transaction,
} from "@/lib/lunchmoney/client";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import { previewBudgetAmount } from "@/lib/lunchmoney/monthly-budget";
import {
  calculatePaycheck,
  DEFAULT_US_WITHHOLDING,
  DEMO_SALARY_PLAN,
  EMPTY_SALARY_PLAN,
  forecastPayrollIncome,
  inferPaySchedule,
  inferSalaryCategories,
  paychecksInMonth,
  paycheckNet,
  paycheckSchema,
  paycheckSuggestions,
  projectAnnualPayroll,
  readSalaryPlan,
  salaryCashFlow,
} from "../index";

const tx = (fields: Partial<Transaction>): Transaction =>
  ({
    date: "2026-11-01",
    to_base: 0,
    category_id: null,
    is_pending: false,
    status: "reviewed",
    group_parent_id: null,
    ...fields,
  }) as Transaction;

const categories = new Map<number, CategoryInfo>([
  [5, { name: "Salary", exclude_from_totals: false, is_income: true }],
  [8, { name: "Transfers", exclude_from_totals: true, is_income: false }],
  [9, { name: "Rent", exclude_from_totals: false, is_income: false }],
  [10, { name: "Utilities", exclude_from_totals: false, is_income: false }],
]);

describe("salary cash flow", () => {
  it("counts only posted income and offsets refunds without a payroll plan", () => {
    const flow = salaryCashFlow(
      EMPTY_SALARY_PLAN,
      2026,
      11,
      [
        tx({ category_id: 5, to_base: -1200 }),
        tx({ category_id: 5, to_base: -100, is_pending: true }),
        tx({ category_id: 5, to_base: -100, date: "2026-11-20" }),
        tx({ category_id: 8, to_base: -100 }),
        tx({ category_id: 9, to_base: 500 }),
        tx({ category_id: 9, to_base: -50 }),
      ],
      categories,
      undefined,
      "2026-11-15"
    );
    expect(flow).toMatchObject({
      postedIncome: 1200,
      spending: 450,
      recordedPay: null,
    });
  });

  it("suggests the latest earlier check and keeps combined withholding out of the estimated tax fields", () => {
    const estimate = paycheckSuggestions(DEMO_SALARY_PLAN, "2026-11-15", false);
    expect(estimate).toMatchObject({
      missingTaxBreakdown: true,
      estimate: {
        gross: 4500,
        pretax: 360,
        posttax: 220,
        investments: 495,
        federal: 0,
      },
    });
    const check = { ...estimate.estimate!, date: "2026-11-13", federal: 900 };
    const older = { ...check, date: "2026-10-30" };
    const future = { ...check, date: "2026-11-25" };
    const plan = { ...DEMO_SALARY_PLAN, paychecks: [check, future, older] };
    expect(paycheckSuggestions(plan, check.date, false).previous).toEqual(
      check
    );
    expect(paycheckSuggestions(plan, check.date, true).previous).toEqual(older);
    expect(
      paycheckSuggestions(plan, "2026-10-01", true).previous
    ).toBeUndefined();
  });
  it("uses a saved check's actual gross and investment for split deposits", () => {
    const check = {
      date: "2026-11-06",
      gross: 7200,
      pretax: 800,
      federal: 1100,
      stateAndLocal: 315,
      socialSecurity: 0,
      medicare: 155,
      posttax: 130,
      investments: 500,
    };
    const plan = {
      ...DEMO_SALARY_PLAN,
      paycheckCategoryId: 5,
      paychecks: [check, { ...check, date: "2026-11-27" }],
    };
    expect(paycheckSchema.safeParse(check).success).toBe(true);
    expect(
      paycheckSchema.safeParse({ ...check, investments: 1000 }).success
    ).toBe(false);
    expect(paycheckNet(check)).toBe(4700);
    const deposits = [
      tx({ date: "2026-11-06", category_id: 5, to_base: -3500 }),
      tx({ date: "2026-11-09", category_id: 5, to_base: -1200 }),
      tx({ category_id: 9, to_base: 2300 }),
    ];
    const flow = salaryCashFlow(
      plan,
      2026,
      11,
      deposits,
      categories,
      undefined,
      "2026-11-10"
    );
    expect(flow).toMatchObject({
      recordedPay: 4700,
      remainingTakeHome: 980,
      recordedInvestment: 500,
      actualSavings: 2900,
      usesPaycheckRecords: true,
      paycheckRecords: [check],
    });
    expect(flow.actualSavingsRate).toBeCloseTo(2900 / 7200);
    expect(flow.paycheckComparisons[0]).toMatchObject({
      forecastNet: 2840,
      netDifference: 1860,
      lines: expect.arrayContaining([
        {
          label: "Tax withholding",
          posted: 1570,
          planned: 1080,
          difference: 490,
        },
        {
          label: "Payroll investments",
          posted: 500,
          planned: 495,
          difference: 5,
        },
      ]),
    });
    const unmatched = salaryCashFlow(plan, 2026, 11, deposits, categories);
    expect(unmatched).toMatchObject({
      recordedPay: 4700,
      usesPaycheckRecords: false,
    });
  });
  it("forecasts remaining paycheck income before any Lunch Money income budget exists", () => {
    const plan = { ...DEMO_SALARY_PLAN, paycheckCategoryId: 5 };
    const income = [
      tx({ category_id: 5, to_base: -2800 }),
      tx({ category_id: 5, to_base: -2800, is_pending: true }),
      tx({ category_id: 5, to_base: -2800, date: "2026-11-15" }),
      tx({ category_id: null, to_base: -900 }),
    ];
    expect(
      forecastPayrollIncome(plan, 2026, 11, income, categories, "2026-11-14")
    ).toEqual({ expected: 5680, received: 2800, remaining: 2880 });
    expect(
      forecastPayrollIncome(
        { ...plan, paycheckCategoryId: null },
        2026,
        11,
        income,
        categories,
        "2026-11-14"
      )
    ).toEqual({ expected: 5680, received: 2800, remaining: 2880 });
    expect(
      forecastPayrollIncome(plan, 2026, 11, income, categories, "2026-11-15")
    ).toEqual({ expected: 5680, received: 5600, remaining: 80 });
  });

  it("subtracts posted paycheck amounts from the monthly plan instead of counting deposits as whole checks", () => {
    const plan = {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 173_280,
      paycheckCategoryId: 5,
    };
    const posted = [
      tx({ date: "2026-12-08", category_id: 5, to_base: -2157 }),
      tx({ date: "2026-12-09", category_id: null, to_base: -500 }),
    ];
    const forecast = (deposits: Transaction[]) =>
      forecastPayrollIncome(plan, 2026, 12, deposits, categories, "2026-12-13");

    expect(forecast(posted)).toEqual({
      expected: 14_440,
      received: 2157,
      remaining: 12_283,
    });
    expect(
      forecast([
        ...posted,
        tx({ date: "2026-12-10", category_id: 5, to_base: -300 }),
      ])
    ).toMatchObject({ remaining: 11_983 });
    expect(
      forecast([
        ...posted,
        tx({ date: "2026-12-10", category_id: 5, to_base: -13_000 }),
      ])
    ).toMatchObject({ remaining: 0 });
  });

  it("shows the monthly plan when paycheck deposits cannot be identified", () => {
    expect(
      forecastPayrollIncome(
        { ...DEMO_SALARY_PLAN, paycheckCategoryId: null },
        2026,
        11,
        [tx({ to_base: -2800 })],
        new Map(),
        "2026-11-14"
      )
    ).toEqual({ expected: 5680, received: 0, remaining: null });
  });

  it("counts three biweekly paydays in a month when the schedule calls for it", () => {
    const plan = {
      ...EMPTY_SALARY_PLAN,
      schedule: "biweekly" as const,
      payday: "2026-01-02",
    };
    expect(paychecksInMonth(plan, 2026, 1)).toBe(3);
    expect(paychecksInMonth(plan, 2026, 2)).toBe(2);
  });

  it("keeps a refund in spending if a saved paycheck category is no longer an income category", () => {
    const flow = salaryCashFlow(
      { ...DEMO_SALARY_PLAN, paycheckCategoryId: 10 },
      2026,
      11,
      [tx({ to_base: -75, category_id: 10 })],
      categories
    );
    expect(flow).toMatchObject({
      recordedPay: null,
      spending: -75,
      remainingSpending: 0,
      spendingCategories: [{ id: 10, amount: -75 }],
    });
  });

  it("uses posted pay and net expenses without inflating estimated investments for split deposits", () => {
    const plan = { ...DEMO_SALARY_PLAN, paycheckCategoryId: 5 };
    const result = salaryCashFlow(
      plan,
      2026,
      11,
      [
        tx({ to_base: -3000, category_id: 5 }),
        tx({ to_base: -1000, category_id: 5 }),
        tx({ to_base: 2100, category_id: 9 }),
        tx({ to_base: -100, category_id: 9 }),
        tx({ to_base: 300 }),
        tx({ to_base: 900, category_id: 8 }),
        tx({ to_base: 200, is_pending: true }),
        tx({ to_base: 100, is_split_parent: true }),
        tx({ to_base: 50, group_parent_id: 1 }),
        tx({ to_base: -2800, category_id: 5, date: "2026-11-15" }),
      ],
      categories,
      undefined,
      "2026-11-14"
    );
    expect(result).toMatchObject({
      gross: 9000,
      taxes: 2160,
      benefits: 170,
      invested: 990,
      takeHome: 5680,
      spending: 2300,
      rent: 2000,
      recordedPay: 4000,
      postedCash: 1700,
      recordedInvestment: 495,
      actualSavings: 2195,
      plannedSavings: null,
    });
    expect(result.actualSavingsRate).toBeCloseTo(2195 / 4500);
    expect(result.rentToTakeHome).toBeCloseTo(2000 / 5680);
  });

  it("uses planned monthly pay until the month closes, even before payday", () => {
    const plan = { ...DEMO_SALARY_PLAN, paycheckCategoryId: 5 };
    const rent = tx({ category_id: 9, to_base: 2100 });
    const pay = tx({ category_id: 5, to_base: -3000, date: "2026-11-15" });
    const flow = (asOf: string, salary = plan) =>
      salaryCashFlow(
        salary,
        2026,
        11,
        [rent, pay],
        categories,
        undefined,
        asOf
      );
    expect(flow("2026-11-05").rentToTakeHome).toBeCloseTo(2100 / 5680);
    expect(flow("2026-11-30").rentToTakeHome).toBeCloseTo(2100 / 5680);
    expect(flow("2026-12-01").rentToTakeHome).toBeCloseTo(2100 / 3000);
    expect(
      flow("2026-11-30", { ...plan, annualSalary: 0 }).rentToTakeHome
    ).toBeNull();
    expect(flow("2026-10-01").rentToTakeHome).toBeNull();
  });

  it("uses recurring costs as a floor within each budget and reserves only unpaid bills against cash", () => {
    const summary: AlignedSummaryResponse = {
      aligned: true,
      categories: [
        {
          category_id: 8,
          totals: {
            budgeted: 900,
            recurring_expected: 900,
            recurring_remaining: 900,
            recurring_activity: 0,
            other_activity: 0,
          },
        },
        {
          category_id: 9,
          totals: {
            budgeted: 2000,
            recurring_expected: 2100,
            recurring_remaining: 0,
            recurring_activity: 2100,
            other_activity: 0,
          },
        },
        {
          category_id: 10,
          totals: {
            budgeted: 200,
            recurring_expected: 150,
            recurring_remaining: 100,
            recurring_activity: 50,
            other_activity: 0,
          },
        },
      ],
    };
    const plan = { ...DEMO_SALARY_PLAN, paycheckCategoryId: 5 };
    const transactions = [
      tx({ category_id: 5, to_base: -2800 }),
      tx({ category_id: 9, to_base: 2100 }),
      tx({ category_id: 10, to_base: 150 }),
    ];
    const future = salaryCashFlow(
      plan,
      2026,
      11,
      [],
      categories,
      summary,
      "2026-10-15"
    );
    expect(future).toMatchObject({ rent: 2100, isFutureMonth: true });
    expect(future.rentToTakeHome).toBeCloseTo(2100 / 5680);
    const flow = salaryCashFlow(
      plan,
      2026,
      11,
      transactions,
      categories,
      summary,
      "2026-11-14"
    );
    expect(flow).toMatchObject({
      plannedSpending: 2300,
      recurring: 2250,
      recurringRemaining: 100,
      spending: 2250,
      plannedCash: 3380,
      plannedSavings: 4370,
      postedCash: 550,
      cashAfterBills: 450,
      projectedCash: 3330,
      remainingTakeHome: 2880,
      remainingSpending: 100,
      employerMatch: 270,
    });
    function preview(categoryId: number, amount: number, hasPostedPay = true) {
      return salaryCashFlow(
        plan,
        2026,
        11,
        hasPostedPay ? transactions : transactions.slice(1),
        categories,
        previewBudgetAmount(summary, categoryId, amount),
        "2026-11-14"
      );
    }
    expect(preview(10, 400)).toMatchObject({
      projectedCash: 3180,
      remainingSpending: 250,
    });
    expect(preview(9, 1000).projectedCash).toBe(3330);
    expect(preview(10, 400, false)).toMatchObject({
      postedCash: null,
      remainingTakeHome: 5680,
      projectedCash: 3180,
    });
    const nonAligned = salaryCashFlow(
      plan,
      2026,
      11,
      transactions,
      categories,
      { ...summary, aligned: false }
    );
    expect(nonAligned).toMatchObject({
      plannedCash: null,
      recurring: 2250,
      recurringRemaining: 0,
    });
  });

  it("keeps saved manual plans and rejects invalid or incomplete plans", () => {
    expect(readSalaryPlan("not json")).toBeNull();
    expect(
      readSalaryPlan(
        JSON.stringify({ ...EMPTY_SALARY_PLAN, schedule: "weekly" })
      )
    ).toBeNull();
    expect(readSalaryPlan(JSON.stringify(DEMO_SALARY_PLAN))).toEqual(
      DEMO_SALARY_PLAN
    );
    expect(projectAnnualPayroll(DEMO_SALARY_PLAN, 2026)).toEqual({
      checks: 24,
      takeHome: 68160,
      taxes: 25920,
      taxBreakdown: {
        federal: 0,
        stateAndLocal: 0,
        fica: 0,
        unspecified: 25920,
      },
      invested: 15120,
    });
  });

  it("rolls up category groups without counting the shared budget or recurring bills twice", () => {
    const home = { name: "Home", exclude_from_totals: false, is_income: false };
    const groupedCategories = new Map(categories).set(11, home);
    const groups = [
      {
        groupId: 11,
        groupName: "Home",
        items: [
          { id: 9, name: "Rent" },
          { id: 10, name: "Utilities" },
        ],
      },
    ];
    const summary: AlignedSummaryResponse = {
      aligned: true,
      categories: [
        {
          category_id: 11,
          totals: {
            budgeted: 3300,
            recurring_expected: 3300,
            recurring_remaining: 320,
            recurring_activity: 2980,
            other_activity: 0,
          },
        },
        {
          category_id: 9,
          totals: {
            budgeted: 2980,
            recurring_expected: 2980,
            recurring_remaining: 0,
            recurring_activity: 2980,
            other_activity: 0,
          },
        },
        {
          category_id: 10,
          totals: {
            budgeted: 320,
            recurring_expected: 320,
            recurring_remaining: 320,
            recurring_activity: 0,
            other_activity: 0,
          },
        },
      ],
    };
    const plan = { ...DEMO_SALARY_PLAN, paycheckCategoryId: 5 };
    const transactions = [
      tx({ category_id: 9, to_base: 2980 }),
      tx({ category_id: 5, to_base: -2800 }),
    ];
    const flow = salaryCashFlow(
      plan,
      2026,
      11,
      transactions,
      groupedCategories,
      summary,
      "2026-11-14",
      groups
    );
    const withPending = salaryCashFlow(
      plan,
      2026,
      11,
      [
        ...transactions,
        tx({
          category_id: 10,
          to_base: 82,
          is_pending: true,
          recurring_id: 42,
        }),
        tx({
          category_id: 10,
          to_base: 50,
          date: "2026-11-15",
          is_pending: true,
        }),
      ],
      groupedCategories,
      summary,
      "2026-11-14",
      groups
    );
    expect(withPending.spending).toBe(2980);
    expect(withPending.spendingCategories[0]).toMatchObject({
      pending: 82,
      pendingBill: true,
    });
    expect(
      withPending.spendingCategories[0].children?.find((row) => row.id === 10)
    ).toMatchObject({ amount: 0, pending: 82 });
    expect(flow).toMatchObject({
      spending: 2980,
      plannedSpending: 3300,
      plannedCash: 2380,
      projectedCash: 2380,
      recurring: 3300,
      recurringRemaining: 320,
      unplannedSpending: 0,
      spendingCategories: [
        {
          id: 11,
          label: "Home",
          amount: 2980,
          planned: 3300,
          upcoming: 320,
          children: [
            { id: 9, label: "Rent", amount: 2980, planned: 2980 },
            {
              id: 10,
              label: "Utilities",
              amount: 0,
              planned: 320,
              upcoming: 320,
            },
          ],
        },
      ],
    });
    const childOnly = salaryCashFlow(
      plan,
      2026,
      11,
      transactions,
      groupedCategories,
      { ...summary, categories: summary.categories.slice(1) },
      "2026-11-14",
      groups
    );
    expect(childOnly.spendingCategories).toEqual(flow.spendingCategories);
    expect(childOnly.plannedSpending).toBe(3300);

    const parentOnly = salaryCashFlow(
      plan,
      2026,
      11,
      transactions,
      groupedCategories,
      { ...summary, categories: summary.categories.slice(0, 1) },
      "2026-11-14",
      groups
    );
    expect(parentOnly).toMatchObject({
      plannedSpending: 3300,
      unplannedSpending: 0,
      recurringRemaining: 320,
    });
  });

  it("infers only unambiguous income and rent categories", () => {
    expect(inferSalaryCategories(categories)).toEqual({
      paycheckCategoryId: 5,
      rentCategoryId: 9,
    });
    const ambiguous = new Map(categories).set(11, {
      name: "Payroll",
      is_income: true,
      exclude_from_totals: false,
    });
    expect(inferSalaryCategories(ambiguous).paycheckCategoryId).toBeNull();
  });

  it("suggests a schedule only from an active, reviewed recurring paycheck", () => {
    const item = {
      status: "reviewed",
      overrides: { category_id: 5 },
      transaction_criteria: {
        to_base: -2200,
        granularity: "week",
        quantity: 2,
        anchor_date: "2026-01-02",
        start_date: "2026-01-01",
        end_date: "2026-12-31",
      },
    } as RecurringItem;
    const now = new Date(2026, 10, 14);
    expect(inferPaySchedule([item], 5, now)).toEqual({
      schedule: "biweekly",
      payday: "2026-01-02",
    });
    expect(inferPaySchedule([item], 5, new Date(2027, 0, 1))).toBeNull();
    expect(inferPaySchedule([item, item], 5, now)).toBeNull();
    expect(
      inferPaySchedule([{ ...item, status: "suggested" }], 5, now)
    ).toBeNull();
  });

  it("estimates federal withholding, FICA and state deductions without doubling old tax lines", () => {
    const plan = {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 100_000,
      schedule: "monthly" as const,
      usWithholding: DEFAULT_US_WITHHOLDING,
      deductions: [
        {
          label: "Old estimate",
          type: "tax" as const,
          unit: "fixed" as const,
          amount: 500,
        },
        {
          label: "State",
          type: "other-tax" as const,
          unit: "fixed" as const,
          amount: 100,
        },
        {
          label: "401(k)",
          type: "pretax-investment" as const,
          unit: "fixed" as const,
          amount: 500,
        },
        {
          label: "Insurance",
          type: "pretax-benefit" as const,
          unit: "fixed" as const,
          amount: 100,
        },
      ],
    };
    const paycheck = calculatePaycheck(plan, 2026);
    expect(
      paycheck.deductions.map(({ label, perCheck }) => [label, perCheck])
    ).toEqual([
      ["State", 100],
      ["401(k)", 500],
      ["Insurance", 100],
      ["Federal income tax", 965.5],
      ["Social Security", 510.47],
      ["Medicare", 119.38],
    ]);
    expect(paycheck.takeHome).toBe(6037.98);
    expect(projectAnnualPayroll(plan, 2026)).toMatchObject({
      taxes: 20344.2,
      taxBreakdown: {
        federal: 11586,
        stateAndLocal: 1200,
        fica: 7558.2,
        unspecified: 0,
      },
    });
    expect(
      readSalaryPlan(
        JSON.stringify({
          ...plan,
          usWithholding: { ...DEFAULT_US_WITHHOLDING, extraPerCheck: 10000 },
        })
      )
    ).toBeNull();
  });

  it("separates manually entered federal and state taxes without reclassifying older tax entries", () => {
    expect(
      projectAnnualPayroll(
        {
          ...DEMO_SALARY_PLAN,
          deductions: [
            {
              label: "Federal",
              type: "federal-tax",
              amount: 200,
              unit: "fixed",
            },
            { label: "State", type: "other-tax", amount: 50, unit: "fixed" },
            { label: "Local", type: "other-tax", amount: 25, unit: "fixed" },
            { label: "Legacy", type: "tax", amount: 100, unit: "fixed" },
          ],
        },
        2026
      )
    ).toMatchObject({
      taxes: 9000,
      taxBreakdown: {
        federal: 4800,
        stateAndLocal: 1800,
        fica: 0,
        unspecified: 2400,
      },
    });
  });

  it("caps Social Security and starts Additional Medicare withholding across scheduled checks", () => {
    const plan = {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 240_000,
      schedule: "monthly" as const,
      usWithholding: DEFAULT_US_WITHHOLDING,
    };
    const october = salaryCashFlow(plan, 2026, 10, [], new Map());
    const november = salaryCashFlow(plan, 2026, 11, [], new Map());
    expect(october.deductions.map(({ monthly }) => monthly).slice(1)).toEqual([
      279, 290,
    ]);
    expect(november.deductions.map(({ monthly }) => monthly).slice(1)).toEqual([
      0, 470,
    ]);
    const laterCheck = salaryCashFlow(
      {
        ...plan,
        schedule: "semimonthly",
        paychecks: [
          {
            date: "2026-10-30",
            gross: 10000,
            pretax: 0,
            federal: 0,
            stateAndLocal: 0,
            socialSecurity: 0,
            medicare: 145,
            posttax: 0,
            investments: 0,
          },
        ],
      },
      2026,
      10,
      [],
      new Map()
    );
    expect(laterCheck.paycheckComparisons[0]?.lines).toContainEqual({
      label: "Social Security and Medicare",
      posted: 145,
      planned: 145,
      difference: 0,
    });
  });

  it("uses taxable noncash benefits and same-employer YTD wages for later checks", () => {
    const plan = {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 120_000,
      schedule: "monthly" as const,
      usWithholding: {
        ...DEFAULT_US_WITHHOLDING,
        taxableBenefitsPerCheck: 50,
        ficaYearToDate: {
          year: 2026,
          completedChecks: 6,
          socialSecurityWages: 184_000,
          medicareWages: 198_000,
        },
      },
    };
    const amount = (
      check: ReturnType<typeof calculatePaycheck>,
      label: string
    ) => check.deductions.find((line) => line.label === label)?.perCheck;
    const july = calculatePaycheck(plan, 2026, 6);
    expect(july.gross).toBe(10_000);
    expect(amount(july, "Social Security")).toBe(31);
    expect(amount(july, "Medicare")).toBe(218.18);
    expect(amount(july, "Federal income tax")).toBe(1475.17);
    expect(amount(calculatePaycheck(plan, 2026, 7), "Social Security")).toBe(0);
    expect(amount(calculatePaycheck(plan, 2026, 5), "Social Security")).toBe(
      623.1
    );
    expect(amount(calculatePaycheck(plan, 2025, 6), "Social Security")).toBe(
      623.1
    );
    expect(projectAnnualPayroll(plan, 2026)).toEqual(
      projectAnnualPayroll(
        {
          ...plan,
          usWithholding: { ...plan.usWithholding, ficaYearToDate: undefined },
        },
        2026
      )
    );
  });

  it("keeps recorded pay visible when the selected year lacks automatic tax tables", () => {
    const plan = {
      ...DEMO_SALARY_PLAN,
      paycheckCategoryId: 5,
      usWithholding: DEFAULT_US_WITHHOLDING,
    };
    expect(
      salaryCashFlow(
        plan,
        2024,
        1,
        [tx({ date: "2024-01-10", category_id: 5, to_base: -3100 })],
        categories
      )
    ).toMatchObject({
      gross: 9000,
      taxes: null,
      takeHome: null,
      projectedCash: null,
      recordedPay: 3100,
    });
    expect(projectAnnualPayroll(plan, 2024)).toMatchObject({
      takeHome: null,
      taxes: null,
    });
  });
});

it("separates posted uncategorized expenses from categories missing plans", () => {
  const expense = tx({ to_base: 18 });
  const flow = salaryCashFlow(
    DEMO_SALARY_PLAN,
    2026,
    11,
    [
      expense,
      tx({ to_base: 25, category_id: 9 }),
      tx({ to_base: -5, category_id: 9 }),
      tx({ to_base: 40, is_pending: true }),
      tx({ to_base: -50 }),
      tx({ to_base: 14, is_split_parent: true }),
    ],
    categories
  );
  expect(flow.uncategorized).toEqual([expense]);
  expect(flow.unplannedIds).toEqual(new Set([9]));
  expect(flow.unplannedSpending).toBe(20);
  expect(flow.spending).toBe(38);
});
