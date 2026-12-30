"use client";

import {
  Building2,
  CreditCard,
  Landmark,
  Wallet,
  ChartNoAxesCombined,
  House,
  HandCoins,
  PiggyBank,
  RefreshCw,
  TriangleAlert,
  Archive,
} from "lucide-react";
import type { NormalizedAccount } from "@/lib/accounts/normalize";
import { formatCurrency } from "@/lib/format";
import { AccountRow } from "./account-row";

const GROUP_ICONS = {
  checking: Wallet,
  savings: PiggyBank,
  "other-cash": Wallet,
  "other-assets": House,
  credit: CreditCard,
  loans: Landmark,
  "other-liabilities": HandCoins,
  syncing: RefreshCw,
  attention: TriangleAlert,
  inactive: Archive,
};

export function AccountSection({
  title,
  groupId,
  accounts,
  total,
  primaryCurrency,
  isLiability = false,
  byInstitution = false,
  onSelect,
}: {
  title: string;
  groupId: string;
  accounts: NormalizedAccount[];
  total?: number;
  primaryCurrency: string;
  isLiability?: boolean;
  byInstitution?: boolean;
  onSelect: (account: NormalizedAccount, trigger: HTMLButtonElement) => void;
}) {
  const groupIcon = GROUP_ICONS[groupId as keyof typeof GROUP_ICONS];
  const Icon = byInstitution ? Building2 : (groupIcon ?? ChartNoAxesCombined);

  return (
    <section
      aria-label={title}
      className="border-b border-border last:border-0"
    >
      <div className="flex items-center gap-3 bg-muted/50 px-(--card-spacing) py-panel-row">
        <Icon
          className="size-4 shrink-0 text-muted-foreground"
          strokeWidth={1.7}
          aria-hidden="true"
        />
        <h2 className="min-w-0 flex-1 text-sm font-semibold">
          {title}{" "}
          <span className="ml-1 text-xs font-normal text-muted-foreground">
            {accounts.length}
          </span>
        </h2>
        {total !== undefined && accounts.some((a) => a.balanceValid) && (
          <p className="max-w-1/2 pr-8 text-right text-sm font-medium wrap-anywhere tabular-nums">
            {formatCurrency(
              isLiability ? Math.abs(total) : total,
              primaryCurrency,
              true
            )}
            {isLiability && (
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                {total < 0 ? "credit" : "owed"}
              </span>
            )}
          </p>
        )}
      </div>
      <ul>
        {accounts.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            primaryCurrency={primaryCurrency}
            byInstitution={byInstitution}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </section>
  );
}
