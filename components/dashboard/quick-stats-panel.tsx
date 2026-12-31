"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { Collapsible } from "@/components/collapsible";
import { cn } from "@/lib/utils";
import { formatCurrency, formatShortDate } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/date-utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Transaction } from "@/lib/lunchmoney/client";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import type { QuickStats } from "@/lib/lunchmoney/analytics";

const PAGE_SIZE = 8;
type StatPanel = "income" | "spend" | "peak";

/**
 * One stat tile. Clickable tiles open the drill-down panel below the grid;
 * Avg/day has nothing to drill into, so it renders without a click handler.
 */
function StatTile({
  label,
  value,
  hint,
  open,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  open?: boolean;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <Card
      size="sm"
      className={cn(
        "relative gap-2 rounded-none ring-0 first:rounded-tl-2xl last:rounded-br-2xl @max-2xl/main:nth-2:rounded-tr-2xl @max-2xl/main:nth-3:rounded-bl-2xl @2xl/main:first:rounded-bl-2xl @2xl/main:last:rounded-tr-2xl",
        onClick && "cursor-pointer transition-colors hover:bg-muted",
        open && "bg-accent inset-ring-2 inset-ring-primary"
      )}
    >
      {onClick && (
        <button
          onClick={onClick}
          aria-label={`${label}: ${value}. View transactions`}
          aria-expanded={open}
          aria-controls="quick-stats-details"
          className="absolute inset-0 z-10 rounded-inherit focus-visible:inset-ring-2 focus-visible:inset-ring-ring"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "absolute top-4 right-3 size-3.5 text-muted-foreground",
              open && "rotate-180"
            )}
          />
        </button>
      )}
      <CardContent>
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-1.5 font-heading text-2xl font-semibold tabular-nums @2xl/main:text-3xl">
          {value}
        </p>
        <p className="mt-0.5 text-(length:--text-caption) text-pretty text-muted-foreground">
          {hint}
        </p>
      </CardContent>
    </Card>
  );
}

export function QuickStatsPanel({
  quickStats,
  primaryCurrency,
  incomePanelTxs,
  sortedSpendTxs,
  peakDayPanelTxs,
  categoryMap,
  selectedMonth,
  transactionsHref,
  loading,
}: {
  quickStats: QuickStats | null;
  primaryCurrency: string;
  incomePanelTxs: Transaction[];
  sortedSpendTxs: Transaction[];
  peakDayPanelTxs: Transaction[];
  categoryMap: Map<number, CategoryInfo>;
  selectedMonth: number;
  transactionsHref: string;
  loading: boolean;
}) {
  const [openPanel, setOpenPanel] = useState<StatPanel | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [page, setPage] = useState(0);
  function toggle(
    panel: StatPanel,
    event: React.MouseEvent<HTMLButtonElement>
  ) {
    trigger.current = event.currentTarget;
    setPage(0);
    setOpenPanel((open) => (open === panel ? null : panel));
  }
  function close() {
    setOpenPanel(null);
    trigger.current?.focus();
  }

  const panelTxs: Record<StatPanel, Transaction[]> = {
    income: incomePanelTxs,
    spend: sortedSpendTxs,
    peak: peakDayPanelTxs,
  };

  const rows = openPanel ? panelTxs[openPanel] : [];
  const last = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1);
  const start = Math.min(page, last) * PAGE_SIZE;
  return (
    <>
      <div className="mb-page-gap grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-border ring-1 ring-border @2xl/main:grid-cols-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-none" />
          ))
        ) : quickStats ? (
          <>
            <StatTile
              label="Income"
              value={formatCurrency(quickStats.totalIncome, primaryCurrency)}
              hint={`${incomePanelTxs.length} deposit${incomePanelTxs.length === 1 ? "" : "s"}`}
              open={openPanel === "income"}
              onClick={
                incomePanelTxs.length
                  ? (event) => toggle("income", event)
                  : undefined
              }
            />
            <StatTile
              label="Spending"
              value={formatCurrency(quickStats.totalSpend, primaryCurrency)}
              hint={`${sortedSpendTxs.length} transaction${sortedSpendTxs.length === 1 ? "" : "s"}`}
              open={openPanel === "spend"}
              onClick={
                sortedSpendTxs.length
                  ? (event) => toggle("spend", event)
                  : undefined
              }
            />
            <StatTile
              label="Daily average"
              value={formatCurrency(quickStats.avgSpendPerDay, primaryCurrency)}
              hint={`${MONTH_NAMES[selectedMonth - 1]}`}
            />
            <StatTile
              label="Peak day"
              value={formatCurrency(quickStats.peakAmount, primaryCurrency)}
              hint={
                quickStats.peakDay ? formatShortDate(quickStats.peakDay) : "—"
              }
              open={openPanel === "peak"}
              onClick={
                peakDayPanelTxs.length
                  ? (event) => toggle("peak", event)
                  : undefined
              }
            />
          </>
        ) : null}
      </div>

      {/* Drill-down panel */}
      <Collapsible
        open={!loading && !!openPanel && !!quickStats}
        className="mb-page-gap"
      >
        {openPanel && quickStats && (
          <Card
            id="quick-stats-details"
            onKeyDown={(event) => {
              if (event.key === "Escape") close();
            }}
            className="gap-0 py-0"
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <span className="text-sm font-semibold">
                {openPanel === "income" && "Income"}
                {openPanel === "spend" && "Spending"}
                {openPanel === "peak" &&
                  `${formatShortDate(quickStats.peakDay)} (excluding recurring bills)`}
              </span>
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label="Close transaction details"
                onClick={close}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </Button>
            </div>
            <ul className="divide-y">
              {rows.slice(start, start + PAGE_SIZE).map((tx) => (
                <li key={tx.id}>
                  <Link
                    prefetch={false}
                    href={`${transactionsHref}&transaction=${tx.id}`}
                    className="interactive-row flex items-center gap-3 px-4 py-2 text-sm focus-visible:inset-ring-2 focus-visible:inset-ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {tx.payee || "Unknown payee"}
                      </span>
                      <span className="flex gap-2 text-xs text-muted-foreground">
                        <span className="shrink-0">
                          {formatShortDate(tx.date)}
                        </span>
                        <span className="truncate">
                          {(tx.category_id != null &&
                            categoryMap.get(tx.category_id)?.name) ||
                            "Uncategorized"}
                        </span>
                      </span>
                    </span>
                    <span
                      className={cn(
                        "font-medium tabular-nums",
                        tx.to_base < 0 && "text-positive"
                      )}
                    >
                      {tx.to_base < 0 ? "+" : ""}
                      {formatCurrency(
                        Math.abs(tx.to_base),
                        primaryCurrency,
                        true
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {last > 0 && (
              <div className="flex items-center justify-between border-t px-4 py-2">
                <span
                  role="status"
                  className="text-xs text-muted-foreground tabular-nums"
                >
                  {start + 1}–{Math.min(start + PAGE_SIZE, rows.length)} of{" "}
                  {rows.length}
                </span>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!start}
                    onClick={() => setPage(start / PAGE_SIZE - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page >= last}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </Collapsible>
    </>
  );
}
