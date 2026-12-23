"use client";

import type { RefObject } from "react";

import { Kbd } from "@/components/ui/kbd";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ReviewFilter } from "@/lib/lunchmoney/transaction-state";
import type { CategoryOption } from "./category-picker";
import {
  TransactionFilters,
  type AccountFilterOption,
} from "./transaction-filters";

import {
  TransactionSort,
  type SortDir,
  type SortKey,
} from "./transaction-sort";
export type { SortDir, SortKey } from "./transaction-sort";

/** Filter, search, and mobile sort toolbar above the transactions table. */
export function TransactionToolbar({
  searchRef,
  loading,
  totalCount,
  counts,
  reviewFilter,
  onReviewFilterChange,
  query,
  onQueryChange,
  categoryId,
  accountId,
  categories,
  accounts,
  onCategoryChange,
  onAccountChange,
  sortKey,
  sortDir,
  onSortChange,
}: {
  searchRef: RefObject<HTMLInputElement | null>;
  loading: boolean;
  totalCount: number;
  counts: { unreviewed: number; pending: number; attention: number };
  reviewFilter: ReviewFilter;
  onReviewFilterChange: (value: ReviewFilter) => void;
  query: string;
  onQueryChange: (value: string) => void;
  categoryId: number | null;
  accountId: string | null;
  categories: CategoryOption[];
  accounts: AccountFilterOption[];
  onCategoryChange: (id: number | null) => void;
  onAccountChange: (id: string | null) => void;
  sortKey: SortKey;
  sortDir: SortDir;
  onSortChange: (key: SortKey, dir: SortDir) => void;
}) {
  return (
    <div className="mb-2 grid grid-cols-transaction-search gap-2 @xl/ledger:grid-cols-transaction-filter @2xl/ledger:grid-cols-transaction-toolbar">
      <SegmentedControl
        label="Transaction status"
        value={reviewFilter}
        onChange={onReviewFilterChange}
        className="order-1 col-span-full flex-wrap @2xl/ledger:col-span-1"
        options={(
          [
            ["all", "All", totalCount],
            ["unreviewed", "Needs review", counts.unreviewed],
            ["pending", "Pending", counts.pending],
            ["attention", "Attention", counts.attention],
          ] as const
        ).map(([value, label, count]) => ({
          value,
          ariaLabel: `${label} ${loading ? "" : count}`.trim(),
          label: (
            <>
              {value === "unreviewed" ? (
                <>
                  <span className="@md/ledger:hidden">Review</span>
                  <span className="hidden @md/ledger:inline">{label}</span>
                </>
              ) : (
                label
              )}{" "}
              <span className="tabular-nums">{loading ? "…" : count}</span>
            </>
          ),
        }))}
      />
      <SearchField
        className="order-2"
        ref={searchRef}
        label="Search transactions"
        value={query}
        onChange={onQueryChange}
        shortcutHint={
          <Kbd className="pointer-events-none absolute top-1/2 right-2 z-10 hidden -translate-y-1/2 @2xl/ledger:inline-flex">
            /
          </Kbd>
        }
      />

      <TransactionFilters
        categoryId={categoryId}
        accountId={accountId}
        categories={categories}
        accounts={accounts}
        onCategoryChange={onCategoryChange}
        onAccountChange={onAccountChange}
      />

      <div className="order-4 min-w-0 @xl/ledger:hidden">
        <TransactionSort
          label="Sort transactions"
          sortKey={sortKey}
          sortDir={sortDir}
          onSortChange={onSortChange}
        />
      </div>
    </div>
  );
}
