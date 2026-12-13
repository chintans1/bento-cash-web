"use client";

import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { Collapsible } from "@/components/collapsible";
import { cn } from "@/lib/utils";
import { formatCurrency, formatShortDate } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/date-utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { Transaction } from "@/lib/lunchmoney/client";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import type { QuickStats } from "@/lib/lunchmoney/analytics";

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
  onClick?: () => void;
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
              "absolute top-4 right-3 size-3.5 text-muted-foreground transition-transform",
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
        <p className="mt-0.5 truncate text-(length:--text-caption) text-muted-foreground">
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
  loading,
}: {
  quickStats: QuickStats | null;
  primaryCurrency: string;
  incomePanelTxs: Transaction[];
  sortedSpendTxs: Transaction[];
  peakDayPanelTxs: Transaction[];
  categoryMap: Map<number, CategoryInfo>;
  selectedMonth: number;
  loading: boolean;
}) {
  const [openPanel, setOpenPanel] = useState<StatPanel | null>(null);
  const toggle = (panel: StatPanel) =>
    setOpenPanel((open) => (open === panel ? null : panel));

  const panelTxs: Record<StatPanel, Transaction[]> = {
    income: incomePanelTxs,
    spend: sortedSpendTxs,
    peak: peakDayPanelTxs,
  };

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
              hint={`${incomePanelTxs.length} deposits`}
              open={openPanel === "income"}
              onClick={() => toggle("income")}
            />
            <StatTile
              label="Spend"
              value={formatCurrency(quickStats.totalSpend, primaryCurrency)}
              hint={`${sortedSpendTxs.length} transactions`}
              open={openPanel === "spend"}
              onClick={() => toggle("spend")}
            />
            <StatTile
              label="Daily average"
              value={formatCurrency(quickStats.avgSpendPerDay, primaryCurrency)}
              hint={`This ${MONTH_NAMES[selectedMonth - 1]}`}
            />
            <StatTile
              label="Peak day"
              value={formatCurrency(quickStats.peakAmount, primaryCurrency)}
              hint={`${
                quickStats.peakDay ? formatShortDate(quickStats.peakDay) : "—"
              } · excl. recurring`}
              open={openPanel === "peak"}
              onClick={() => toggle("peak")}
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
          <Card id="quick-stats-details" className="gap-0 py-0">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <span className="text-sm font-semibold">
                {openPanel === "income" && "Income Transactions"}
                {openPanel === "spend" && "Spend Transactions"}
                {openPanel === "peak" &&
                  `Peak Day — ${formatShortDate(quickStats.peakDay)}`}
              </span>
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label="Close transaction details"
                onClick={() => setOpenPanel(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </Button>
            </div>
            <Table>
              <TableBody>
                {panelTxs[openPanel].map((tx) => {
                  const catName =
                    tx.category_id != null
                      ? (categoryMap.get(tx.category_id)?.name ??
                        "Uncategorized")
                      : "Uncategorized";
                  const isCategorized =
                    tx.category_id != null && categoryMap.has(tx.category_id);
                  const amt = tx.to_base;
                  const isCredit = amt < 0;
                  return (
                    <TableRow key={tx.id}>
                      <TableCell className="w-14 font-mono text-xs text-muted-foreground">
                        {formatShortDate(tx.date)}
                      </TableCell>
                      <TableCell className="text-xs font-medium">
                        {tx.payee}
                      </TableCell>
                      <TableCell className="w-28 text-right text-xs">
                        {openPanel !== "income" && (
                          <span
                            className={
                              isCategorized
                                ? "text-muted-foreground"
                                : "text-primary"
                            }
                          >
                            {catName}
                          </span>
                        )}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "w-24 text-right font-mono text-xs tabular-nums",
                          isCredit ? "text-positive" : "text-foreground"
                        )}
                      >
                        {isCredit ? "+" : ""}
                        {formatCurrency(Math.abs(amt), primaryCurrency, true)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </Collapsible>
    </>
  );
}
