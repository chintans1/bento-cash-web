import { describe, expect, it } from "vitest";
import {
  accountBreakdownForMonth,
  computeAccountHistorySeries,
  computeNetWorthHistory,
  computeNetWorthPerformance,
  computePortfolioHistory,
  historyForAccountGroup,
  paddedChartDomain,
  trailingMonths,
} from "../net-worth-history";
import type { BalanceHistoryAccount } from "../client";
import { partitionInvestments } from "@/lib/accounts/investments";
import type { NormalizedAccount } from "@/lib/accounts/normalize";

function account(
  id: string,
  isLiability: boolean
): Pick<NormalizedAccount, "id" | "isLiability"> {
  return { id, isLiability };
}

const ACCOUNTS = [
  account("manual-1", false),
  account("plaid-2", true),
] as NormalizedAccount[];

function manual(
  id: number,
  balances: [month: string, toBase: number][]
): BalanceHistoryAccount {
  return {
    source: { type: "manual", manual_account_id: id },
    balances: balances.map(([month, to_base], i) => ({
      type: "historical",
      id: id * 100 + i,
      month,
      balance: String(to_base),
      currency: "usd",
      to_base,
      crypto_balance: null,
    })),
  } as BalanceHistoryAccount;
}

function plaid(
  id: number,
  balances: [month: string, toBase: number][]
): BalanceHistoryAccount {
  return {
    ...manual(id, balances),
    source: { type: "plaid", plaid_account_id: id },
  } as BalanceHistoryAccount;
}

describe("computeNetWorthHistory", () => {
  it("nets liabilities off assets, month by month", () => {
    const history = [
      manual(1, [
        ["2026-01", 1000],
        ["2026-02", 1200],
      ]),
      plaid(2, [
        ["2026-01", 400],
        ["2026-02", 300],
      ]),
    ];

    expect(computeNetWorthHistory(history, ACCOUNTS)).toEqual([
      {
        month: "2026-01",
        totalAssets: 1000,
        totalLiabilities: 400,
        netWorth: 600,
      },
      {
        month: "2026-02",
        totalAssets: 1200,
        totalLiabilities: 300,
        netWorth: 900,
      },
    ]);
  });

  it("returns months in ascending order regardless of response order", () => {
    const history = [
      manual(1, [
        ["2026-03", 30],
        ["2026-01", 10],
        ["2026-02", 20],
      ]),
    ];

    expect(
      computeNetWorthHistory(history, ACCOUNTS).map((p) => p.month)
    ).toEqual(["2026-01", "2026-02", "2026-03"]);
  });

  it("carries the last known balance across a gap inside an account's range", () => {
    // February is missing for account 1 — it existed, it just wasn't
    // snapshotted, so carrying 1000 forward is right and dropping it to 0
    // would draw a cliff that never happened.
    const history = [
      manual(1, [
        ["2026-01", 1000],
        ["2026-03", 1100],
      ]),
      manual(3, [
        ["2026-01", 5],
        ["2026-02", 5],
        ["2026-03", 5],
      ]),
    ];

    expect(
      computeNetWorthHistory(history, ACCOUNTS).map((p) => p.totalAssets)
    ).toEqual([1005, 1005, 1105]);
  });

  it("contributes nothing before an account's first month or after its last", () => {
    const history = [
      manual(1, [
        ["2026-01", 100],
        ["2026-02", 100],
        ["2026-03", 100],
      ]),
      // Opened in February, stopped being tracked after February.
      manual(3, [["2026-02", 50]]),
    ];

    expect(
      computeNetWorthHistory(history, ACCOUNTS).map((p) => p.totalAssets)
    ).toEqual([100, 150, 100]);
  });

  it("reads a deleted account's liability status from its archived type", () => {
    const history = [
      {
        source: {
          type: "deleted",
          deleted_account_id: 9,
          name: "Old Card",
          institution_name: null,
          display_name: null,
          account_type: "credit",
          subtype: null,
          mask: null,
          symbol: null,
        },
        balances: [
          {
            type: "historical",
            id: 1,
            month: "2026-01",
            balance: "250",
            currency: "usd",
            to_base: 250,
            crypto_balance: null,
          },
        ],
      } as BalanceHistoryAccount,
    ];

    expect(computeNetWorthHistory(history, ACCOUNTS)).toEqual([
      {
        month: "2026-01",
        totalAssets: 0,
        totalLiabilities: 250,
        netWorth: -250,
      },
    ]);
  });

  it("counts an account missing from the accounts list as an asset", () => {
    const history = [manual(404, [["2026-01", 75]])];

    expect(computeNetWorthHistory(history, ACCOUNTS)).toEqual([
      { month: "2026-01", totalAssets: 75, totalLiabilities: 0, netWorth: 75 },
    ]);
  });

  it("returns nothing for empty history", () => {
    expect(computeNetWorthHistory([], ACCOUNTS)).toEqual([]);
  });
});

describe("trailingMonths", () => {
  const points = ["2026-01", "2026-02", "2026-03", "2026-04"].map((month) => ({
    month,
    totalAssets: 0,
    totalLiabilities: 0,
    netWorth: 0,
  }));

  it("takes the last `count` months ending at the given month", () => {
    expect(trailingMonths(points, "2026-03", 2).map((p) => p.month)).toEqual([
      "2026-02",
      "2026-03",
    ]);
  });

  it("drops months after the end month", () => {
    expect(trailingMonths(points, "2026-02", 12).map((p) => p.month)).toEqual([
      "2026-01",
      "2026-02",
    ]);
  });

  it("returns everything available when there are fewer months than asked for", () => {
    expect(trailingMonths(points, "2026-04", 12)).toHaveLength(4);
  });
});

describe("paddedChartDomain", () => {
  it("clamps the floor to zero when positive data includes zero", () => {
    expect(paddedChartDomain([0, 274_000])).toEqual([0, 306_880]);
  });

  it("keeps a padded positive floor when every value is above zero", () => {
    expect(paddedChartDomain([40_000, 48_000])).toEqual([39_040, 48_960]);
  });

  it("preserves negative space for genuinely negative data", () => {
    expect(paddedChartDomain([-100, -50])).toEqual([-106, -44]);
  });

  it("gives a flat series enough vertical space to render", () => {
    expect(paddedChartDomain([100, 100])).toEqual([98.5, 101.5]);
  });
});

describe("accountBreakdownForMonth", () => {
  it("sorts by balance, hides unchanged zeroes, and rolls up overflow", () => {
    const series = [
      {
        key: "a",
        name: "Checking",
        points: [
          { month: "2026-01", balance: 100 },
          { month: "2026-02", balance: 110 },
        ],
      },
      {
        key: "b",
        name: "Savings",
        points: [
          { month: "2026-01", balance: 200 },
          { month: "2026-02", balance: 190 },
        ],
      },
      {
        key: "c",
        name: "Cash",
        points: [
          { month: "2026-01", balance: 50 },
          { month: "2026-02", balance: 60 },
        ],
      },
      {
        key: "d",
        name: "Empty",
        points: [
          { month: "2026-01", balance: 0 },
          { month: "2026-02", balance: 0 },
        ],
      },
    ];

    expect(accountBreakdownForMonth(series, "2026-02", "2026-01", 2)).toEqual([
      { key: "b", name: "Savings", balance: 190, change: -10 },
      { key: "a", name: "Checking", balance: 110, change: 10 },
      {
        key: "other-accounts",
        name: "Other accounts (1)",
        balance: 60,
        change: 10,
      },
    ]);
  });
});

describe("account-group performance", () => {
  const groupedAccounts = [
    {
      id: "manual-1",
      name: "Everyday Checking",
      type: "cash",
      subtype: "checking",
      isLiability: false,
    },
    {
      id: "plaid-2",
      name: "Credit Card",
      type: "credit",
      subtype: "credit card",
      isLiability: true,
    },
    {
      id: "manual-3",
      name: "Retirement",
      type: "investment",
      subtype: "401k",
      isLiability: false,
    },
    {
      id: "manual-4",
      name: "Savings",
      type: "cash",
      subtype: "savings",
      isLiability: false,
    },
    {
      id: "manual-5",
      name: "Home",
      type: "other asset",
      subtype: "real estate",
      isLiability: false,
    },
    {
      id: "manual-6",
      name: "Brokerage",
      type: "other asset",
      subtype: "brokerage",
      isLiability: false,
    },
  ] as NormalizedAccount[];
  const groupedHistory = [
    manual(1, [["2026-01", 100]]),
    plaid(2, [["2026-01", 50]]),
    manual(3, [["2026-01", 500]]),
    manual(5, [["2026-01", 750]]),
    manual(6, [["2026-01", 250]]),
  ];

  it("selects each account group independently", () => {
    expect(
      historyForAccountGroup(groupedHistory, groupedAccounts, "cash")
    ).toEqual([groupedHistory[0]]);
    expect(
      historyForAccountGroup(groupedHistory, groupedAccounts, "investments")
    ).toEqual([groupedHistory[2], groupedHistory[4]]);
    expect(
      historyForAccountGroup(groupedHistory, groupedAccounts, "debt")
    ).toEqual([groupedHistory[1]]);
    expect(
      historyForAccountGroup(groupedHistory, groupedAccounts, "other")
    ).toEqual([groupedHistory[3]]);
  });

  it("selects checking, savings, and other cash independently", () => {
    const history = [
      ...groupedHistory,
      manual(4, [["2026-01", 200]]),
      manual(7, [["2026-01", 25]]),
    ];
    const accounts = [
      ...groupedAccounts,
      {
        id: "manual-7",
        type: "cash",
        subtype: null,
        isLiability: false,
      } as NormalizedAccount,
    ];
    expect(historyForAccountGroup(history, accounts, "checking")).toEqual([
      history[0],
    ]);
    expect(historyForAccountGroup(history, accounts, "savings")).toEqual([
      history[5],
    ]);
    expect(historyForAccountGroup(history, accounts, "other-cash")).toEqual([
      history[6],
    ]);
  });

  it("filters investment history using the account's subtype and Roth IRA name", () => {
    const accounts = groupedAccounts.map((account) =>
      account.id === "manual-6"
        ? { ...account, name: "Roth IRA", subtype: "ira" }
        : account
    );
    expect(
      historyForAccountGroup(
        groupedHistory,
        accounts,
        "tax-deferred-retirement"
      )
    ).toEqual([groupedHistory[2]]);
    expect(
      historyForAccountGroup(groupedHistory, accounts, "tax-free-retirement")
    ).toEqual([groupedHistory[4]]);
    expect(
      historyForAccountGroup(groupedHistory, accounts, "investments")
    ).toEqual([groupedHistory[2], groupedHistory[4]]);
  });

  it("builds one line per account and carries gaps within its history", () => {
    const history = [
      manual(1, [
        ["2026-01", 100],
        ["2026-03", 120],
      ]),
      manual(4, [
        ["2026-01", 200],
        ["2026-02", 210],
        ["2026-03", 220],
      ]),
    ];

    expect(
      computeAccountHistorySeries(history, groupedAccounts, "cash")
    ).toEqual([
      {
        key: "manual-1",
        name: "Everyday Checking",
        points: [
          { month: "2026-01", balance: 100 },
          { month: "2026-02", balance: 100 },
          { month: "2026-03", balance: 120 },
        ],
      },
      {
        key: "manual-4",
        name: "Savings",
        points: [
          { month: "2026-01", balance: 200 },
          { month: "2026-02", balance: 210 },
          { month: "2026-03", balance: 220 },
        ],
      },
    ]);
  });

  it("starts YTD at the prior December close and stops at the current month", () => {
    const history = [
      manual(1, [
        ["2025-11", 80],
        ["2025-12", 100],
        ["2026-01", 130],
        ["2026-02", 150],
      ]),
    ];
    const chart = computeNetWorthPerformance(
      history,
      groupedAccounts,
      "all",
      "ytd",
      new Date(2026, 0, 15)
    );
    expect(chart.points.map((point) => point.month)).toEqual([
      "2025-12",
      "2026-01",
    ]);
    expect(chart.points[1].change).toBe(30);
  });

  it("shows two snapshots for a one-month change and the entire history for All", () => {
    const history = [
      manual(1, [
        ["2025-12", 100],
        ["2026-01", 130],
        ["2026-02", 150],
      ]),
    ];
    const totals = (range: number | "all") =>
      computeNetWorthPerformance(
        history,
        groupedAccounts,
        "all",
        range
      ).points.map((point) => point.total);
    expect(totals(1)).toEqual([130, 150]);
    expect(totals("all")).toEqual([100, 130, 150]);
  });

  it("builds a combined chart with prior-month account changes", () => {
    const history = [
      manual(1, [
        ["2026-01", 100],
        ["2026-03", 120],
      ]),
      manual(4, [
        ["2026-01", 200],
        ["2026-02", 210],
        ["2026-03", 220],
      ]),
    ];

    const chart = computeNetWorthPerformance(
      history,
      groupedAccounts,
      "cash",
      2
    );

    expect(chart.domain).toEqual([304.9, 345.1]);
    expect(chart.points).toEqual([
      {
        month: "2026-02",
        total: 310,
        change: 10,
        changePercent: (10 / 300) * 100,
        previousMonth: "2026-01",
        breakdown: [
          { key: "manual-4", name: "Savings", balance: 210, change: 10 },
          {
            key: "manual-1",
            name: "Everyday Checking",
            balance: 100,
            change: 0,
          },
        ],
      },
      {
        month: "2026-03",
        total: 340,
        change: 30,
        changePercent: (30 / 310) * 100,
        previousMonth: "2026-02",
        breakdown: [
          { key: "manual-4", name: "Savings", balance: 220, change: 10 },
          {
            key: "manual-1",
            name: "Everyday Checking",
            balance: 120,
            change: 20,
          },
        ],
      },
    ]);
  });

  it("charts debt as a positive balance while preserving its decrease", () => {
    const chart = computeNetWorthPerformance(
      [
        plaid(2, [
          ["2026-01", 400],
          ["2026-02", 300],
        ]),
      ],
      groupedAccounts,
      "debt",
      0
    );

    expect(chart.points.map((p) => p.changePercent)).toEqual([null, -25]);
    expect(
      chart.points.map(({ total, change }) => ({ total, change }))
    ).toEqual([
      { total: 400, change: null },
      { total: 300, change: -100 },
    ]);
  });

  it("returns an empty, valid chart when a group has no history", () => {
    expect(computeNetWorthPerformance([], groupedAccounts, "cash", 12)).toEqual(
      { points: [], domain: [0, 1] }
    );
  });
});

describe("computePortfolioHistory", () => {
  const ira: NormalizedAccount = {
    id: "manual-1",
    rawId: 1,
    name: "IRA",
    type: "investment",
    subtype: "ira",
    source: "manual",
    status: "active",
    balanceValid: true,
    institution: null,
    balance: 90,
    toBase: 90,
    currency: "usd",
    creditLimit: null,
    lastUpdated: null,
    isLiability: false,
    allowTransactionModifications: true,
  };
  const missing: NormalizedAccount = {
    ...ira,
    id: "plaid-4",
    source: "plaid",
    status: "not found",
  };
  it("separates missing investments without adding closed or unrelated accounts", () => {
    expect(
      partitionInvestments([
        ira,
        missing,
        { ...ira, status: "closed" },
        { ...missing, type: "cash", subtype: "checking" },
      ])
    ).toEqual({ portfolio: [ira], missing: [missing] });
  });
  it("includes all accounts in each layer even beyond the tooltip limit", () => {
    const accounts = Array.from({ length: 10 }, (_, i) => ({
      ...ira,
      id: "manual-" + i,
    }));
    const history = accounts.map((_, i) => manual(i, [["2026-01", 10]]));
    expect(
      computePortfolioHistory(history, accounts, 0).points[0].balances
    ).toEqual({ "tax-deferred-retirement": 100 });
  });
  it("falls back to the total chart for negative layers", () => {
    const accounts = [ira, { ...ira, id: "manual-2", subtype: "hsa" }];
    expect(
      computePortfolioHistory(
        [manual(1, [["2026-01", 50]]), manual(2, [["2026-01", -2]])],
        accounts,
        0
      ).canStack
    ).toBe(false);
  });
  it("uses only selected, available accounts and retains the preceding month for changes", () => {
    const portfolio: NormalizedAccount[] = [
      ira,
      {
        ...ira,
        id: "plaid-1",
        source: "plaid",
        subtype: "brokerage",
        name: "Plan",
      },
      { ...ira, id: "manual-2", balanceValid: false },
      { ...ira, id: "manual-3", status: "closed" },
      missing,
    ];
    const history = [
      manual(1, [
        ["2026-01", 100],
        ["2026-02", 125],
        ["2026-03", 90],
      ]),
      plaid(1, [
        ["2026-01", 20],
        ["2026-02", 25],
        ["2026-03", 30],
      ]),
      manual(2, [["2026-02", 300]]),
      manual(3, [["2026-02", 400]]),
      plaid(4, [["2026-02", 500]]),
    ];
    const { points, canStack } = computePortfolioHistory(history, portfolio, 2);
    expect(canStack).toBe(true);
    expect(points[0].balances).toEqual({
      "tax-deferred-retirement": 125,
      "taxable-brokerage": 25,
    });
    expect(points).toMatchObject([
      { month: "2026-02", total: 150, change: 30 },
      {
        month: "2026-03",
        total: 120,
        change: -30,
        breakdown: [
          { name: "IRA", balance: 90 },
          { name: "Plan", balance: 30 },
        ],
      },
    ]);
    expect(
      computePortfolioHistory(history, [portfolio[1]], 0).points.map(
        (p) => p.total
      )
    ).toEqual([20, 25, 30]);
  });
});
