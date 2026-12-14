"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useBalanceHistory } from "@/hooks/use-balance-history";
import { isInvestment } from "@/lib/accounts/investments";
import { groupAccounts } from "@/lib/accounts/groups";
import { AccountDetailSheet } from "@/components/accounts/account-detail-sheet";
import { AccountSection } from "@/components/accounts/account-section";
import { AllocationBreakdown } from "@/components/investments/allocation-breakdown";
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
  const portfolio = useMemo(
    () => accounts.filter((a) => a.status !== "closed" && isInvestment(a)),
    [accounts]
  );
  const { history, error: historyError } = useBalanceHistory(
    portfolio.length ? dataScopeKey : null
  );
  const byType = useMemo(() => groupAccounts(portfolio, "type"), [portfolio]);
  const byInstitution = useMemo(
    () => groupAccounts(portfolio, "institution"),
    [portfolio]
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const selected = accounts.find((a) => a.id === selectedId);

  if (!hasDataSource) return <ConnectionPrompt />;
  return (
    <div>
      <PageHeader title="Investments" />
      {loading ? (
        <PageSidebarLayout role="status" aria-label="Loading investments">
          <Skeleton className="h-96 rounded-4xl" />
          <Skeleton className="h-64 rounded-4xl" />
        </PageSidebarLayout>
      ) : error ? (
        <ErrorState
          title="Couldn’t load investments"
          message={error}
          onRetry={retry}
        />
      ) : !portfolio.length ? (
        <EmptyState
          title="No investment accounts"
          description={
            <>
              Connect an investment account in Lunch Money or edit a manual
              account in{" "}
              <Link className="underline" href="/accounts">
                Accounts
              </Link>
              .
            </>
          }
        />
      ) : (
        <PageSidebarLayout>
          <div className="min-w-0">
            <PortfolioHistory
              groups={byType}
              accounts={portfolio}
              primaryCurrency={primaryCurrency}
              history={history}
              error={historyError}
            />
          </div>
          <PageSidebar>
            <AllocationBreakdown
              byType={byType}
              byInstitution={byInstitution}
              primaryCurrency={primaryCurrency}
            />
          </PageSidebar>
          <section
            className="min-w-0 @page-sidebar/main:col-start-1"
            aria-label="Investment accounts"
          >
            <h2 className="mb-panel-row text-sm font-semibold">
              Accounts{" "}
              <span className="ml-1 text-muted-foreground">
                {portfolio.length}
              </span>
            </h2>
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
                  onSelect={(account, button) => {
                    trigger.current = button;
                    setSelectedId(account.id);
                    setOpen(true);
                  }}
                />
              ))}
            </Card>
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
