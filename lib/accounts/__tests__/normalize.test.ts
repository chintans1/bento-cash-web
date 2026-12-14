import { describe, expect, it } from "vitest";
import {
  computeNetWorth,
  creditUsage,
  formatSubtype,
  formatUpdated,
  type NormalizedAccount,
} from "../normalize";

function makeAccount(
  overrides: Partial<NormalizedAccount> = {}
): NormalizedAccount {
  return {
    id: "plaid-1",
    rawId: 1,
    name: "Checking",
    institution: "Chase",
    type: "cash",
    subtype: "checking",
    balance: 1000,
    creditLimit: null,
    currency: "usd",
    toBase: 1000,
    balanceValid: true,
    isLiability: false,
    lastUpdated: null,
    source: "plaid",
    status: "active",
    allowTransactionModifications: true,
    ...overrides,
  };
}

describe("formatUpdated", () => {
  const now = new Date("2026-06-15T15:00:00Z");

  it("returns em dash for null or invalid dates", () => {
    expect(formatUpdated(null, now)).toBe("—");
    expect(formatUpdated("not-a-date", now)).toBe("—");
  });

  it("formats recent timestamps relatively", () => {
    expect(formatUpdated("2026-06-15T10:00:00Z", now)).toBe("today");
    expect(formatUpdated("2026-06-14T10:00:00Z", now)).toBe("yesterday");
    expect(formatUpdated("2026-06-12T10:00:00Z", now)).toBe("3d ago");
  });

  it("omits year for older dates in the current year", () => {
    expect(formatUpdated("2026-01-20T12:00:00Z", now)).toBe("Jan 20");
  });

  it("includes year for dates from a previous year", () => {
    expect(formatUpdated("2025-11-14T12:00:00Z", now)).toBe("Nov 14, 2025");
  });
});

describe("formatSubtype", () => {
  it("uppercases known acronyms and capitalizes standard labels", () => {
    expect(formatSubtype("401k")).toBe("401K");
    expect(formatSubtype("hsa")).toBe("HSA");
    expect(formatSubtype("investment")).toBe("Investment");
    expect(formatSubtype("roth ira")).toBe("Roth IRA");
    expect(formatSubtype("sep ira")).toBe("SEP IRA");
    expect(formatSubtype("checking")).toBe("Checking");
  });
});

describe("creditUsage", () => {
  it("computes utilization and clamps negative credit balances to zero used", () => {
    const card = makeAccount({
      type: "credit",
      isLiability: true,
      balance: 2500,
      creditLimit: 10_000,
    });
    expect(creditUsage(card)).toEqual({
      used: 2500,
      available: 7500,
      percentUsed: 25,
    });

    const negative = makeAccount({
      type: "credit",
      isLiability: true,
      balance: -150,
      creditLimit: 5_000,
    });
    expect(creditUsage(negative)).toEqual({
      used: 0,
      available: 5000,
      percentUsed: 0,
    });
  });

  it("returns null when limit is missing or balance is invalid", () => {
    expect(creditUsage(makeAccount())).toBeNull();
    expect(
      creditUsage(makeAccount({ creditLimit: 5000, balanceValid: false }))
    ).toBeNull();
  });
});

describe("computeNetWorth", () => {
  it("excludes closed and invalid-balance accounts", () => {
    const accounts = [
      makeAccount({ toBase: 10_000 }),
      makeAccount({ id: "plaid-2", isLiability: true, toBase: 2_500 }),
      makeAccount({ id: "plaid-3", status: "closed", toBase: 50_000 }),
      makeAccount({ id: "plaid-4", balanceValid: false, toBase: 99_000 }),
    ];

    expect(computeNetWorth(accounts)).toEqual({
      totalAssets: 10_000,
      totalLiabilities: 2_500,
      netWorth: 7_500,
    });
  });
});
