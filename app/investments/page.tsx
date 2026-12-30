"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useViewParams } from "@/hooks/use-view-params";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useBalanceHistory } from "@/hooks/use-balance-history";
import { ChevronRight } from "lucide-react";
import { AccountRow } from "@/components/accounts/account-row";
import type { NormalizedAccount } from "@/lib/accounts/normalize";
import { computePortfolioHistory } from "@/lib/lunchmoney/net-worth-history";
import { PortfolioChanges } from "@/components/investments/portfolio-changes";
import { partitionInvestments } from "@/lib/accounts/investments";
import { groupAccounts } from "@/lib/accounts/groups";
import { AccountDetailSheet } from "@/components/accounts/account-detail-sheet";
import { AccountSection } from "@/components/accounts/account-section";
import { useHistoryRange } from "@/components/accounts/net-worth-performance-card";
import { PortfolioHistory } from "@/components/investments/portfolio-history";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { PageHeader } from "@/components/ui/page-header";
import {
  PageSidebarLayout,
  PageSidebar,
} from "@/components/ui/page-sidebar-layout";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state-card";
import { Card } from "@/components/ui/card";

export default function InvestmentsPage() {
  const { hasDataSource, dataScopeKey } = useAuth();
  const { accounts, primaryCurrency, loading, error, retry } = useAppData();
  const { portfolio, missing } = useMemo(
    () => partitionInvestments(accounts),
    [accounts]
  );
  const { range, setRange } = useHistoryRange();
  const [open, setOpen] = useState(false);
  const { history, error: historyError } = useBalanceHistory(
    portfolio.length || open ? dataScopeKey : null
  );
  const byType = useMemo(() => groupAccounts(portfolio, "type"), [portfolio]);
  const { params, replace } = useViewParams();
  const selection = params.get("balance") ?? "stacked";
  const selectedType = byType.find((g) => g.id === selection);
  const visible = selectedType?.accounts ?? portfolio;
  const byInstitution = useMemo(
    () => groupAccounts(visible, "institution"),
    [visible]
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const chart = useMemo(
    () => (history ? computePortfolioHistory(history, portfolio, range) : null),
    [history, portfolio, range]
  );
  const trigger = useRef<HTMLButtonElement | null>(null);
  const selected = accounts.find((a) => a.id === selectedId);

  function selectAccount(
    account: NormalizedAccount,
    button: HTMLButtonElement
  ) {
    trigger.current = button;
    setSelectedId(account.id);
    setOpen(true);
  }
  const missingAccounts = missing.length > 0 && (
    <details className="group/missing mt-2">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="size-4 group-open/missing:rotate-90"
        />
        Missing from institution{" "}
        <span className="rounded-md bg-muted px-1.5 py-0.5 tabular-nums">
          {missing.length}
        </span>
      </summary>
      <Card className="gap-0 py-0">
        <p className="px-(--card-spacing) py-panel-row text-xs text-muted-foreground">
          Plaid can’t find these accounts. Their balances are excluded from the
          portfolio. Check the connection in Lunch Money.
        </p>
        <ul>
          {missing.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              primaryCurrency={primaryCurrency}
              onSelect={selectAccount}
            />
          ))}
        </ul>
      </Card>
    </details>
  );
  if (!hasDataSource) return <ConnectionPrompt />;
  return (
    <div>
      <PageHeader title="Investments" />
      {loading ? (
        <PageSidebarLayout role="status" aria-label="Loading investments">
          <Skeleton className="h-96 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </PageSidebarLayout>
      ) : error ? (
        <ErrorState
          title="Couldn’t load investments"
          message={error}
          onRetry={retry}
        />
      ) : !portfolio.length ? (
        <>
          <EmptyState
            title={
              missing.length
                ? "Investment accounts unavailable"
                : "No investment accounts"
            }
            description={
              missing.length ? (
                "Check the missing accounts below and review their connections in Lunch Money."
              ) : (
                <>
                  Connect an investment account in Lunch Money or edit a manual
                  account in{" "}
                  <Link className="underline" href="/accounts">
                    Accounts
                  </Link>
                  .
                </>
              )
            }
          />
          {missingAccounts}
        </>
      ) : (
        <PageSidebarLayout className="@page-sidebar/main:has-[aside:empty]:grid-cols-1">
          <div className="min-w-0">
            <PortfolioHistory
              selection={selection}
              selected={selectedType}
              onSelect={(id) =>
                replace({ balance: id === "stacked" ? null : id })
              }
              groups={byType}
              chart={chart}
              range={range}
              onRangeChange={setRange}
              accounts={visible}
              primaryCurrency={primaryCurrency}
              history={history}
              error={historyError}
            />
          </div>
          <PageSidebar className="empty:hidden @page-sidebar/main:row-span-2">
            {chart && (
              <PortfolioChanges
                chart={chart}
                primaryCurrency={primaryCurrency}
              />
            )}
          </PageSidebar>
          <section
            className="min-w-0 @page-sidebar/main:col-start-1"
            aria-label="Investment accounts"
          >
            <div className="mb-panel-row flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {selectedType?.label ?? "Accounts"}{" "}
                <span className="ml-1 text-muted-foreground">
                  {visible.length}
                </span>
              </h2>
              {selectedType && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => replace({ balance: null })}
                >
                  Show all investments
                </Button>
              )}
            </div>
            <Card className="gap-0 py-0">
              {byInstitution.map((group) => (
                <AccountSection
                  key={group.id}
                  title={group.label}
                  groupId={group.id}
                  accounts={group.accounts}
                  total={group.accounts.length > 1 ? group.total : undefined}
                  byInstitution
                  primaryCurrency={primaryCurrency}
                  onSelect={selectAccount}
                />
              ))}
            </Card>
            {missingAccounts}
          </section>
        </PageSidebarLayout>
      )}
      {selected && (
        <AccountDetailSheet
          key={selected.id}
          account={selected}
          open={open}
          onOpenChange={setOpen}
          finalFocus={() => trigger.current}
          history={history}
          historyError={historyError}
          primaryCurrency={primaryCurrency}
        />
      )}
    </div>
  );
}
