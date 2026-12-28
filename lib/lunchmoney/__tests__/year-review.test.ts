import { expect, it } from "vitest";
import { EMPTY_SALARY_PLAN } from "@/lib/budget/schema";
import type { Transaction } from "../client";
import {
  additionalPayroll,
  combineGroups,
  prepareYear,
  summarizeYear,
  splitPayroll,
} from "../year-review";
const categories = new Map([
  [1, { name: "Paycheck", is_income: true, exclude_from_totals: false }],
  [2, { name: "Food", is_income: false, exclude_from_totals: false }],
  [3, { name: "Transfers", is_income: false, exclude_from_totals: true }],
]);
const check = {
  date: "2026-01-01",
  gross: 120,
  pretax: 20,
  investments: 15,
  posttax: 0,
  medicare: 0,
  stateAndLocal: 0,
  socialSecurity: 0,
  federal: 0,
};
function tx(
  id: number,
  to_base: number,
  category_id = 2,
  extra: Partial<Transaction> = {}
) {
  return {
    id,
    date: check.date,
    category_id,
    to_base,
    tag_ids: [],
    ...extra,
  } as Transaction;
}
function year(rows: Transaction[], paychecks: (typeof check)[] = []) {
  return prepareYear(
    [rows],
    "2026-01-15",
    categories,
    { ...EMPTY_SALARY_PLAN, paychecks },
    [{ name: "One-off", id: 8 }]
  );
}
it("matches split payroll deposits without adding stub net twice", () => {
  expect(year([tx(1, -60, 1), tx(2, -40, 1)], [check])).toMatchObject({
    income: 10000,
    invested: 1500,
    conflicts: [],
  });
});
it("keeps known deductions when deposits disagree and flags the month", () => {
  expect(year([tx(1, -60, 1)], [check])).toMatchObject({
    income: 6000,
    invested: 1500,
    conflicts: ["2026-01"],
  });
});
it("uses only recorded pay through the cutoff in an empty ledger", () => {
  expect(year([], [check, { ...check, date: "2026-01-16" }])).toMatchObject({
    income: 10000,
    stubOnly: 10000,
    invested: 1500,
  });
});
it("skips pending, deleted, future, transfer, group child and split parent rows", () => {
  expect(
    year([
      tx(1, 10, 3),
      ...[
        { is_pending: true },
        { status: "delete_pending" as const },
        { date: "2026-01-16" },
        { group_parent_id: 7 },
        { is_split_parent: true },
      ].map((extra, i) => tx(i + 2, 10, 2, extra)),
    ]).purchases
  ).toHaveLength(0);
});
it("balances shortfalls and net refunds in every one-off view", () => {
  const data = year([tx(1, 110, 2, { tag_ids: [8] }), tx(2, -30), tx(3, 10)]);
  for (const mode of ["Separate", "Hide", "Include"] as const) {
    const r = summarizeYear(data, mode, new Set());
    expect(r.spent).toBe(mode === "Hide" ? -2000 : 9000);
    expect(r.left.reduce((s, x) => s + x.amount, 0)).toBe(
      r.right.reduce((s, x) => s + x.amount, 0)
    );
    expect(r.monthly[0].spent).toBe(r.spent);
  }
  expect(summarizeYear(data, "Hide", new Set([1, 2])).spent).toBe(12000);
});
it("keeps the category and its parent together without changing cash flow", () => {
  const data = year([
    tx(1, 40),
    tx(2, -10),
    tx(3, 20, 2, { category_id: null }),
  ]);
  const result = summarizeYear(
    data,
    "Separate",
    new Set(),
    new Map([[2, "Everyday"]])
  );
  expect(result.right).toMatchObject([
    { name: "Food", group: "Everyday", amount: 3000 },
    { name: "Uncategorized", group: "Ungrouped", amount: 2000 },
  ]);
  expect(result.spent).toBe(5000);
});

it("extrapolates one stub only to uncovered posted paydays", () => {
  const result = year(
    [
      tx(1, -100, 1),
      tx(2, -60, 1, { date: "2026-01-12" }),
      tx(3, -40, 1, { date: "2026-01-12" }),
      tx(4, -100, 1, { date: "2026-01-18" }),
    ],
    [check]
  );
  expect(result.estimate).toEqual({
    amount: 1500,
    missing: 1,
    samples: 1,
    perCheck: 1500,
  });
  expect(result.income).toBe(20000);
  expect(result.invested).toBe(1500);
});
it("does not extrapolate a reconciled split across consecutive dates", () => {
  expect(
    year([tx(1, -70, 1), tx(2, -30, 1, { date: "2026-01-02" })], [check])
      .estimate.amount
  ).toBe(0);
});
it("uses salary deductions, excludes the employer match and caps extra paydays", () => {
  const data = prepareYear(
    [
      [
        tx(1, -100, 1),
        tx(2, -100, 1, { date: "2026-01-12" }),
        tx(3, -100, 1, { date: "2026-01-13" }),
      ],
      [],
    ],
    "2026-02-28",
    categories,
    {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 24000,
      employerMatchPerPaycheck: 100,
      deductions: [
        {
          label: "RRSP",
          unit: "percent",
          type: "pretax-investment",
          amount: 5,
        },
        {
          label: "Shares",
          unit: "fixed",
          type: "posttax-investment",
          amount: 10,
        },
        { label: "Tax", unit: "fixed", type: "tax", amount: 150 },
      ],
    },
    []
  );
  expect(data.estimate).toEqual({
    amount: 12000,
    perCheck: 6000,
    samples: 0,
    missing: 2,
  });
  expect(data.income).toBe(30000);
});
it("uses the median and ignores other years and future records", () => {
  const data = prepareYear(
    [[], [tx(1, -100, 1, { date: "2026-02-01" })]],
    "2026-02-15",
    categories,
    {
      ...EMPTY_SALARY_PLAN,
      paychecks: [
        check,
        { ...check, investments: 10, date: "2026-01-08" },
        { ...check, investments: 20, date: "2026-01-15" },
        { ...check, investments: 0, date: "2025-12-30" },
        { ...check, investments: 0, date: "2026-03-01" },
      ],
    },
    []
  );
  expect(data.estimate).toEqual({
    amount: 1500,
    perCheck: 1500,
    samples: 3,
    missing: 1,
  });
});

it("allocates contributions by named deduction without losing pennies", () => {
  const rows = splitPayroll(
    10001,
    new Map([
      ["401(k)", 2],
      ["Roth 401(k)", 1],
    ])
  );
  expect(rows).toMatchObject([
    { name: "401(k)", amount: 6667 },
    { name: "Roth 401(k)", amount: 3334 },
  ]);
  expect(splitPayroll(10001, new Map())).toMatchObject([
    { name: "Payroll investments", amount: 10001 },
  ]);
});
it("moves only tagged cash debits into savings, including excluded transfers", () => {
  const tagged = { manual_account_id: 7, tag_ids: [42] };
  const data = prepareYear(
    [
      [
        tx(1, -500, 1),
        tx(2, 100, 3, tagged),
        tx(3, -100, 3, { ...tagged, manual_account_id: 8 }),
        tx(4, 30, 2, tagged),
        tx(5, 10, 3, { ...tagged, is_pending: true }),
        tx(6, 100, 3, { ...tagged, manual_account_id: 8 }),
      ],
    ],
    "2026-01-31",
    categories,
    EMPTY_SALARY_PLAN,
    [{ id: 42, name: "Investment: Roth IRA" }],
    new Set(["manual-7"])
  );
  const result = summarizeYear(data, "Separate", new Set());
  expect(data.income).toBe(50000);
  expect(result.spent).toBe(0);
  expect(result.balance).toBe(37000);
  expect(result.right).toMatchObject([
    { kind: "surplus", amount: 37000 },
    { kind: "transfer", name: "Roth IRA", amount: 13000 },
  ]);
  expect(result.left[0].transactions?.map((t) => t.id)).toEqual([1]);
  expect(result.right[1].transactions?.map((t) => t.id)).toEqual([2, 4]);
  expect(result.monthly[0].transferred).toBe(13000);
});
it("only credits the portion of refunds above category spending", () => {
  const r = summarizeYear(
    year([tx(1, 20), tx(2, -35), tx(3, 50, 2, { category_id: null })]),
    "Include",
    new Set()
  );
  expect(r.spent).toBe(3500);
  expect(r.left.find((x) => x.kind === "refund")).toMatchObject({
    amount: 1500,
    transactions: [{ id: 2 }, { id: 1 }],
  });
});
it("keeps drill-down rows in sync with one-off overrides", () => {
  const data = year([tx(1, 40, 2, { tag_ids: [8] }), tx(2, 25), tx(3, -10)]);
  const separate = summarizeYear(data, "Separate", new Set());
  expect(separate.right).toMatchObject([
    { kind: "oneOff", transactions: [{ id: 1 }] },
    { name: "Food", transactions: [{ id: 2 }, { id: 3 }] },
  ]);
  const hidden = summarizeYear(data, "Hide", new Set([1, 2]));
  expect(hidden.right).toMatchObject([
    { name: "Food", transactions: [{ id: 1 }, { id: 3 }] },
  ]);
});

it("keeps every category attached to its group and preserves standalone amounts", () => {
  const rows = [
    { name: "Rent", group: "Home", amount: 100, color: "gold" },
    { name: "Food", group: "Ungrouped", amount: 50, color: "red" },
    { name: "Power", group: "Home", amount: 20, color: "gold" },
  ];
  const groups = combineGroups(rows);
  expect(groups).toMatchObject([
    { name: "Home", amount: 120, items: [rows[0], rows[2]] },
    { name: "Food", amount: 50, items: [rows[1]] },
  ]);
  expect(rows[0].amount).toBe(100);
});

it("caps the combined 401k share after extrapolating a stub, without cutting stock purchases", () => {
  const months = Array.from({ length: 12 }, (_, i) => [
    tx(i + 1, -5000, 1, {
      date: "2026-" + String(i + 1).padStart(2, "0") + "-01",
    }),
  ]);
  const data = prepareYear(
    months,
    "2026-12-31",
    categories,
    {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 120000,
      schedule: "monthly",
      paychecks: [{ ...check, gross: 8100, pretax: 3100, investments: 3100 }],
      deductions: [
        {
          label: "401k",
          type: "pretax-investment",
          unit: "percent",
          amount: 20,
        },
        {
          label: "Roth 401(k)",
          type: "posttax-investment",
          unit: "percent",
          amount: 10,
        },
        {
          label: "Shares",
          type: "posttax-investment",
          unit: "fixed",
          amount: 100,
        },
      ],
    },
    []
  );
  expect(data.invested).toBe(310000);
  expect(data.estimate.amount).toBe(2260000);
  expect(data.payroll.map((r) => r.amount)).toEqual([1633333, 816667, 120000]);
  expect(data.income).toBe(6000000);
});
it("preserves recorded totals even when they exceed the standard estimate limit", () => {
  const data = prepareYear(
    [[]],
    "2026-01-31",
    categories,
    {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 300000,
      schedule: "monthly",
      paychecks: [
        { ...check, gross: 30000, pretax: 25000, investments: 25000 },
      ],
      deductions: [
        {
          label: "401k",
          type: "pretax-investment",
          unit: "percent",
          amount: 10,
        },
      ],
    },
    []
  );
  expect(data.invested).toBe(2500000);
  expect(data.estimate.amount).toBe(0);
  expect(data.payroll.map((r) => r.amount)).toEqual([2450000, 50000]);
});

it("groups income by category ID and keeps payees available in each breakdown", () => {
  const income = new Map(categories);
  income.set(4, {
    name: "Interest",
    is_income: true,
    exclude_from_totals: false,
  });
  income.set(5, {
    name: "Dividends",
    is_income: true,
    exclude_from_totals: false,
  });
  const data = prepareYear(
    [
      [
        tx(1, -12, 4, { payee: "First Bank" }),
        tx(2, -9, 4, { payee: "Second Bank" }),
        tx(3, -10, 5, { payee: "First Bank" }),
        tx(4, -8, 2, { category_id: null, payee: "Gift" }),
        tx(5, -6, 2, { category_id: null, payee: "Rebate" }),
      ],
    ],
    "2026-01-31",
    income,
    EMPTY_SALARY_PLAN,
    []
  );
  expect(data.income).toBe(4500);
  expect(summarizeYear(data, "Separate", new Set()).left).toMatchObject([
    { name: "Interest", amount: 2100, transactions: [{ id: 1 }, { id: 2 }] },
    {
      name: "Uncategorized",
      amount: 1400,
      transactions: [{ id: 4 }, { id: 5 }],
    },
    { name: "Dividends", amount: 1000, transactions: [{ id: 3 }] },
  ]);
});
it("uses the payroll category name even when only pay stubs are available", () => {
  const result = summarizeYear(year([], [check]), "Separate", new Set());
  expect(result.left).toMatchObject([
    { name: "Paycheck", kind: "pay", amount: 10000, transactions: [] },
  ]);
});

it("breaks down recorded taxes, named benefits, and employer match from stubs and plan", () => {
  const stub = {
    date: "2026-01-15",
    gross: 5000,
    pretax: 600,
    investments: 400,
    posttax: 50,
    federal: 800,
    stateAndLocal: 250,
    socialSecurity: 310,
    medicare: 72.5,
  };
  const data = prepareYear(
    [
      [tx(1, -2917.5, 1, { date: "2026-01-15" })],
      [tx(2, -2917.5, 1, { date: "2026-02-15" })],
    ],
    "2026-02-28",
    categories,
    {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 60000,
      schedule: "monthly",
      employerMatchPerPaycheck: 200,
      paychecks: [stub],
      deductions: [
        {
          label: "Health insurance",
          type: "pretax-benefit",
          unit: "fixed",
          amount: 200,
        },
        { label: "Dental", type: "benefit", unit: "fixed", amount: 50 },
        {
          label: "401(k)",
          type: "pretax-investment",
          unit: "fixed",
          amount: 400,
        },
      ],
    },
    []
  );
  expect(data.gross.recordedTaxes).toMatchObject([
    { name: "Federal income tax", amount: 80000, kind: "tax" },
    { name: "Social Security", amount: 31000, kind: "tax" },
    { name: "State & local tax", amount: 25000, kind: "tax" },
    { name: "Medicare", amount: 7250, kind: "tax" },
  ]);
  // One recorded stub + one uncovered posted payday estimated from stub median.
  expect(data.gross.taxes).toMatchObject([
    { name: "Federal income tax", amount: 160000, kind: "tax" },
    { name: "Social Security", amount: 62000, kind: "tax" },
    { name: "State & local tax", amount: 50000, kind: "tax" },
    { name: "Medicare", amount: 14500, kind: "tax" },
  ]);
  expect(data.gross.recordedBenefits).toMatchObject([
    { name: "Health insurance", amount: 20000, kind: "benefit" },
    { name: "Dental", amount: 5000, kind: "benefit" },
  ]);
  expect(data.gross.benefits).toMatchObject([
    { name: "Health insurance", amount: 40000, kind: "benefit" },
    { name: "Dental", amount: 10000, kind: "benefit" },
  ]);
  expect(data.gross.employerMatch).toEqual({
    amount: 40000,
    perCheck: 20000,
    checks: 2,
  });
});

it("projects taxes, benefits, and employer match from the salary plan when no stubs exist", () => {
  const data = prepareYear(
    [
      [
        tx(1, -3000, 1, { date: "2026-01-15" }),
        tx(2, -3000, 1, { date: "2026-01-30" }),
      ],
    ],
    "2026-01-31",
    categories,
    {
      ...EMPTY_SALARY_PLAN,
      annualSalary: 108000,
      schedule: "semimonthly",
      employerMatchPerPaycheck: 135,
      deductions: [
        {
          label: "Income tax withholding",
          type: "tax",
          unit: "percent",
          amount: 24,
        },
        {
          label: "Health insurance",
          type: "benefit",
          unit: "fixed",
          amount: 85,
        },
        {
          label: "Workplace retirement",
          type: "pretax-investment",
          unit: "percent",
          amount: 8,
        },
      ],
    },
    []
  );
  expect(data.gross.recordedTaxes).toEqual([]);
  expect(data.gross.taxes).toMatchObject([
    { name: "Income tax withholding", amount: 216000, kind: "tax" },
  ]);
  expect(data.gross.benefits).toMatchObject([
    { name: "Health insurance", amount: 17000, kind: "benefit" },
  ]);
  expect(data.gross.employerMatch).toEqual({
    amount: 27000,
    perCheck: 13500,
    checks: 2,
  });
});

it("groups only eligible income and adds a second salary's deductions once", () => {
  const cats = new Map(categories);
  for (const id of [4, 5])
    cats.set(id, {
      name: "Pay " + id,
      is_income: true,
      exclude_from_totals: false,
    });
  const data = prepareYear(
    [[tx(1, -100, 1), tx(2, -40, 4), tx(3, -25, 5), tx(4, 10, 2)]],
    "2026-01-31",
    cats,
    { ...EMPTY_SALARY_PLAN, paychecks: [check] },
    [],
    new Set(),
    "USD",
    {
      sources: [
        {
          name: "Second salary",
          ids: [2, 4, 5],
          basis: "net",
          tax: 20,
          benefits: 5,
          investments: 10,
          match: 2,
        },
      ],
      allocations: {},
    }
  );
  const { left } = summarizeYear(data, "Separate", new Set());
  expect(left).toMatchObject([
    { name: "Paycheck", amount: 10000 },
    {
      name: "Second salary",
      amount: 6500,
      transactions: [{ id: 2 }, { id: 3 }],
    },
  ]);
  expect(additionalPayroll(left)).toMatchObject({
    added: 3700,
    sources: [{ amount: 10000 }, { amount: 10000 }, { amount: 200 }],
    taxes: [{ amount: 2000 }],
    benefits: [{ amount: 500 }],
    investments: [{ amount: 1000 }, { amount: 200 }],
  });
  expect(data.invested).toBe(1500);
  expect(data.conflicts).toEqual([]);
});
it("reconciles split pay across linked income categories and respects recorded gross", () => {
  const cats = new Map(categories);
  cats.set(4, { name: "Wages", is_income: true, exclude_from_totals: false });
  const run = (basis: "plan" | "recorded") =>
    prepareYear(
      [[tx(1, -60, 1), tx(2, -40, 4)]],
      "2026-01-31",
      cats,
      { ...EMPTY_SALARY_PLAN, paycheckCategoryId: 1, paychecks: [check] },
      [],
      new Set(),
      "USD",
      {
        sources: [
          {
            name: "Salary",
            ids: [4, 1],
            basis,
            tax: 0,
            benefits: 0,
            investments: 0,
            match: 0,
          },
        ],
        allocations: {},
      }
    );
  expect(run("plan")).toMatchObject({
    income: 10000,
    invested: 1500,
    conflicts: [],
    sources: [{ name: "Salary", kind: "pay", amount: 10000 }],
  });
  expect(run("recorded")).toMatchObject({
    income: 10000,
    invested: 0,
    conflicts: [],
  });
});
it("keeps direct taxes and savings out of one-offs while retaining cash movement", () => {
  const cats = new Map(categories);
  cats.set(4, {
    name: "Income tax",
    is_income: false,
    exclude_from_totals: false,
  });
  const data = prepareYear(
    [[tx(1, -100, 1), tx(2, 30, 4), tx(3, -5, 4), tx(4, 10, 2)]],
    "2026-01-31",
    cats,
    EMPTY_SALARY_PLAN,
    [],
    new Set(),
    "USD",
    { sources: [], allocations: { 2: "saving" } }
  );
  const summary = summarizeYear(data, "Hide", new Set([2, 4]));
  expect(summary).toMatchObject({
    paidTax: 2500,
    savedTransfers: 1000,
    count: 0,
    balance: 6500,
    monthly: [{ spending: 0, spent: 3500 }],
  });
  expect(summary.right.map((r) => r.kind)).toEqual([
    "surplus",
    "paidTax",
    "transfer",
  ]);
});

it("only removes matching payroll deposits from investment accounts", () => {
  const run = (credit: number) =>
    prepareYear(
      [[tx(1, -100, 1), tx(2, -credit, 1, { plaid_account_id: 7 })]],
      "2026-01-31",
      categories,
      { ...EMPTY_SALARY_PLAN, paychecks: [check] },
      [],
      new Set(),
      "USD",
      undefined,
      new Set(["plaid-7"])
    );
  expect(run(15)).toMatchObject({
    income: 10000,
    invested: 1500,
    monthly: [{ received: 10000 }],
    conflicts: [],
  });
  expect(run(12)).toMatchObject({
    income: 11200,
    monthly: [{ received: 11200 }],
  });
});
