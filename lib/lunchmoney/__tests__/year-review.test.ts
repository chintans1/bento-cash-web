import { expect, it } from "vitest";
import { EMPTY_SALARY_PLAN } from "@/lib/budget/schema";
import type { Transaction } from "../client";
import { prepareYear, summarizeYear } from "../year-review";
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
