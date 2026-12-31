import Link from "next/link";
import { formatFullMonthKey } from "@/lib/date-utils";
import { SearchField } from "@/components/ui/search-field";
import { useAppData } from "@/hooks/use-app-data";
import { formatShortDate } from "@/lib/format";
import { categoryFilterIds } from "@/lib/lunchmoney/analytics";
import { postedSpending } from "@/lib/budget/cash-flow";
import { scheduledBills } from "@/lib/budget/scheduled-bills";
import { getRecurringItems, type RecurringItem } from "@/lib/lunchmoney/client";
import { useEffect, useMemo, useState, useRef } from "react";
import type { MonthTransactions } from "@/hooks/use-month-transactions";
import { inlineCategoryPatch } from "@/lib/lunchmoney/transaction-state";
import {
  CategoryPicker,
  type CategoryOption,
} from "@/components/transactions/category-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

const pageSize = 20;

export type ReviewData = {
  ledger: MonthTransactions;
  categories: CategoryOption[];
};

export function SpendingReview({
  review: { ledger, categories },
  category,
  monthKey,
  through,
  paycheck,
  refreshBudget,
  money,
  close,
}: {
  review: ReviewData;
  monthKey: string;
  category: { id: number; label: string; upcoming: number };
  through?: string;
  paycheck: number | null;
  refreshBudget: () => void;
  money: (value: number) => string;
  close: () => void;
}) {
  const { categoryMap, catGroups } = useAppData();
  const ids = useMemo(
    () => categoryFilterIds(catGroups, category.id),
    [catGroups, category.id]
  );
  const showSchedule = !!through && category.upcoming > 0;
  const [schedule, setSchedule] = useState<{
    month: string;
    items: RecurringItem[] | null;
  }>();
  const items = schedule?.month === monthKey ? schedule.items : undefined;
  useEffect(() => {
    if (!showSchedule) return;
    let active = true;
    const [year, month] = monthKey.split("-").map(Number);
    void getRecurringItems({ year, month }).then(
      (result) => {
        if (active) setSchedule({ month: monthKey, items: result });
      },
      () => {
        if (active) setSchedule({ month: monthKey, items: null });
      }
    );
    return () => {
      active = false;
    };
  }, [monthKey, showSchedule]);
  const bills = useMemo(
    () =>
      items && through
        ? scheduledBills(items, ledger.transactions, ids, through)
        : [],
    [items, ledger.transactions, ids, through]
  );
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const list = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { transactions, total, pending } = useMemo(() => {
    let pending = 0;
    let total = 0;
    const rows: MonthTransactions["transactions"] = [];
    postedSpending(
      ledger.transactions,
      categoryMap,
      paycheck,
      through,
      (tx, id) => {
        if (ids.has(id)) {
          rows.push(tx);
          total += tx.to_base;
        }
      },
      (tx, id) => {
        if (ids.has(id)) {
          rows.push(tx);
          pending += tx.to_base;
        }
      }
    );
    return {
      transactions: rows.sort((a, b) => b.date.localeCompare(a.date)),
      pending,
      total,
    };
  }, [ids, ledger.transactions, categoryMap, paycheck, through]);
  const term = query.trim().toLowerCase();
  const searching = Boolean(term);
  const searchIndex = useMemo(() => {
    if (!searching) return null;
    return transactions.map((tx) =>
      [
        tx.payee,
        categoryMap.get(tx.category_id ?? -1)?.name ?? "Uncategorized",
        tx.date,
        formatShortDate(tx.date),
        money(tx.to_base),
        tx.to_base,
        tx.is_pending ? "pending" : tx.to_base < 0 ? "refund" : "",
      ]
        .join(" ")
        .toLowerCase()
    );
  }, [transactions, searching, categoryMap, money]);
  const matches = useMemo(
    () =>
      searchIndex
        ? transactions.filter((_, i) => searchIndex[i].includes(term))
        : transactions,
    [transactions, searchIndex, term]
  );
  const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const current = Math.min(page, lastPage);
  const start = current * pageSize;
  const visible = matches.slice(start, start + pageSize);
  function goTo(next: number) {
    setPage(next);
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "start" });
  }
  const params = new URLSearchParams({
    month: monthKey,
    category: String(category.id),
  });
  if (through) params.set("through", through);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent
        initialFocus={title}
        className="bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="gap-1 border-b px-panel py-4 pr-14">
          <SheetTitle
            ref={title}
            tabIndex={-1}
            className="wrap-anywhere outline-none"
          >
            {category.label}
          </SheetTitle>
          <SheetDescription
            aria-live="polite"
            className="flex flex-wrap gap-x-3 tabular-nums"
          >
            <span>{formatFullMonthKey(monthKey)}</span>
            <span>{money(total)} posted</span>
            {pending > 0 && <span>{money(pending)} pending</span>}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-panel text-sm">
          {showSchedule && (
            <section aria-label="Scheduled bills" className="border-b py-4">
              <h3 className="flex justify-between gap-3 font-medium">
                Scheduled bills
                <span className="tabular-nums">{money(category.upcoming)}</span>
              </h3>
              {bills.length ? (
                <ul className="mt-2">
                  {bills.map((bill) => (
                    <li
                      key={bill.id + "-" + bill.date}
                      className="flex items-baseline gap-3 py-1.5"
                    >
                      <time
                        className="shrink-0 text-xs text-muted-foreground"
                        dateTime={bill.date}
                      >
                        {formatShortDate(bill.date)}
                      </time>
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        {bill.payee}
                      </span>
                      <span className="tabular-nums">{money(bill.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p role="status" className="mt-1 text-xs text-muted-foreground">
                  {items === undefined
                    ? "Loading schedule…"
                    : items === null
                      ? "Couldn’t load scheduled expenses."
                      : "Item details unavailable."}
                </p>
              )}
            </section>
          )}
          {(transactions.length > 0 || query) && (
            <div className="space-y-2 pt-4">
              <h3
                ref={list}
                tabIndex={-1}
                className="scroll-mt-4 font-medium outline-none"
              >
                Transactions{" "}
                <span
                  className="text-muted-foreground tabular-nums"
                  aria-live="polite"
                >
                  (
                  {query
                    ? `${matches.length} of ${transactions.length}`
                    : transactions.length}
                  )
                </span>
              </h3>
              {(transactions.length > 10 || query) && (
                <SearchField
                  label="Search transactions by payee, category, date or amount"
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
            <p role="status" className="py-5 text-muted-foreground">
              {ledger.savingIds.size
                ? "Saving…"
                : query
                  ? "No matching transactions."
                  : "No transactions in this category this month."}
            </p>
          )}
          {visible.map((tx, i) => (
            <div key={tx.id}>
              {visible[i - 1]?.date !== tx.date && (
                <h3 className="border-b pt-4 pb-1.5 text-xs font-medium text-muted-foreground">
                  <time dateTime={tx.date}>{formatShortDate(tx.date)}</time>
                </h3>
              )}
              <div
                data-pending={tx.is_pending}
                className="grid grid-cols-transaction-filter items-center gap-x-3 py-1.5 data-[pending=true]:text-muted-foreground sm:flex"
              >
                <span className="min-w-0 font-medium wrap-anywhere sm:flex-1">
                  {tx.payee || "Transaction"}
                </span>
                <span className="col-start-2 row-start-1 text-right tabular-nums sm:order-last sm:min-w-24">
                  {money(tx.to_base)}
                  {tx.is_pending ? (
                    <span className="block text-xs">Pending</span>
                  ) : tx.to_base < 0 ? (
                    <span className="block text-xs text-positive">Refund</span>
                  ) : null}
                </span>
                <div className="-ml-2 max-w-full min-w-0 justify-self-start sm:ml-0 sm:w-40">
                  <CategoryPicker
                    showIcon
                    categoryName={
                      categoryMap.get(tx.category_id ?? -1)?.name ??
                      "Uncategorized"
                    }
                    ariaLabel={tx.payee || tx.date}
                    categoryId={tx.category_id}
                    options={categories}
                    disabled={ledger.savingIds.has(tx.id)}
                    onChange={(id) => {
                      void ledger
                        .update(tx.id, inlineCategoryPatch(tx, id))
                        .then((ok) => {
                          if (ok) refreshBudget();
                        });
                    }}
                  />
                </div>
              </div>
              {ledger.errors.has(tx.id) && (
                <p role="alert" className="text-negative">
                  Couldn’t save this category. Try again.
                </p>
              )}
            </div>
          ))}
          {lastPage > 0 && (
            <nav
              aria-label="Transaction pages"
              className="flex items-center justify-between gap-2 border-t py-3"
            >
              <Button
                size="sm"
                variant="outline"
                disabled={!current}
                onClick={() => goTo(current - 1)}
              >
                Previous
              </Button>
              <span
                className="text-xs text-muted-foreground tabular-nums"
                aria-live="polite"
              >
                {start + 1}–{start + visible.length} of {matches.length}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={current === lastPage}
                onClick={() => goTo(current + 1)}
              >
                Next
              </Button>
            </nav>
          )}
        </div>
        <div className="shrink-0 border-t px-panel py-3">
          <Link
            className={buttonVariants({ size: "lg", className: "w-full" })}
            href={`/transactions?${params}`}
          >
            View in Transactions
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
