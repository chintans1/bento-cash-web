import { ledgerTotals, transferCategoryIds } from "../ledger-totals";
import { describe, it, expect } from "vitest";
import { spendingComparisonPeriod } from "../../date-utils";
import type { Transaction, Category, CategoriesResponse } from "../client";
import type { CategoryInfo } from "../categories";
import {
  categoryFilterIds,
  buildCategoryMap,
  buildCategoryData,
  filterSpendTransactions,
  filterIncomeTxs,
  getSortedIncomeTxs,
  getSortedSpendTxs,
  getPeakDayTxs,
  computeQuickStats,
  computeCategoryTotals,
  computeTransactionSummary,
  computeLedgerSummary,
  largestSpendingChanges,
  computeMerchantTotals,
  computeMonthTotals,
  computeDailySpend,
  computeMoMDeltas,
  countUncategorized,
  computeAverageMonthlySpend,
  getTransactionsForCategory,
} from "../analytics";

// ── Fixtures ─────────────────────────────────────────────────────────────────

function makeTx(
  overrides: { amount: string } & Partial<Transaction>
): Transaction {
  return {
    id: 1,
    date: "2026-01-15",
    currency: "usd",
    // Defaults to the amount, so a test that doesn't care about currency
    // conversion can keep passing only `amount`.
    to_base: parseFloat(overrides.amount),
    recurring_id: null,
    payee: "Test Payee",
    original_name: null,
    category_id: null,
    plaid_account_id: null,
    manual_account_id: null,
    external_id: null,
    tag_ids: [],
    notes: null,
    status: "reviewed",
    is_pending: false,
    created_at: "2026-01-15T12:00:00Z",
    updated_at: "2026-01-15T12:00:00Z",
    split_parent_id: null,
    is_group_parent: false,
    group_parent_id: null,
    source: "manual",
    ...overrides,
  };
}

const CAT_DEFAULTS = {
  description: null,
  is_income: false,
  exclude_from_budget: false,
  exclude_from_totals: false,
  updated_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  group_id: null,
  is_group: false,
  archived: false,
  archived_at: null,
  order: null,
  collapsed: false,
};

function makeCat(
  overrides: { id: number; name: string } & Partial<Category>
): Category {
  return { ...CAT_DEFAULTS, ...overrides } as Category;
}

function makeChildCat(
  id: number,
  name: string,
  groupId: number,
  overrides: Record<string, unknown> = {}
) {
  return {
    id,
    name,
    description: null,
    is_income: false,
    exclude_from_budget: false,
    exclude_from_totals: false,
    updated_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    group_id: groupId,
    is_group: false as const,
    archived: false,
    archived_at: null,
    order: null,
    collapsed: false,
    ...overrides,
  };
}

// ── buildCategoryMap ──────────────────────────────────────────────────────────

describe("buildCategoryMap", () => {
  it("includes parent and all children in the map", () => {
    const food = makeCat({
      id: 1,
      name: "Food",
      is_group: true,
      children: [
        makeChildCat(10, "Groceries", 1),
        makeChildCat(11, "Restaurants", 1),
      ],
    });
    const map = buildCategoryMap({ categories: [food] });
    expect(map.size).toBe(3);
    expect(map.get(1)?.name).toBe("Food");
    expect(map.get(10)?.name).toBe("Groceries");
    expect(map.get(11)?.name).toBe("Restaurants");
  });

  it("includes a standalone category with no children", () => {
    const map = buildCategoryMap({
      categories: [makeCat({ id: 5, name: "Travel" })],
    });
    expect(map.size).toBe(1);
    expect(map.get(5)?.name).toBe("Travel");
  });

  it("returns an empty map for empty categories", () => {
    expect(buildCategoryMap({ categories: [] }).size).toBe(0);
  });

  it("stores exclude_from_totals from children", () => {
    const transfers = makeCat({
      id: 2,
      name: "Transfers",
      is_group: true,
      children: [
        makeChildCat(20, "Transfer Out", 2, { exclude_from_totals: true }),
      ],
    });
    const map = buildCategoryMap({ categories: [transfers] });
    expect(map.get(20)?.exclude_from_totals).toBe(true);
  });
});

// ── buildCategoryData ─────────────────────────────────────────────────────────

describe("buildCategoryData", () => {
  it("orders top-level and grouped categories, placing null orders last alphabetically", () => {
    const children = [
      makeChildCat(21, "Zulu", 2),
      makeChildCat(22, "Beta", 2, { order: 2 }),
      makeChildCat(23, "Alpha", 2),
      makeChildCat(24, "First child", 2, { order: 1 }),
    ];
    const res: CategoriesResponse = {
      categories: [
        makeCat({ id: 4, name: "Zebra" }),
        makeCat({
          id: 2,
          name: "Group",
          is_group: true,
          order: 1,
          children,
        }),
        makeCat({ id: 3, name: "Last explicit", order: 2 }),
        makeCat({ id: 5, name: "Apple" }),
        makeCat({ id: 1, name: "First", order: 0 }),
      ],
    };
    const { categoryMap, catGroups } = buildCategoryData(res);

    expect(catGroups).toEqual([
      { groupId: null, groupName: null, items: [{ id: 1, name: "First" }] },
      {
        groupId: 2,
        groupName: "Group",
        items: [
          { id: 24, name: "First child" },
          { id: 22, name: "Beta" },
          { id: 23, name: "Alpha" },
          { id: 21, name: "Zulu" },
        ],
      },
      {
        groupId: null,
        groupName: null,
        items: [
          { id: 3, name: "Last explicit" },
          { id: 5, name: "Apple" },
          { id: 4, name: "Zebra" },
        ],
      },
    ]);
    expect([...categoryMap.keys()]).toEqual([1, 2, 24, 22, 23, 21, 3, 5, 4]);
    expect(res.categories.map(({ id }) => id)).toEqual([4, 2, 3, 5, 1]);
    expect(children.map(({ id }) => id)).toEqual([21, 22, 23, 24]);
  });

  it("collapses standalones into a single null-groupId entry", () => {
    const res: CategoriesResponse = {
      categories: [
        makeCat({ id: 1, name: "Travel" }),
        makeCat({ id: 2, name: "Health" }),
      ],
    };
    const { catGroups } = buildCategoryData(res);
    expect(catGroups).toHaveLength(1);
    expect(catGroups[0].groupId).toBeNull();
    expect(catGroups[0].items.map(({ name }) => name)).toEqual([
      "Health",
      "Travel",
    ]);
  });

  it("builds the categoryMap in the same pass", () => {
    const res: CategoriesResponse = {
      categories: [makeCat({ id: 7, name: "Shopping" })],
    };
    const { categoryMap } = buildCategoryData(res);
    expect(categoryMap.get(7)?.name).toBe("Shopping");
  });
});

// ── filterSpendTransactions ───────────────────────────────────────────────────

describe("filterSpendTransactions", () => {
  const catMap = new Map([
    [1, { name: "Food", is_income: false, exclude_from_totals: false }],
    [2, { name: "Transfers", is_income: false, exclude_from_totals: true }],
  ]);

  it("includes transactions with null category_id (uncategorized)", () => {
    const tx = makeTx({ amount: "30.00", category_id: null });
    expect(filterSpendTransactions([tx], catMap)).toHaveLength(1);
  });

  it("includes transactions in a normal category", () => {
    const tx = makeTx({ amount: "30.00", category_id: 1 });
    expect(filterSpendTransactions([tx], catMap)).toHaveLength(1);
  });

  it("excludes transactions in an exclude_from_totals category", () => {
    const tx = makeTx({ amount: "30.00", category_id: 2 });
    expect(filterSpendTransactions([tx], catMap)).toHaveLength(0);
  });

  it("keeps categorized refunds in spending and excludes uncategorized credits", () => {
    const refund = makeTx({ amount: "-50.00", category_id: 1 });
    const deposit = makeTx({ amount: "-25.00", category_id: null });
    expect(filterSpendTransactions([refund, deposit], catMap)).toEqual([
      refund,
    ]);
  });

  it("excludes exclude_from_totals categories", () => {
    const tx = makeTx({ amount: "25.00", category_id: 2 });
    expect(filterSpendTransactions([tx], catMap)).toHaveLength(0);
  });

  it("excludes pending transactions, like the income and uncategorized filters", () => {
    const tx = makeTx({ amount: "25.00", category_id: 1, is_pending: true });
    expect(filterSpendTransactions([tx], catMap)).toHaveLength(0);
  });

  it("keeps spend totals reconcilable with the category drill-down", () => {
    // A pending charge used to land in the totals but not in the drill-down.
    const txs = [
      makeTx({ id: 1, amount: "10.00", category_id: 1 }),
      makeTx({ id: 2, amount: "90.00", category_id: 1, is_pending: true }),
    ];
    const total = filterSpendTransactions(txs, catMap).reduce(
      (sum, tx) => sum + parseFloat(tx.amount),
      0
    );
    expect(total).toBe(10);
    expect(getTransactionsForCategory(txs, 1, catMap)).toHaveLength(1);
  });
});

// ── computeCategoryTotals ─────────────────────────────────────────────────────

describe("computeCategoryTotals", () => {
  const catMap = new Map([
    [1, { name: "Food", is_income: false, exclude_from_totals: false }],
    [2, { name: "Transport", is_income: false, exclude_from_totals: false }],
  ]);

  it("accumulates spend for the same category", () => {
    const txs = [
      makeTx({ amount: "20.00", category_id: 1 }),
      makeTx({ amount: "30.00", category_id: 1 }),
    ];
    const totals = computeCategoryTotals(txs, catMap);
    expect(totals[0].id).toBe(1);
    expect(totals[0].spend).toBeCloseTo(50);
    expect(totals[0].txCount).toBe(2);
  });

  it("sorts by spend descending", () => {
    const txs = [
      makeTx({ amount: "10.00", category_id: 1 }),
      makeTx({ amount: "50.00", category_id: 2 }),
    ];
    const totals = computeCategoryTotals(txs, catMap);
    expect(totals[0].id).toBe(2);
    expect(totals[1].id).toBe(1);
  });

  it("respects the limit parameter", () => {
    const txs = [
      makeTx({ amount: "10.00", category_id: 1 }),
      makeTx({ amount: "20.00", category_id: 2 }),
    ];
    expect(computeCategoryTotals(txs, catMap, 1)).toHaveLength(1);
  });

  it("groups uncategorized transactions under id -1", () => {
    const tx = makeTx({ amount: "15.00", category_id: null });
    const totals = computeCategoryTotals([tx], catMap);
    expect(totals[0].id).toBe(-1);
    expect(totals[0].name).toBe("Uncategorized");
  });
});

describe("computeTransactionSummary", () => {
  it("reserves categorized pending purchases once while comparisons stay posted", () => {
    const categories = new Map([
      [1, { name: "Dining", is_income: false, exclude_from_totals: false }],
      [2, { name: "Transfers", is_income: false, exclude_from_totals: true }],
      [3, { name: "Salary", is_income: true, exclude_from_totals: false }],
    ]);
    const pending = makeTx({
      amount: "100",
      to_base: 12,
      category_id: 1,
      is_pending: true,
    });
    const transactions = [
      makeTx({ amount: "20", category_id: 1 }),
      pending,
      ...[
        { category_id: 2 },
        { category_id: 3 },
        { category_id: null },
        { to_base: -10 },
        { status: "delete_pending" as const },
        { group_parent_id: 9 },
        { is_split_parent: true },
      ].map((patch) => ({ ...pending, ...patch })),
    ];
    expect(computeLedgerSummary(transactions, categories)).toMatchObject({
      spend: 20,
      income: 0,
      pendingSpend: 12,
      pendingCount: 1,
      spendingCategories: [{ id: 1, amount: 32, pending: 12, txCount: 2 }],
    });
    expect(
      computeTransactionSummary(transactions, categories).spendingCategories
    ).toEqual([{ id: 1, name: "Dining", amount: 20, txCount: 1 }]);
    expect(
      computeLedgerSummary([{ ...pending, is_pending: false }], categories)
    ).toMatchObject({ spend: 12, pendingCount: 0, pendingSpend: 0 });
  });

  it("compares the same days when the previous month is shorter", () => {
    const today = new Date(2026, 2, 30);
    const period = spendingComparisonPeriod(2026, 3, today);
    expect(period.currentThrough).toBe("2026-03-28");
    expect(period.previousThrough).toBe("2026-02-28");
    expect(
      spendingComparisonPeriod(2026, 2, today).currentThrough
    ).toBeUndefined();

    const categories = new Map([
      [1, { name: "Shopping", is_income: false, exclude_from_totals: false }],
    ]);
    const transactions = [
      makeTx({ amount: "30", category_id: 1, date: "2026-03-28" }),
      makeTx({ amount: "-12", category_id: 1, date: "2026-03-28" }),
      makeTx({ amount: "40", category_id: 1, date: "2026-03-29" }),
    ];

    expect(
      computeTransactionSummary(transactions, categories, period.currentThrough)
        .spend
    ).toBe(18);
    expect(computeTransactionSummary(transactions, categories).spend).toBe(58);
  });

  it("ranks income categories by converted inflows and skips pending and excluded activity", () => {
    const categories = new Map([
      [1, { name: "Paycheck", is_income: true, exclude_from_totals: false }],
      [2, { name: "Transfers", is_income: false, exclude_from_totals: true }],
    ]);
    const transactions = [
      makeTx({ amount: "-100", to_base: -80, category_id: 1 }),
      makeTx({ amount: "-30", category_id: 1 }),
      makeTx({ amount: "-15" }),
      makeTx({ amount: "40", category_id: 1 }),
      makeTx({ amount: "-200", category_id: 2 }),
      makeTx({ amount: "-300", category_id: 1, is_pending: true }),
    ];

    expect(
      computeTransactionSummary(transactions, categories).incomeCategories
    ).toEqual([
      { id: 1, name: "Paycheck", amount: 110, txCount: 2 },
      { id: -1, name: "Uncategorized", amount: 15, txCount: 1 },
    ]);
  });

  it("keeps excess refunds in spending and omits categories that net to zero", () => {
    const categories = new Map([
      [1, { name: "Netflix", is_income: false, exclude_from_totals: false }],
      [2, { name: "Shopping", is_income: false, exclude_from_totals: false }],
      [3, { name: "Dining", is_income: false, exclude_from_totals: false }],
    ]);
    const transactions = [
      makeTx({ amount: "20", category_id: 1 }),
      makeTx({ amount: "-15", to_base: -12, category_id: 1 }),
      makeTx({ amount: "-20", category_id: 1, is_pending: true }),
      makeTx({ amount: "20", category_id: 2 }),
      makeTx({ amount: "-24", category_id: 2 }),
      makeTx({ amount: "0.1", category_id: 3 }),
      makeTx({ amount: "0.2", category_id: 3 }),
      makeTx({ amount: "-0.3", category_id: 3 }),
    ];

    expect(computeTransactionSummary(transactions, categories)).toEqual({
      spend: 4,
      income: 0,
      spendingCategories: [
        { id: 1, name: "Netflix", amount: 8, txCount: 2 },
        { id: 2, name: "Shopping", amount: -4, txCount: 2 },
      ],
      incomeCategories: [],
    });
  });
});

// ── computeMerchantTotals ─────────────────────────────────────────────────────

describe("currency basis", () => {
  const catMap = new Map<number, CategoryInfo>();

  // `amount` is in the transaction's own currency; `to_base` is the same
  // amount in the user's primary currency. Summing `amount` mixed currencies
  // together for anyone with a foreign account, so every total reads to_base.
  const foreign = makeTx({ amount: "100.00", to_base: 12.5, category_id: 1 });

  it("totals spend in to_base, not the raw amount", () => {
    expect(computeMonthTotals([foreign], catMap).spend).toBe(12.5);
  });

  it("groups category spend by to_base", () => {
    expect(computeCategoryTotals([foreign], catMap)[0].spend).toBe(12.5);
  });

  it("classifies income by to_base sign", () => {
    const credit = makeTx({ amount: "100.00", to_base: -12.5 });
    expect(filterIncomeTxs([credit], catMap)).toHaveLength(1);
    expect(computeMonthTotals([credit], catMap).income).toBe(12.5);
  });
});

describe("computeMerchantTotals", () => {
  const catMap = new Map([
    [1, { name: "Food", is_income: false, exclude_from_totals: false }],
  ]);

  it("groups transactions by payee and sorts descending", () => {
    const txs = [
      makeTx({ amount: "10.00", payee: "Starbucks" }),
      makeTx({ amount: "40.00", payee: "Whole Foods" }),
      makeTx({ amount: "15.00", payee: "Starbucks" }),
    ];
    const totals = computeMerchantTotals(txs, catMap);
    expect(totals[0].payee).toBe("Whole Foods");
    expect(totals[1].payee).toBe("Starbucks");
    expect(totals[1].spend).toBeCloseTo(25);
    expect(totals[1].txCount).toBe(2);
  });

  it("trims whitespace from payee", () => {
    const tx = makeTx({ amount: "20.00", payee: "  Trader Joe's  " });
    const totals = computeMerchantTotals([tx], catMap);
    expect(totals[0].payee).toBe("Trader Joe's");
  });

  it("uses 'Unknown' for empty payee", () => {
    const tx = makeTx({ amount: "10.00", payee: "" });
    const totals = computeMerchantTotals([tx], catMap);
    expect(totals[0].payee).toBe("Unknown");
  });

  it("excludes recurring transactions", () => {
    const txs = [
      makeTx({ amount: "50.00", payee: "Cafe" }),
      makeTx({ amount: "2000.00", payee: "Landlord", recurring_id: 42 }),
    ];
    const totals = computeMerchantTotals(txs, catMap);

    expect(totals).toHaveLength(1);
    expect(totals[0].payee).toBe("Cafe");
  });
});

// ── computeDailySpend ─────────────────────────────────────────────────────────

describe("computeDailySpend", () => {
  const catMap = new Map<
    number,
    { name: string; is_income: boolean; exclude_from_totals: boolean }
  >();

  it("returns an entry for every day in the month (zero-filled)", () => {
    const result = computeDailySpend([], catMap, 2026, 1);
    expect(result).toHaveLength(31); // January has 31 days
    expect(result.every((d) => d.amount === 0 && d.recurring === 0)).toBe(true);
  });

  it("accumulates non-recurring spend on the correct day", () => {
    const txs = [
      makeTx({ amount: "25.00", date: "2026-01-10" }),
      makeTx({ amount: "15.00", date: "2026-01-10" }),
    ];
    const result = computeDailySpend(txs, catMap, 2026, 1);
    const day10 = result.find((d) => d.date === "2026-01-10");
    expect(day10?.amount).toBeCloseTo(40);
    expect(day10?.recurring).toBeCloseTo(0);
  });

  it("splits recurring and non-recurring spend into separate fields", () => {
    const txs = [
      makeTx({ amount: "50.00", date: "2026-01-01" }),
      makeTx({ amount: "1500.00", date: "2026-01-01", recurring_id: 99 }),
    ];
    const result = computeDailySpend(txs, catMap, 2026, 1);
    const day1 = result.find((d) => d.date === "2026-01-01");
    expect(day1?.amount).toBeCloseTo(50);
    expect(day1?.recurring).toBeCloseTo(1500);
  });

  it("returns entries sorted by date ascending", () => {
    const result = computeDailySpend([], catMap, 2026, 1);
    expect(result[0].date).toBe("2026-01-01");
    expect(result[30].date).toBe("2026-01-31");
  });

  it("handles February correctly (28 days in non-leap year)", () => {
    const result = computeDailySpend([], catMap, 2026, 2);
    expect(result).toHaveLength(28);
    expect(result[27].date).toBe("2026-02-28");
  });
});

// ── computeMoMDeltas ──────────────────────────────────────────────────────────

describe("computeMoMDeltas", () => {
  it("computes percentage change correctly", () => {
    const current = [{ id: 1, name: "Food", spend: 150, txCount: 5 }];
    const prev = [{ id: 1, name: "Food", spend: 100, txCount: 4 }];
    const deltas = computeMoMDeltas(current, prev);
    expect(deltas.get(1)?.pct).toBeCloseTo(50);
  });

  it("returns null pct when no previous spend", () => {
    const current = [{ id: 1, name: "Food", spend: 100, txCount: 3 }];
    const deltas = computeMoMDeltas(current, []);
    expect(deltas.get(1)?.pct).toBeNull();
  });

  it("returns negative pct for a spend decrease", () => {
    const current = [{ id: 1, name: "Food", spend: 50, txCount: 2 }];
    const prev = [{ id: 1, name: "Food", spend: 100, txCount: 4 }];
    const deltas = computeMoMDeltas(current, prev);
    expect(deltas.get(1)?.pct).toBeCloseTo(-50);
  });

  it("includes correct currentSpend and prevSpend", () => {
    const current = [{ id: 1, name: "Food", spend: 200, txCount: 5 }];
    const prev = [{ id: 1, name: "Food", spend: 150, txCount: 4 }];
    const delta = computeMoMDeltas(current, prev).get(1)!;
    expect(delta.currentSpend).toBe(200);
    expect(delta.prevSpend).toBe(150);
  });
});

// ── countUncategorized ────────────────────────────────────────────────────────

describe("countUncategorized", () => {
  it("counts non-pending transactions with null category_id", () => {
    const txs = [
      makeTx({ amount: "10.00", category_id: null }),
      makeTx({ amount: "20.00", category_id: null }),
    ];
    expect(countUncategorized(txs)).toBe(2);
  });

  it("excludes pending transactions", () => {
    const tx = makeTx({ amount: "10.00", category_id: null, is_pending: true });
    expect(countUncategorized([tx])).toBe(0);
  });

  it("does not count transactions that have a category", () => {
    const tx = makeTx({ amount: "10.00", category_id: 1 });
    expect(countUncategorized([tx])).toBe(0);
  });
});

// ── computeAverageMonthlySpend ────────────────────────────────────────────────

describe("computeAverageMonthlySpend", () => {
  const catMap = new Map<
    number,
    { name: string; is_income: boolean; exclude_from_totals: boolean }
  >();

  it("returns 0 for empty input", () => {
    expect(computeAverageMonthlySpend([], catMap)).toBe(0);
  });

  it("returns the total for a single month", () => {
    const txs = [makeTx({ amount: "100.00" }), makeTx({ amount: "50.00" })];
    expect(computeAverageMonthlySpend([txs], catMap)).toBeCloseTo(150);
  });

  it("returns the mean across multiple months", () => {
    const jan = [makeTx({ amount: "100.00" })];
    const feb = [makeTx({ amount: "200.00" })];
    expect(computeAverageMonthlySpend([jan, feb], catMap)).toBeCloseTo(150);
  });
});

// ── getTransactionsForCategory ────────────────────────────────────────────────

describe("getTransactionsForCategory", () => {
  const catMap = new Map<number, CategoryInfo>([
    [1, { name: "Electronics", is_income: false, exclude_from_totals: false }],
  ]);

  it("returns transactions for the given category sorted by amount descending", () => {
    const txs = [
      makeTx({ id: 1, amount: "10.00", category_id: 1 }),
      makeTx({ id: 2, amount: "50.00", category_id: 1 }),
      makeTx({ id: 3, amount: "30.00", category_id: 1 }),
    ];
    const result = getTransactionsForCategory(txs, 1, catMap);
    expect(result[0].id).toBe(2);
    expect(result[1].id).toBe(3);
    expect(result[2].id).toBe(1);
  });

  it("returns at most 5 transactions", () => {
    const txs = Array.from({ length: 8 }, (_, i) =>
      makeTx({ id: i, amount: "10.00", category_id: 1 })
    );
    expect(getTransactionsForCategory(txs, 1, catMap)).toHaveLength(5);
  });

  it("returns uncategorized transactions when categoryId is -1", () => {
    const txs = [
      makeTx({ id: 1, amount: "20.00", category_id: null }),
      makeTx({ id: 2, amount: "30.00", category_id: 5 }),
    ];
    const result = getTransactionsForCategory(txs, -1, catMap);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(1);
  });

  it("includes refunds and skips pending transactions", () => {
    const txs = [
      makeTx({ id: 1, amount: "20.00", category_id: 1, is_pending: true }),
      makeTx({ id: 2, amount: "-10.00", category_id: 1 }),
      makeTx({ id: 3, amount: "15.00", category_id: 1 }),
    ];
    const result = getTransactionsForCategory(txs, 1, catMap);
    expect(result.map((tx) => tx.id)).toEqual([3, 2]);
  });
});

// ── filterIncomeTxs ───────────────────────────────────────────────────────────

describe("filterIncomeTxs", () => {
  const catMap = new Map([
    [1, { name: "Salary", is_income: true, exclude_from_totals: false }],
    [2, { name: "Transfers", is_income: false, exclude_from_totals: true }],
    [3, { name: "Electronics", is_income: false, exclude_from_totals: false }],
  ]);

  it("includes uncategorized credits using the uncategorized sentinel", () => {
    const tx = makeTx({ amount: "-500.00", category_id: -1 });
    expect(filterIncomeTxs([tx], catMap)).toEqual([tx]);
  });

  it("excludes debits and zero amounts even in an income category", () => {
    const txs = [
      makeTx({ amount: "50.00", category_id: 1 }),
      makeTx({ amount: "0.00", category_id: 1 }),
    ];
    expect(filterIncomeTxs(txs, catMap)).toEqual([]);
  });

  it("excludes credits in spending and unavailable categories", () => {
    const txs = [
      makeTx({ amount: "-50.00", category_id: 3 }),
      makeTx({ amount: "-25.00", category_id: 99 }),
    ];
    expect(filterIncomeTxs(txs, catMap)).toEqual([]);
  });

  it("excludes pending transactions", () => {
    const tx = makeTx({ amount: "-500.00", is_pending: true });
    expect(filterIncomeTxs([tx], catMap)).toHaveLength(0);
  });

  it("excludes transactions in exclude_from_totals categories (e.g. transfers)", () => {
    const tx = makeTx({ amount: "-500.00", category_id: 2 });
    expect(filterIncomeTxs([tx], catMap)).toHaveLength(0);
  });

  it("includes transactions with null category_id", () => {
    const tx = makeTx({ amount: "-200.00", category_id: null });
    expect(filterIncomeTxs([tx], catMap)).toHaveLength(1);
  });

  it("includes income-category transactions", () => {
    const tx = makeTx({ amount: "-3000.00", category_id: 1 });
    expect(filterIncomeTxs([tx], catMap)).toHaveLength(1);
  });
});

// ── getSortedIncomeTxs ────────────────────────────────────────────────────────

describe("getSortedIncomeTxs", () => {
  const catMap = new Map<
    number,
    { name: string; is_income: boolean; exclude_from_totals: boolean }
  >();

  it("sorts by date descending (newest first)", () => {
    const txs = [
      makeTx({ id: 1, amount: "-100.00", date: "2026-01-05" }),
      makeTx({ id: 2, amount: "-3000.00", date: "2026-01-20" }),
      makeTx({ id: 3, amount: "-500.00", date: "2026-01-12" }),
    ];
    const result = getSortedIncomeTxs(txs, catMap);
    expect(result.map((t) => t.id)).toEqual([2, 3, 1]);
  });

  it("puts the largest credit first within a day", () => {
    const txs = [
      makeTx({ id: 1, amount: "-100.00", date: "2026-01-10" }),
      makeTx({ id: 2, amount: "-3000.00", date: "2026-01-10" }),
    ];
    const result = getSortedIncomeTxs(txs, catMap);
    expect(result.map((t) => t.id)).toEqual([2, 1]);
  });
});

// ── getSortedSpendTxs ─────────────────────────────────────────────────────────

describe("getSortedSpendTxs", () => {
  const catMap = new Map([
    [1, { name: "Food", is_income: false, exclude_from_totals: false }],
  ]);

  it("sorts by date descending (newest first)", () => {
    const txs = [
      makeTx({ id: 1, amount: "10.00", date: "2026-01-05" }),
      makeTx({ id: 2, amount: "80.00", date: "2026-01-20" }),
      makeTx({ id: 3, amount: "40.00", date: "2026-01-12" }),
    ];
    const result = getSortedSpendTxs(txs, catMap);
    expect(result.map((t) => t.id)).toEqual([2, 3, 1]);
  });

  it("puts the largest spend first within a day", () => {
    const txs = [
      makeTx({ id: 1, amount: "10.00", date: "2026-01-10" }),
      makeTx({ id: 2, amount: "80.00", date: "2026-01-10" }),
    ];
    const result = getSortedSpendTxs(txs, catMap);
    expect(result.map((t) => t.id)).toEqual([2, 1]);
  });

  it("excludes income and exclude_from_totals transactions", () => {
    const transfers = new Map([
      [1, { name: "Transfers", is_income: false, exclude_from_totals: true }],
    ]);
    const txs = [
      makeTx({ amount: "-100.00" }),
      makeTx({ amount: "50.00", category_id: 1 }),
    ];
    expect(getSortedSpendTxs(txs, transfers)).toHaveLength(0);
  });
});

// ── getPeakDayTxs ─────────────────────────────────────────────────────────────

describe("getPeakDayTxs", () => {
  it("returns only transactions on the given date", () => {
    const txs = [
      makeTx({ id: 1, amount: "50.00", date: "2026-01-10" }),
      makeTx({ id: 2, amount: "30.00", date: "2026-01-11" }),
      makeTx({ id: 3, amount: "20.00", date: "2026-01-10" }),
    ];
    const result = getPeakDayTxs(txs, "2026-01-10");
    expect(result).toHaveLength(2);
    expect(result.map((t) => t.id)).toContain(1);
    expect(result.map((t) => t.id)).toContain(3);
  });

  it("returns empty array when no transactions match the date", () => {
    const txs = [makeTx({ amount: "50.00", date: "2026-01-10" })];
    expect(getPeakDayTxs(txs, "2026-01-15")).toHaveLength(0);
  });
});

// ── computeQuickStats ─────────────────────────────────────────────────────────

describe("computeQuickStats", () => {
  const catMap = new Map([
    [1, { name: "Food", is_income: false, exclude_from_totals: false }],
    [2, { name: "Transfers", is_income: false, exclude_from_totals: true }],
  ]);

  const dailySpend = [
    { date: "2026-01-10", amount: 120, recurring: 0 },
    { date: "2026-01-15", amount: 300, recurring: 0 },
    { date: "2026-01-20", amount: 80, recurring: 0 },
  ];

  it("returns null when there are no transactions", () => {
    expect(computeQuickStats([], catMap, 2026, 1, [], new Date())).toBeNull();
  });

  it("computes totalSpend correctly", () => {
    const txs = [makeTx({ amount: "100.00" }), makeTx({ amount: "50.00" })];
    const result = computeQuickStats(txs, catMap, 2026, 1, [], new Date());
    expect(result?.totalSpend).toBeCloseTo(150);
  });

  it("excludes exclude_from_totals transactions from totalSpend", () => {
    const txs = [
      makeTx({ amount: "100.00" }),
      makeTx({ amount: "200.00", category_id: 2 }),
    ];
    const result = computeQuickStats(txs, catMap, 2026, 1, [], new Date());
    expect(result?.totalSpend).toBeCloseTo(100);
  });

  it("computes totalIncome and excludes transfers", () => {
    const txs = [
      makeTx({ amount: "-1000.00" }),
      makeTx({ amount: "-500.00", category_id: 2 }),
    ];
    const result = computeQuickStats(txs, catMap, 2026, 1, [], new Date());
    expect(result?.totalIncome).toBeCloseTo(1000);
  });

  it("uses full month days for avgSpendPerDay in a past month", () => {
    // January 2026 is in the past; today is April 2026
    const today = new Date(2026, 3, 15); // April 15, 2026
    const txs = [makeTx({ amount: "310.00" })]; // 310 / 31 days = 10/day
    const result = computeQuickStats(txs, catMap, 2026, 1, [], today);
    expect(result?.avgSpendPerDay).toBeCloseTo(10);
  });

  it("uses days elapsed for avgSpendPerDay in the current month", () => {
    const today = new Date(2026, 0, 10); // January 10, 2026
    const txs = [makeTx({ amount: "100.00" })]; // 100 / 10 days = 10/day
    const result = computeQuickStats(txs, catMap, 2026, 1, [], today);
    expect(result?.avgSpendPerDay).toBeCloseTo(10);
  });

  it("identifies the peak day and amount from dailySpend", () => {
    const txs = [makeTx({ amount: "10.00" })];
    const result = computeQuickStats(
      txs,
      catMap,
      2026,
      1,
      dailySpend,
      new Date()
    );
    expect(result?.peakDay).toBe("2026-01-15");
    expect(result?.peakAmount).toBe(300);
  });
});

it("expands a group filter but keeps individual and uncategorized filters separate", () => {
  const groups = [
    {
      groupId: 11,
      groupName: "Home",
      items: [
        { id: 6, name: "Utilities" },
        { id: 9, name: "Rent" },
      ],
    },
  ];
  expect(categoryFilterIds(groups, 11)).toEqual(new Set([11, 6, 9]));
  expect(categoryFilterIds(groups, 9)).toEqual(new Set([9]));
  expect(categoryFilterIds(groups, -1)).toEqual(new Set([-1]));
});

describe("largestSpendingChanges", () => {
  const category = (id: number, amount: number, pending = 0) => ({
    id,
    name: String(id),
    amount,
    pending,
    txCount: 1,
  });
  it("ranks only increases in posted spending, excluding credits and pending purchases", () => {
    const changes = largestSpendingChanges(
      [
        category(1, 1132),
        category(2, -325),
        category(3, 200),
        category(4, 900, 900),
        category(5, 90),
        category(6, 100),
      ],
      [category(1, 100)],
      1097
    );
    expect(changes.map((row) => row.delta)).toEqual([1032, 200, 100]);
  });
  it("includes categories that disappeared and hides unchanged comparisons", () => {
    const current = [category(1, 15)];
    const previous = [category(2, 40)];
    expect(largestSpendingChanges(current, previous, -25)).toMatchObject([
      { id: 2, delta: -40 },
    ]);
    expect(largestSpendingChanges(current, [category(2, 15)], 0)).toEqual([]);
  });
});

describe("ledger transfer totals", () => {
  const groups = [
    {
      groupId: 1,
      groupName: "Transfers",
      items: [{ id: 2, name: "Card payment" }],
    },
    {
      groupId: null,
      groupName: null,
      items: [
        { id: 3, name: "transfer" },
        { id: 4, name: "Transfer fee" },
      ],
    },
  ];
  const ids = transferCategoryIds(groups);
  it("uses only the selected category or group instead of automatic matches", () => {
    expect(transferCategoryIds(groups, 4)).toEqual(new Set([4]));
    expect(transferCategoryIds(groups, 1)).toEqual(new Set([1, 2]));
    expect(transferCategoryIds(groups, 2)).toEqual(new Set([2]));
  });
  const totals = (...rows: Transaction[]) =>
    ledgerTotals(rows, new Map(), ids, false);
  it("nets posted group and standalone transfers in base currency", () => {
    expect(
      totals(
        makeTx({ category_id: 2, amount: "10", to_base: 0.3 }),
        makeTx({ category_id: 3, amount: "-0.1" }),
        makeTx({ category_id: 1, amount: "-0.2" }),
        makeTx({ category_id: 4, amount: "5" }),
        makeTx({ category_id: 2, amount: "6", is_pending: true })
      )
    ).toMatchObject({ transferCount: 3, transferNet: 0 });
  });
  it("shows the direction of an unmatched cent", () => {
    expect(totals(makeTx({ category_id: 2, amount: "0.01" })).transferNet).toBe(
      -0.01
    );
    expect(
      totals(makeTx({ category_id: 2, amount: "-0.01" })).transferNet
    ).toBe(0.01);
  });
});
