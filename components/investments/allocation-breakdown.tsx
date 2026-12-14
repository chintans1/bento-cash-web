"use client";

import { useState } from "react";
import {
  ALLOCATION_KEY,
  allocationDrift,
  readTargets,
} from "@/lib/accounts/allocation";
import { useConnectionSetting } from "@/hooks/use-connection-setting";
import { Button } from "@/components/ui/button";
import { AllocationTargets } from "./allocation-targets";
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
  const [editing, setEditing] = useState(false);
  const setting = useConnectionSetting(ALLOCATION_KEY, "");
  const targets = grouping === "type" ? readTargets(setting.value) : null;
  const groups = [...(grouping === "type" ? byType : byInstitution)];
  if (targets) {
    for (const { id, label } of INVESTMENT_GROUPS) {
      if (targets[id] && !byType.some((row) => row.id === id))
        groups.push({ id, label, total: 0, accounts: [], isLiability: false });
    }
  }
  const rows = groups.toSorted((a, b) => b.total - a.total);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const showShares = total > 0 && rows.every((row) => row.total >= 0);
  return (
    <Card size="sm" className="gap-2">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-sm font-semibold">Allocation</CardTitle>
        {!editing && (
          <SegmentedControl
            label="Allocation by"
            options={[
              { value: "type", label: "Type" },
              { value: "institution", label: "Institution" },
            ]}
            value={grouping}
            onChange={setGrouping}
          />
        )}
      </CardHeader>
      <CardContent>
        {editing ? (
          <AllocationTargets
            targets={targets}
            onCancel={() => setEditing(false)}
            onSave={setting.setValue}
          />
        ) : (
          <>
            {rows.map(({ id, label, accounts, total: amount }) => {
              const color =
                grouping === "type"
                  ? INVESTMENT_GROUPS.find((g) => g.id === id)?.color
                  : "var(--series-1)";
              const pct = showShares ? (amount / total) * 100 : null;
              const available =
                !accounts.length || accounts.some((a) => a.balanceValid);
              const target = targets ? (targets[id] ?? 0) : null;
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
                        <span className="relative h-1.5 flex-1 rounded-full bg-muted">
                          <span
                            className="block h-full w-(--share) rounded-full bg-(--allocation)"
                            style={
                              {
                                "--share": pct + "%",
                                "--allocation": color,
                              } as React.CSSProperties
                            }
                          />
                          {target !== null && (
                            <span
                              className="absolute -top-0.5 left-(--target) h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-1 ring-card"
                              style={
                                {
                                  "--target": target / 10 + "%",
                                } as React.CSSProperties
                              }
                            />
                          )}
                        </span>
                        <span className="w-12 text-right text-xs text-muted-foreground tabular-nums">
                          {pct.toFixed(1)}%
                        </span>
                      </span>
                    )}
                    {target !== null && (
                      <span className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums">
                        <span>Target {(target / 10).toFixed(1)}%</span>
                        {pct !== null && available && (
                          <span>{allocationDrift(pct, target)}</span>
                        )}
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
                    {!accounts.length && <p>No accounts of this type.</p>}
                    <ul className="space-y-2">
                      {accounts.map((a) => (
                        <li
                          key={a.id}
                          className="flex items-baseline justify-between gap-3"
                        >
                          <span className="min-w-0 wrap-anywhere">
                            {a.name}
                          </span>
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
            {grouping === "type" &&
              setting.loaded &&
              (setting.loadFailed ? (
                <p role="alert" className="text-xs">
                  Couldn’t load targets.
                </p>
              ) : (
                <div className="mt-2 flex items-center justify-between gap-2 border-t pt-3">
                  <span className="text-xs text-muted-foreground">
                    {targets && "pp = percentage points"}
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setEditing(true)}
                  >
                    {targets ? "Edit targets" : "Set targets"}
                  </Button>
                </div>
              ))}
          </>
        )}
      </CardContent>
    </Card>
  );
}
