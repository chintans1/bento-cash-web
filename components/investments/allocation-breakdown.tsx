"use client";

import { useState } from "react";
import { INVESTMENT_GROUPS } from "@/lib/accounts/investments";
import type { groupAccounts, AccountGrouping } from "@/lib/accounts/groups";
import { formatCurrency } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

type Groups = ReturnType<typeof groupAccounts>;

export function AllocationBreakdown({
  byType,
  byInstitution,
  primaryCurrency,
}: {
  byType: Groups;
  byInstitution: Groups;
  primaryCurrency: string;
}) {
  const [grouping, setGrouping] = useState<AccountGrouping>("type");
  const groups = grouping === "type" ? byType : byInstitution;
  const rows = groups.toSorted((a, b) => b.total - a.total);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const showShares = total > 0 && rows.every((row) => row.total >= 0);
  return (
    <Card size="sm" className="gap-2">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-sm font-semibold">Allocation</CardTitle>
        <SegmentedControl
          label="Allocation by"
          options={[
            { value: "type", label: "Type" },
            { value: "institution", label: "Institution" },
          ]}
          value={grouping}
          onChange={setGrouping}
        />
      </CardHeader>
      <CardContent>
        {rows.map(({ id, label, accounts, total: amount }) => {
          const color =
            grouping === "type"
              ? INVESTMENT_GROUPS.find((g) => g.id === id)?.color
              : "var(--series-1)";
          const pct = showShares ? (amount / total) * 100 : null;
          const available = accounts.some((a) => a.balanceValid);
          return (
            <Popover key={grouping + id}>
              <PopoverTrigger
                openOnHover
                delay={80}
                closeDelay={80}
                className="block w-full rounded-lg py-panel-row text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="min-w-0 font-medium wrap-anywhere">
                    {label}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {available
                      ? formatCurrency(amount, primaryCurrency, true)
                      : "—"}
                  </span>
                </span>
                {pct !== null && available && (
                  <span className="mt-1 flex items-center gap-3">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full w-(--share) rounded-full bg-(--allocation)"
                        style={
                          {
                            "--share": pct + "%",
                            "--allocation": color,
                          } as React.CSSProperties
                        }
                      />
                    </span>
                    <span className="w-12 text-right text-xs text-muted-foreground tabular-nums">
                      {pct.toFixed(1)}%
                    </span>
                  </span>
                )}
              </PopoverTrigger>
              <PopoverContent
                side="left"
                align="center"
                initialFocus={false}
                className="max-h-72 max-w-viewport-inset gap-2 overflow-auto rounded-xl p-3 text-xs"
                aria-label={label}
              >
                <p className="font-medium text-muted-foreground">{label}</p>
                <ul className="space-y-2">
                  {accounts.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-baseline justify-between gap-3"
                    >
                      <span className="min-w-0 wrap-anywhere">{a.name}</span>
                      <span className="shrink-0 tabular-nums">
                        {a.balanceValid
                          ? formatCurrency(a.toBase, primaryCurrency, true)
                          : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              </PopoverContent>
            </Popover>
          );
        })}
      </CardContent>
    </Card>
  );
}
