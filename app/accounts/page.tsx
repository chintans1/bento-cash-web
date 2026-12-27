"use client";

import { ChevronRight, TriangleAlert } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import type { NormalizedAccount } from "@/lib/accounts/normalize";
import { getAccountStatus } from "@/lib/accounts/status";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useInvestableMonths } from "@/hooks/use-investable-months";
import { useTransactionHistory } from "@/hooks/use-transaction-history";
import {
  computeInvestable,
  type InvestableState,
} from "@/lib/accounts/investable";
import { useViewParams } from "@/hooks/use-view-params";
import { groupAccounts } from "@/lib/accounts/groups";
import { InvestableCashCard } from "@/components/accounts/investable-cash-card";
import { AccountSection } from "@/components/accounts/account-section";
import { AccountRow } from "@/components/accounts/account-row";
import { AccountSummary } from "@/components/accounts/account-summary";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { Skeleton, SkeletonRows } from "@/components/ui/skeleton";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import {
  PageSidebar,
  PageSidebarHeading,
  PageSidebarLayout,
} from "@/components/ui/page-sidebar-layout";
import { EmptyState, ErrorState } from "@/components/ui/state-card";
import { useBalanceHistory } from "@/hooks/use-balance-history";
import { NetWorthPerformanceCard } from "@/components/accounts/net-worth-performance-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { AccountDetailSheet } from "@/components/accounts/account-detail-sheet";
import { PlaidRefreshButton } from "@/components/accounts/plaid-refresh-button";

const SPEND_LOOKBACK_MONTHS = 3;

function AccountDisclosure({
  label,
  count,
  ref,
  children,
}: {
  label: string;
  count: number;
  ref?: Ref<HTMLDetailsElement>;
  children: ReactNode;
}) {
  return (
    <details ref={ref} className="group/disclosure mt-2">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-4 group-open/disclosure:rotate-90"
        />
        {label}
        <span className="rounded-md bg-muted px-1.5 py-0.5 tabular-nums">
          {count}
        </span>
      </summary>
      <Card className="gap-0 py-0">{children}</Card>
    </details>
  );
}

export default function AccountsPage() {
  const { hasDataSource, dataScopeKey, activeConnection, isDemo } = useAuth();
  const { accounts, primaryCurrency, categoryMap, loading, error, retry } =
    useAppData();
  const { months: floorMonths } = useInvestableMonths();
  const history = useTransactionHistory(SPEND_LOOKBACK_MONTHS, dataScopeKey);
  const netWorthHistory = useBalanceHistory(dataScopeKey);
  const { params, replace } = useViewParams();
  const grouping =
    params.get("group") === "institution" ? "institution" : "type";
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsTrigger = useRef<HTMLButtonElement | null>(null);
  const attentionDisclosure = useRef<HTMLDetailsElement>(null);
  const selectedAccount = accounts.find((account) => account.id === selectedId);

  function selectAccount(
    account: NormalizedAccount,
    trigger: HTMLButtonElement
  ) {
    detailsTrigger.current = trigger;
    setSelectedId(account.id);
    setDetailsOpen(true);
  }
  const active = useMemo(
    () => accounts.filter((account) => account.status === "active"),
    [accounts]
  );
  const needsAttention = accounts.filter(
    (account) => getAccountStatus(account.status).tone === "attention"
  );
  const syncing = accounts.filter((account) => account.status === "syncing");
  const inactive = accounts.filter(
    (account) =>
      account.status !== "active" &&
      account.status !== "syncing" &&
      getAccountStatus(account.status).tone !== "attention"
  );
  const search = query.trim().toLowerCase();
  const matches = (account: (typeof accounts)[number]) =>
    [
      account.name,
      account.institution,
      account.type,
      account.subtype,
      account.status,
      getAccountStatus(account.status).label,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search);
  const visibleActive = active.filter(matches);
  const visibleInactive = inactive.filter(matches);
  const attentionRows = needsAttention
    .filter(matches)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const syncingRows = syncing
    .filter(matches)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const groups = groupAccounts(visibleActive, grouping);
  const inactiveGroups = groupAccounts(visibleInactive, grouping);
  const matchCount =
    visibleActive.length +
    attentionRows.length +
    syncingRows.length +
    visibleInactive.length;
  const showRefresh =
    !isDemo &&
    activeConnection &&
    accounts.some((account) => account.source === "plaid");

  function showAttention() {
    const details = attentionDisclosure.current;
    if (!details) return;
    setQuery("");
    details.open = true;
    const summary = details.querySelector("summary");
    summary?.scrollIntoView({ block: "nearest" });
    summary?.focus({ preventScroll: true });
  }

  const investable = useMemo<InvestableState>(() => {
    if (history.error) return { status: "error", message: history.error };
    if (!history.months) return { status: "loading" };
    return {
      status: "ready",
      ...computeInvestable(active, history.months, categoryMap, floorMonths),
    };
  }, [history, active, categoryMap, floorMonths]);

  if (!hasDataSource) return <ConnectionPrompt />;

  return (
    <div>
      <PageHeader title="Accounts" />
      {loading ? (
        <PageSidebarLayout>
          <div>
            <Skeleton className="mb-panel-row h-6 w-28 rounded" />
            <Card>
              <Skeleton className="mx-(--card-spacing) h-8 w-48 rounded-lg" />
              <SkeletonRows
                label="Loading accounts"
                count={6}
                rowClassName="h-14"
                className="px-(--card-spacing)"
              />
            </Card>
          </div>
          <div className="order-first @page-sidebar/main:order-none">
            <Skeleton className="mb-panel-row h-6 w-20 rounded" />
            <Skeleton className="h-52 rounded-2xl @page-sidebar/main:h-120" />
          </div>
        </PageSidebarLayout>
      ) : error ? (
        <ErrorState
          title="Couldn’t load your accounts"
          message={error}
          onRetry={retry}
        />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No accounts in this budget"
          description="Connect a bank or add an account manually in Lunch Money."
        />
      ) : (
        <PageSidebarLayout className="@max-page-sidebar/main:reading-flow-grid-rows">
          <section aria-label="Account list" className="min-w-0">
            <h2 className="mb-panel-row flex min-h-6 items-center text-sm font-semibold">
              All accounts{" "}
              <span className="ml-2 text-muted-foreground">
                {accounts.length}
              </span>
            </h2>
            <Card className="gap-0 py-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-(--card-spacing) py-panel-row">
                <SegmentedControl
                  label="Group accounts by"
                  options={[
                    { value: "type", label: "By type" },
                    { value: "institution", label: "By institution" },
                  ]}
                  value={grouping}
                  onChange={(value) =>
                    replace({ group: value === "institution" ? value : null })
                  }
                />
                <SearchField
                  label="Search accounts"
                  value={query}
                  onChange={setQuery}
                  className="min-w-36 flex-1 sm:max-w-52"
                />
              </div>
              {(needsAttention.length > 0 || showRefresh) && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border px-(--card-spacing) py-panel-row">
                  {needsAttention.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="bg-warning/10 text-xs text-warning-foreground hover:bg-warning/20 hover:text-warning-foreground dark:hover:bg-warning/20"
                      onClick={showAttention}
                    >
                      <TriangleAlert aria-hidden="true" className="size-3.5" />
                      {needsAttention.length}{" "}
                      {needsAttention.length === 1
                        ? "account requires"
                        : "accounts require"}{" "}
                      attention
                    </Button>
                  )}
                  {showRefresh && (
                    <PlaidRefreshButton
                      key={activeConnection.id}
                      connectionId={activeConnection.id}
                      budgetId={activeConnection.externalAccountId}
                    />
                  )}
                </div>
              )}
              {groups.map((group) => (
                <AccountSection
                  key={group.id}
                  groupId={group.id}
                  title={group.label}
                  accounts={group.accounts}
                  total={group.total}
                  primaryCurrency={primaryCurrency}
                  isLiability={group.isLiability}
                  byInstitution={grouping === "institution"}
                  onSelect={selectAccount}
                />
              ))}
              {syncingRows.length > 0 && (
                <AccountSection
                  groupId="syncing"
                  title="Syncing"
                  accounts={syncingRows}
                  primaryCurrency={primaryCurrency}
                  onSelect={selectAccount}
                />
              )}
              {groups.length === 0 && syncingRows.length === 0 && (
                <div role="status" className="px-5 py-12 text-center">
                  <p className="text-sm font-medium">
                    {search && matchCount === 0
                      ? "No matching accounts"
                      : "No active accounts to show"}
                  </p>
                  {search && !matchCount && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Try another account name, institution, type, or status.
                    </p>
                  )}
                </div>
              )}
              <div className="border-t border-border px-(--card-spacing) py-panel-row text-xs text-muted-foreground">
                {search
                  ? `${matchCount} of ${accounts.length} accounts`
                  : "Balances in " + primaryCurrency.toUpperCase()}
                {grouping === "institution" &&
                  ". Institution totals are net of liabilities."}
              </div>
            </Card>
            {needsAttention.length > 0 && (
              <AccountDisclosure
                label="Needs attention"
                count={attentionRows.length}
                ref={attentionDisclosure}
              >
                {attentionRows.length > 0 ? (
                  <ul aria-label="Accounts that need attention">
                    {attentionRows.map((account) => (
                      <AccountRow
                        key={account.id}
                        account={account}
                        primaryCurrency={primaryCurrency}
                        onSelect={selectAccount}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="px-5 py-8 text-center text-sm text-muted-foreground">
                    No matching accounts that need attention.
                  </p>
                )}
              </AccountDisclosure>
            )}
            {inactive.length > 0 && (
              <AccountDisclosure
                label="Inactive accounts"
                count={visibleInactive.length}
              >
                {inactiveGroups.map((group) => (
                  <AccountSection
                    key={group.id}
                    groupId={group.id}
                    title={group.label}
                    accounts={group.accounts}
                    total={group.total}
                    primaryCurrency={primaryCurrency}
                    isLiability={group.isLiability}
                    byInstitution={grouping === "institution"}
                    onSelect={selectAccount}
                  />
                ))}
                {inactiveGroups.length === 0 && (
                  <p className="px-5 py-8 text-center text-sm text-muted-foreground">
                    No matching inactive accounts.
                  </p>
                )}
              </AccountDisclosure>
            )}
          </section>
          <PageSidebar
            aria-label="Account summary"
            className="@max-page-sidebar/main:contents"
          >
            <div className="@max-page-sidebar/main:order-first">
              <PageSidebarHeading>Summary</PageSidebarHeading>
              <AccountSummary
                accounts={accounts}
                primaryCurrency={primaryCurrency}
              />
            </div>
            <div className="space-y-page-gap @page-sidebar/main:mt-page-gap">
              <NetWorthPerformanceCard
                compact
                history={netWorthHistory.history}
                error={netWorthHistory.error}
                accounts={accounts}
                primaryCurrency={primaryCurrency}
              />
              <InvestableCashCard
                compact
                state={investable}
                primaryCurrency={primaryCurrency}
              />
            </div>
          </PageSidebar>
        </PageSidebarLayout>
      )}
      {selectedAccount && (
        <AccountDetailSheet
          key={selectedAccount.id}
          account={selectedAccount}
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          finalFocus={() => detailsTrigger.current}
          history={netWorthHistory.history}
          historyError={netWorthHistory.error}
          primaryCurrency={primaryCurrency}
        />
      )}
    </div>
  );
}
