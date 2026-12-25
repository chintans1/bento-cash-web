"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format";
import { CategoryIcon } from "@/lib/lunchmoney/category-icons";
import { getTransactionsForCategory } from "@/lib/lunchmoney/analytics";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import { type Transaction } from "@/lib/lunchmoney/client";
import type { CategoryTotal, MoMDelta } from "@/lib/lunchmoney/analytics";
import { MoMBadge } from "./mom-badge";
import { Collapsible } from "@/components/collapsible";

/**
 * One category in the spend breakdown. Every bar starts with the same label
 * allowance, then uses the remaining track to show its share of the largest
 * category. This keeps labels inside the bar without letting their length
 * distort the ordering.
 */
export function CategoryRow({
  transactionsHref,
  cat,
  color,
  maxSpend,
  categoryMap,
  delta,
  primaryCurrency,
  transactions,
}: {
  transactionsHref: string;
  cat: CategoryTotal;
  color: string;
  maxSpend: number;
  categoryMap: Map<number, CategoryInfo>;
  delta: MoMDelta | undefined;
  primaryCurrency: string;
  transactions: Transaction[];
}) {
  const [expanded, setExpanded] = useState(false);

  const topTxs = useMemo(
    () => getTransactionsForCategory(transactions, cat.id, categoryMap),
    [transactions, cat.id, categoryMap]
  );

  const ratio = maxSpend > 0 ? Math.max(0, cat.spend / maxSpend) : 0;
  const labelWidthRem = 13;
  const barWidth = `min(100%, calc(${ratio * 100}% + ${labelWidthRem * (1 - ratio)}rem))`;

  return (
    <li>
      <button
        className="interactive-row grid w-full grid-cols-category items-center gap-2 rounded-xl px-1 py-1 text-left transition-colors before:inset-y-0"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <div
          className="flex h-9 w-(--progress-width) min-w-0 items-center gap-2 rounded-full bg-item-tint px-2.5 category-chip-outline"
          style={
            {
              "--progress-width": barWidth,
              "--item-color": color,
            } as React.CSSProperties
          }
        >
          <CategoryIcon
            name={cat.name}
            className="size-4 shrink-0 text-(--item-color)"
            style={{ "--item-color": color } as React.CSSProperties}
          />
          <span className="truncate text-xs font-medium">{cat.name}</span>
        </div>

        <div className="flex items-center justify-end gap-2">
          <MoMBadge delta={delta} />
          <span className="font-mono text-xs font-medium tabular-nums">
            {formatCurrency(cat.spend, primaryCurrency, false)}
          </span>
        </div>

        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 ease-out",
            expanded && "rotate-180"
          )}
        />
      </button>

      <Collapsible open={expanded && topTxs.length > 0}>
        <ul className="mt-1 mb-2 ml-4 flex flex-col gap-0.5 pl-3">
          {topTxs.map((tx) => (
            <li key={tx.id}>
              <Link
                prefetch={false}
                href={`${transactionsHref}&transaction=${tx.id}`}
                className="interactive-row flex min-h-9 items-center justify-between gap-2 rounded py-1 text-xs before:inset-y-0 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate text-muted-foreground">
                  {tx.payee}
                </span>
                <span className="shrink-0 font-mono tabular-nums">
                  {formatCurrency(tx.to_base, primaryCurrency, true)}
                </span>
              </Link>
            </li>
          ))}
          {cat.txCount > topTxs.length && (
            <li className="pt-1">
              <Link
                href={`${transactionsHref}&category=${cat.id}`}
                className="text-(length:--text-caption) text-muted-foreground hover:text-foreground hover:underline"
              >
                +{cat.txCount - topTxs.length} more →
              </Link>
            </li>
          )}
        </ul>
      </Collapsible>
    </li>
  );
}
