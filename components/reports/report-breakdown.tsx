"use client";

import Link from "next/link";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import { CategoryIcon } from "@/lib/lunchmoney/category-icons";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useState, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";
import { formatFullMonthKey } from "@/lib/date-utils";
import { EmptyBreakdown } from "./report-ui";

export function amountChange(change: number, currency: string) {
  const rounded = Math.round(change * 100) / 100;
  return rounded === 0
    ? "No change"
    : `${formatCurrency(Math.abs(rounded), currency, true)} ${rounded < 0 ? "less" : "more"}`;
}

type Row = {
  key: string;
  name: string;
  amount: number;
  previous: number;
  categoryId?: number;
  payee?: string;
  months: ReadonlyMap<string, number>;
  payments?: number;
};

export function ReportBreakdown({
  rows,
  currency,

  periodStart,
  total,
  kind,
}: {
  rows: Row[];
  currency: string;

  periodStart: string;
  total: number;
  kind: "category" | "merchant" | "source";
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"amount" | "change">("amount");
  const [page, setPage] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  function goToPage(next: number) {
    setPage(next);
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "start" });
  }
  const size = 8;
  const noun =
    kind === "category"
      ? "categories"
      : kind === "source"
        ? "sources"
        : "merchants";
  const ordered = useMemo(
    () =>
      sort === "amount"
        ? rows
        : rows.toSorted(
            (a, b) =>
              Math.abs(b.amount - b.previous) - Math.abs(a.amount - a.previous)
          ),
    [rows, sort]
  );
  const term = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      term
        ? ordered.filter((row) => row.name.toLowerCase().includes(term))
        : ordered,
    [ordered, term]
  );
  const pages = Math.ceil(matches.length / size);
  const current = Math.max(0, Math.min(page, pages - 1));
  const start = current * size;
  if (rows.length === 0)
    return (
      <EmptyBreakdown>
        No matching transactions in either period.
      </EmptyBreakdown>
    );
  return (
    <div className="space-y-3">
      {rows.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            label="Sort breakdown by"
            value={sort}
            options={[
              { value: "amount", label: "Highest amount" },
              { value: "change", label: "Biggest change" },
            ]}
            onChange={(value) => {
              setSort(value);
              setPage(0);
            }}
          />
          {rows.length > size && (
            <SearchField
              className="w-full sm:w-52"
              label={`Search ${noun}`}
              value={query}
              onChange={(value) => {
                setQuery(value);
                setPage(0);
              }}
            />
          )}
        </div>
      )}
      {matches.length === 0 && (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          No matching {noun}.{" "}
          <Button variant="link" size="sm" onClick={() => setQuery("")}>
            Clear search
          </Button>
        </p>
      )}
      {matches.length > 0 && (
        <div className="hidden grid-cols-report gap-4 text-right text-xs text-muted-foreground sm:grid">
          <span className="text-left capitalize">{kind}</span>
          <span>Share</span>
          <span>Previous</span>
          <span>Change</span>
          <span>Amount</span>
        </div>
      )}
      <ul
        ref={list}
        aria-label={`Report ${noun}`}
        tabIndex={-1}
        className="scroll-mt-16 divide-y border-t focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {matches.slice(start, start + size).map((row) => {
          const params = new URLSearchParams();
          params.set("direction", kind === "source" ? "income" : "spending");
          if (row.categoryId !== undefined)
            params.set("category", String(row.categoryId));
          else if (row.payee !== undefined) params.set("payee", row.payee);
          const share = total > 0 ? (row.amount / total) * 100 : 0;
          const change = row.amount - row.previous;
          const color =
            kind === "category"
              ? categoryColor(row.name)
              : kind === "source"
                ? "var(--sidebar-primary)"
                : "var(--series-1)";
          return (
            <li
              key={row.key}
              style={
                {
                  "--item-color": color,
                  "--share": Math.max(0, Math.min(100, share)) + "%",
                } as React.CSSProperties
              }
            >
              <details className="group/row">
                <summary
                  className="interactive-row grid cursor-pointer list-none grid-cols-category items-center gap-x-3 gap-y-1 py-3 text-right tabular-nums sm:grid-cols-report sm:gap-x-4 [&::-webkit-details-marker]:hidden"
                  aria-label={`View monthly activity for ${row.name}, ${formatCurrency(row.amount, currency, true)}, ${amountChange(change, currency)}`}
                >
                  <span className="flex min-w-0 items-center gap-2 text-left font-medium wrap-anywhere">
                    {kind === "category" && (
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-item-tint text-(--item-color)">
                        <CategoryIcon name={row.name} className="size-3.5" />
                      </span>
                    )}
                    <span>
                      {row.name}
                      {!!row.payments && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {row.payments}{" "}
                          {row.payments === 1 ? "payment" : "payments"}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground max-sm:row-start-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full w-(--share) rounded-full bg-(--item-color)" />
                    </span>
                    {total > 0 ? share.toFixed(1) + "%" : "—"}
                  </span>
                  <span className="hidden text-muted-foreground sm:block">
                    {formatCurrency(row.previous, currency, true)}
                  </span>
                  <span className="text-xs text-muted-foreground max-sm:row-start-2">
                    {Math.abs(change) < 0.005
                      ? "—"
                      : (change > 0 ? "+" : "−") +
                        formatCurrency(Math.abs(change), currency, true)}
                  </span>
                  <span className="font-medium">
                    {formatCurrency(row.amount, currency, true)}
                  </span>
                  <ChevronDown
                    aria-hidden
                    className="size-4 text-muted-foreground group-open/row:rotate-180 max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1"
                  />
                </summary>
                <ul className="mt-2 divide-y divide-border rounded-xl bg-muted px-3">
                  {[...row.months]
                    .sort(([a], [b]) => b.localeCompare(a))
                    .map(([month, amount]) => {
                      const monthParams = new URLSearchParams(params);
                      monthParams.set("month", month);
                      const label = formatFullMonthKey(month);
                      return (
                        <li key={month}>
                          <Link
                            href={`/transactions?${monthParams}`}
                            aria-label={`View ${row.name} transactions for ${label}`}
                            className="flex min-h-8 items-center justify-between gap-2 rounded-sm py-1.5 text-xs hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          >
                            <span>
                              {label}
                              {month < periodStart && (
                                <span className="ml-2 text-muted-foreground">
                                  Previous period
                                </span>
                              )}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1 font-medium tabular-nums">
                              {formatCurrency(amount, currency, true)}
                              <ArrowUpRight
                                className="size-3"
                                aria-hidden="true"
                              />
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
      {rows.length > size && matches.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            role="status"
            className="text-xs text-muted-foreground tabular-nums"
          >
            {start + 1}–{Math.min(start + size, matches.length)} of{" "}
            {matches.length}
          </span>
          {pages > 1 && (
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="outline"
                disabled={!current}
                onClick={() => goToPage(current - 1)}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={current + 1 >= pages}
                onClick={() => goToPage(current + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
