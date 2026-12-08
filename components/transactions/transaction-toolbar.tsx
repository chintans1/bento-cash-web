"use client";

import type { RefObject } from "react";
import { ArrowDownUp } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ReviewFilter } from "@/lib/lunchmoney/transaction-state";
import type { CategoryOption } from "./category-picker";
import {
  TransactionFilters,
  type AccountFilterOption,
} from "./transaction-filters";

export type SortKey = "date" | "amount" | "payee";
export type SortDir = "asc" | "desc";

const SORT_LABELS: Record<string, string> = {
  "date-desc": "Newest first",
  "date-asc": "Oldest first",
  "amount-desc": "Amount: high to low",
  "amount-asc": "Amount: low to high",
  "payee-asc": "Name: A to Z",
  "payee-desc": "Name: Z to A",
};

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
        <Select
          value={`${sortKey}-${sortDir}`}
          onValueChange={(value) => {
            if (!value) return;
            const [key, direction] = value.split("-");
            onSortChange(key as SortKey, direction as SortDir);
          }}
        >
          <SelectTrigger
            aria-label="Sort transactions"
            size="sm"
            title="Sort transactions"
            className="w-8 justify-center p-0 @lg/ledger:w-full @lg/ledger:justify-between @lg/ledger:px-2.5 @lg/ledger:text-xs [&>svg:last-child]:hidden @lg/ledger:[&>svg:last-child]:block"
          >
            <span className="text-muted-foreground @lg/ledger:hidden">
              <ArrowDownUp aria-hidden="true" className="size-3.5" />
            </span>
            <span className="hidden @lg/ledger:block">
              <SelectValue>
                {(value: string) => SORT_LABELS[value] ?? "Newest first"}
              </SelectValue>
            </span>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} align="end">
            <SelectItem value="date-desc">Newest first</SelectItem>
            <SelectItem value="date-asc">Oldest first</SelectItem>
            <SelectItem value="amount-desc">Amount: high to low</SelectItem>
            <SelectItem value="amount-asc">Amount: low to high</SelectItem>
            <SelectItem value="payee-asc">Name: A to Z</SelectItem>
            <SelectItem value="payee-desc">Name: Z to A</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
