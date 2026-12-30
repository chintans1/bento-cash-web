"use client";

import { ChevronRight } from "lucide-react";
import {
  type NormalizedAccount,
  creditUsage,
  formatSubtype,
  formatUpdated,
} from "@/lib/accounts/normalize";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getAccountStatus } from "@/lib/accounts/status";
import { AccountStatusBadge } from "./account-status-badge";

export function AccountRow({
  account,
  primaryCurrency,
  byInstitution = false,
  onSelect,
}: {
  account: NormalizedAccount;
  primaryCurrency: string;
  byInstitution?: boolean;
  onSelect: (account: NormalizedAccount, trigger: HTMLButtonElement) => void;
}) {
  const showNative =
    account.currency.toLowerCase() !== primaryCurrency.toLowerCase();
  const isInactive = account.status !== "active";
  const status = getAccountStatus(account.status);
  const usage = isInactive ? null : creditUsage(account);
  const updated = account.lastUpdated
    ? `Updated ${formatUpdated(account.lastUpdated)}`
    : "Update unavailable";
  const detail = [
    !byInstitution && (account.institution || "Other"),
    account.subtype
      ? formatSubtype(account.subtype)
      : formatSubtype(account.type),
    account.source === "manual" && "Manual",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <li className="group/account card-list-row cursor-pointer">
      <div className="flex items-center gap-2 @xl/main:gap-4">
        <div className="min-w-0 flex-1 space-y-0.5">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={(event) => onSelect(account, event.currentTarget)}
            className={cn(
              "block max-w-full text-left text-sm leading-5 font-medium outline-none after:absolute after:inset-0 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset",
              isInactive && !status.tone && "text-muted-foreground"
            )}
          >
            <span className="block wrap-anywhere">{account.name}</span>
          </button>
          <div className="flex min-h-5 flex-wrap items-center gap-1.5">
            {isInactive && (
              <AccountStatusBadge
                status={account.status}
                className="max-w-full shrink-0 whitespace-nowrap"
              />
            )}
            <p className="text-xs wrap-anywhere text-muted-foreground">
              {detail}
            </p>
          </div>
        </div>
        <div className="max-w-1/2 min-w-0 space-y-0.5 text-right">
          {account.balanceValid ? (
            <div className="flex flex-wrap items-baseline justify-end gap-x-2">
              <span className="text-sm leading-5 font-medium wrap-anywhere tabular-nums">
                {formatCurrency(account.toBase, primaryCurrency, true)}
                {byInstitution && account.isLiability && account.toBase > 0 && (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    owed
                  </span>
                )}
              </span>
              {showNative && (
                <span className="text-xs wrap-anywhere text-muted-foreground tabular-nums">
                  {formatCurrency(account.balance, account.currency, true)}{" "}
                  {account.currency.toUpperCase()}
                </span>
              )}
            </div>
          ) : (
            <p className="text-sm leading-5 wrap-anywhere text-muted-foreground">
              Balance unavailable
            </p>
          )}
          <p className="text-xs leading-5 wrap-anywhere text-muted-foreground tabular-nums">
            {account.type === "credit" &&
              usage &&
              `${Math.round(usage.percentUsed)}% used, `}
            {updated}
          </p>
        </div>
        <ChevronRight
          aria-hidden="true"
          className="pointer-events-none size-4 shrink-0 text-muted-foreground group-hover/account:text-foreground"
        />
      </div>
    </li>
  );
}
