"use client";

import { CompositionBreakdown } from "@/components/ui/composition-breakdown";
import {
  SummaryAmount,
  SummaryCard,
  SummaryDetails,
  SummaryTotals,
} from "@/components/ui/summary-card";
import {
  type NormalizedAccount,
  computeNetWorth,
} from "@/lib/accounts/normalize";
import { assetComposition, liabilityComposition } from "@/lib/accounts/groups";

export function AccountSummary({
  accounts,
  primaryCurrency,
}: {
  accounts: NormalizedAccount[];
  primaryCurrency: string;
}) {
  const { netWorth, totalAssets, totalLiabilities } = computeNetWorth(accounts);
  let included = 0;
  let unavailable = 0;
  for (const account of accounts) {
    if (account.status === "closed") continue;
    if (account.balanceValid) included++;
    else unavailable++;
  }
  if (!included)
    return (
      <SummaryCard>
        <p className="text-sm font-medium">Net worth unavailable</p>
        <p className="mt-1 text-xs text-muted-foreground">
          No balances available.
        </p>
      </SummaryCard>
    );
  return (
    <SummaryCard>
      <SummaryAmount
        label="Net worth"
        amount={netWorth}
        primaryCurrency={primaryCurrency}
      />
      <p className="mt-1 text-xs text-muted-foreground">
        {primaryCurrency.toUpperCase()} · {included}{" "}
        {included === 1 ? "account" : "accounts"}
      </p>
      <SummaryTotals
        first={{ label: "Assets", amount: totalAssets }}
        second={{ label: "Liabilities", amount: totalLiabilities }}
        primaryCurrency={primaryCurrency}
      />
      <SummaryDetails label="Asset and liability breakdown">
        <AccountComposition
          composition={assetComposition(accounts)}
          total={totalAssets}
          primaryCurrency={primaryCurrency}
        />
        <AccountComposition
          composition={liabilityComposition(accounts)}
          total={totalLiabilities}
          primaryCurrency={primaryCurrency}
          isLiability
        />
        {unavailable > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            {unavailable} {unavailable === 1 ? "balance" : "balances"}{" "}
            unavailable
          </p>
        )}
      </SummaryDetails>
    </SummaryCard>
  );
}

function AccountComposition({
  composition,
  total,
  primaryCurrency,
  isLiability = false,
}: {
  composition: ReturnType<typeof assetComposition>;
  total: number;
  primaryCurrency: string;
  isLiability?: boolean;
}) {
  const compositionTotal = composition.reduce(
    (sum, row) => sum + row.amount,
    0
  );

  return (
    <CompositionBreakdown
      title={isLiability ? "Liability composition" : "Asset composition"}
      entries={composition}
      primaryCurrency={primaryCurrency}
      separated={isLiability}
      emptyMessage={
        isLiability
          ? "No outstanding liabilities."
          : "No positive asset balances to show."
      }
      footer={
        composition.length > 0 &&
        Math.abs(compositionTotal - total) > 0.01 && (
          <p className="mt-4 text-xs text-muted-foreground">
            {isLiability
              ? "Shares use positive liability groups. Credit balances are included in net worth."
              : "Shares use positive asset groups. Negative balances are included in net worth."}
          </p>
        )
      }
    />
  );
}
