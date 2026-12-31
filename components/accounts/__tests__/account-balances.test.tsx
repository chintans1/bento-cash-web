import { describe, expect, it } from "vitest";
import type { NormalizedAccount } from "@/lib/accounts/normalize";
import { renderToStaticMarkup } from "react-dom/server";
import { AccountSummary } from "../account-summary";
import { AccountSection } from "../account-section";

function account(
  overrides: Partial<NormalizedAccount> = {}
): NormalizedAccount {
  return {
    id: "manual-1",
    rawId: 1,
    name: "Checking",
    institution: "Bank",
    type: "cash",
    subtype: "checking",
    balance: 100,
    creditLimit: null,
    currency: "usd",
    toBase: 100,
    balanceValid: true,
    isLiability: false,
    lastUpdated: null,
    source: "manual",
    status: "active",
    allowTransactionModifications: true,
    ...overrides,
  };
}

describe("Account balance labels", () => {
  it("distinguishes an unavailable balance from a real zero", () => {
    const summary = (accounts: NormalizedAccount[]) =>
      renderToStaticMarkup(
        <AccountSummary accounts={accounts} primaryCurrency="usd" />
      );
    expect(
      summary([account({ balanceValid: false }), account({ status: "closed" })])
    ).toContain("Net worth unavailable");
    expect(summary([account({ balance: 0, toBase: 0 })])).toContain("$0.00");
  });
  it("counts only included accounts and calls out missing balances separately", () => {
    const html = renderToStaticMarkup(
      <AccountSummary
        accounts={[
          account(),
          account({ status: "closed" }),
          account({ balanceValid: false }),
        ]}
        primaryCurrency="usd"
      />
    );
    expect(html).toContain("1 account (USD)<");
    expect(html).toContain("1 balance unavailable");
    expect(html).not.toContain("Closed accounts");
  });
  it("shows the converted balance first and labels a credit on a debt account", () => {
    const html = renderToStaticMarkup(
      <AccountSection
        title="Credit cards"
        groupId="credit"
        accounts={[
          account({
            currency: "eur",
            balance: -10,
            toBase: -12,
            isLiability: true,
            type: "credit",
            subtype: null,
          }),
        ]}
        total={-12}
        isLiability
        primaryCurrency="usd"
        onSelect={() => {}}
      />
    );
    expect(html).toContain("$12.00");
    expect(html).toContain(">credit<");
    expect(html).toContain("€10.00 EUR");
    expect(html.indexOf("-$12.00")).toBeGreaterThan(0);
    expect(html.indexOf("-$12.00")).toBeLessThan(html.indexOf("€10.00 EUR"));
  });
});
