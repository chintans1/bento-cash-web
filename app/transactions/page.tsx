"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { filteredTotals } from "@/components/transactions/filtered-totals";
import { buildCategoryOptions } from "@/components/transactions/category-picker";
import type { AccountFilterOption } from "@/components/transactions/transaction-filters";
import {
  TransactionRow,
  TRANSACTION_GRID_COLUMNS,
} from "@/components/transactions/transaction-row";
import { BulkEditDialog } from "@/components/transactions/bulk-edit-dialog";
import { TransactionEditor } from "@/components/transactions/transaction-editor";
import { MonthSummary } from "@/components/transactions/month-summary";
import { GroupEditor } from "@/components/transactions/group-editor";
import { SplitEditor } from "@/components/transactions/split-editor";
import { TransactionListLoading } from "@/components/transactions/transaction-list-loading";
import { TransactionSelectionBar } from "@/components/transactions/transaction-selection-bar";
import {
  TransactionToolbar,
  type SortDir,
  type SortKey,
} from "@/components/transactions/transaction-toolbar";
import { usePayeeSuggestions } from "@/hooks/use-payee-suggestions";
import { formatCurrency, formatShortDate } from "@/lib/format";
import { useViewParams } from "@/hooks/use-view-params";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useMonthTransactions } from "@/hooks/use-month-transactions";
import {
  isPendingPurchase,
  classifyCashFlowTransaction,
  categoryFilterIds,
} from "@/lib/lunchmoney/analytics";
import { UNCATEGORIZED, UNCATEGORIZED_ID } from "@/lib/lunchmoney/categories";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { useDashboardSelection } from "@/hooks/use-dashboard-selection";
import { useMonthNavigation } from "@/hooks/use-month-navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/state-card";
import { PageHeader } from "@/components/ui/page-header";
import {
  PageSidebar,
  PageSidebarHeading,
  PageSidebarLayout,
} from "@/components/ui/page-sidebar-layout";
import { Check, Minus } from "lucide-react";
import { MonthSelector } from "@/components/month-selector";
import {
  comparePendingFirst,
  inlineCategoryPatch,
  isReviewableTransaction,
  matchesReviewFilter,
  reviewCounts,
  transactionAccountKey,
  type ReviewFilter,
} from "@/lib/lunchmoney/transaction-state";
import { cn } from "@/lib/utils";
import { canGroupTransaction } from "@/lib/lunchmoney/transaction-structure";
import { ungroupTransaction, type Transaction } from "@/lib/lunchmoney/client";
import { recurringMatch } from "@/lib/lunchmoney/recurring-match";
import { isReportableTransaction } from "@/lib/lunchmoney/report-comparisons";

const NO_SELECTION = new Set<number>();
const TRANSACTIONS_PER_PAGE = 60;
const CASH_ACCOUNT = { id: "cash", name: "Cash transaction" };

/**
 * Arrow next to the active sort column. Declared at module scope rather than
 * inside the page so React doesn't treat it as a new component type on every
 * render.
 */
function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return null;
  return (
    <span className="ml-0.5 text-(length:--text-micro)">
      {dir === "asc" ? "↑" : "↓"}
    </span>
  );
}

function parseCategoryFilter(value: string | null): number | null {
  if (value === null) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

function TransactionsPage() {
  const { dataScopeKey, hasDataSource, isDemo } = useAuth();
  const {
    primaryCurrency,
    categoryMap,
    catGroups,
    accounts,
    tags,
    recurringItems,
    recurringItemsLoading,
    recurringItemsError,
    refreshRecurringItems,
    loading: appLoading,
    error: appError,
    retry,
  } = useAppData();
  const { params: searchParams, replace } = useViewParams();
  const {
    year: selectedYear,
    month: selectedMonth,
    onPrev,
    onNext,
    onToday,
    onSelectMonth,
    pending,
  } = useMonthNavigation();
  const [attempt, setAttempt] = useState(0);
  const {
    transactions,
    loading: monthLoading,
    refreshing,
    error: monthError,
    savingIds,
    errors,
    update,
    remove,
    editMany,
    refresh,
  } = useMonthTransactions(
    selectedYear,
    selectedMonth,
    dataScopeKey === null ? null : JSON.stringify([dataScopeKey, attempt])
  );

  // Categories come from the app-level fetch, so rows wait on them too — a row
  // rendered before they land would read "Uncategorized".
  const loading = monthLoading || appLoading || pending;
  const error = monthError || appError;

  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  /** Row control to focus after an edit or after showing more transactions. */
  const pendingFocusRef = useRef<{
    id: number | undefined;
    target: "category" | "review" | "details";
  } | null>(null);
  const categoryParam = searchParams.get("category");
  const payeeParam = searchParams.get("payee");
  const direction = searchParams.get("direction");
  const directionParam =
    direction === "income" ||
    direction === "spending" ||
    direction === "pending-spending"
      ? direction
      : null;
  const through = searchParams.get("through");
  const throughDate =
    through?.startsWith(
      `${selectedYear}-${String(selectedMonth).padStart(2, "0")}-`
    ) && /^\d{4}-\d{2}-\d{2}$/.test(through)
      ? through
      : null;
  const filterCatId = parseCategoryFilter(categoryParam);
  const selectedCategoryIds = useMemo(
    () =>
      filterCatId === null ? null : categoryFilterIds(catGroups, filterCatId),
    [catGroups, filterCatId]
  );
  const accountParam = searchParams.get("account");
  const filterAccountId =
    accountParam && /^(cash|(manual|plaid)-\d+)$/.test(accountParam)
      ? accountParam
      : null;
  const sort = searchParams.get("sort");
  const sortKey: SortKey =
    sort === "amount" || sort === "payee" ? sort : "date";
  const sortDir: SortDir = searchParams.get("order") === "asc" ? "asc" : "desc";
  const review = searchParams.get("review");
  const reviewFilter: ReviewFilter =
    review === "pending" || review === "unreviewed" || review === "attention"
      ? review
      : "all";
  const monthKey = JSON.stringify([dataScopeKey, selectedYear, selectedMonth]);
  const requestedPages = Number(searchParams.get("pages"));
  const pages =
    Number.isSafeInteger(requestedPages) &&
    requestedPages > 0 &&
    requestedPages <= Math.ceil(transactions.length / TRANSACTIONS_PER_PAGE)
      ? requestedPages
      : 1;
  const visibleLimit = pages * TRANSACTIONS_PER_PAGE;

  function changeList(changes: Record<string, string | null>) {
    replace({ ...changes, pages: null });
  }
  function changeQuery(value: string) {
    setQuery(value);
    if (searchParams.has("pages")) changeList({});
  }
  const [selection, setSelection] = useState<{
    month: string;
    ids: Set<number>;
  }>({ month: monthKey, ids: new Set() });
  const selectedIds =
    selection.month === monthKey ? selection.ids : NO_SELECTION;
  const [bulkEditMonth, setBulkEditMonth] = useState<string>();
  const requestedTransaction = useDashboardSelection();
  const [editing, setEditing] = useState<{
    month: string;
    id: number;
  } | null>(() => {
    const id = Number(requestedTransaction);
    return Number.isSafeInteger(id) && id > 0 ? { month: monthKey, id } : null;
  });
  const [structure, setStructure] = useState<
    | { type: "split"; transaction: Transaction }
    | { type: "group-create"; transactions: Transaction[] }
    | null
  >(null);

  const accountsById = useMemo(() => {
    const byId = new Map<string, AccountFilterOption>(
      accounts.map((account) => [account.id, account])
    );
    byId.set(CASH_ACCOUNT.id, CASH_ACCOUNT);
    for (const tx of transactions) {
      const id = transactionAccountKey(tx);
      if (!byId.has(id)) {
        byId.set(id, {
          id,
          name: `Unavailable account ${id.replace("-", " ")}`,
        });
      }
    }
    return byId;
  }, [accounts, transactions]);
  const accountOptions = useMemo(() => {
    const options = [...accountsById.values()];
    if (filterAccountId && !accountsById.has(filterAccountId)) {
      options.push({ id: filterAccountId, name: "Unavailable account" });
    }
    return options.sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        (a.institution ?? "").localeCompare(b.institution ?? "")
    );
  }, [accountsById, filterAccountId]);
  const tagNames = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag.name])),
    [tags]
  );

  // Page-level shortcuts. Ignored while typing so they never eat input.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")
      ) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const dateSearch = /^\d{4}-\d/.test(q);
    const amount = q
      .replace(/^[$£€]\s*/, "")
      .replace(/,(?=\d{3}(?:\D|$))/g, "");
    const result = transactions.filter((tx) => {
      const accountId = transactionAccountKey(tx);
      if (filterAccountId !== null && filterAccountId !== accountId)
        return false;
      if (
        payeeParam !== null &&
        (tx.payee?.trim() ?? "").toLowerCase() !== payeeParam.toLowerCase()
      )
        return false;
      if (throughDate && tx.date > throughDate) return false;
      if (
        directionParam === "pending-spending"
          ? !isPendingPurchase(tx, categoryMap)
          : directionParam &&
            (!isReportableTransaction(tx) ||
              classifyCashFlowTransaction(tx, categoryMap) !== directionParam)
      )
        return false;
      if (
        q &&
        !tx.payee?.toLowerCase().includes(q) &&
        !tx.original_name?.toLowerCase().includes(q) &&
        !tx.notes?.toLowerCase().includes(q) &&
        !categoryMap
          .get(tx.category_id ?? -1)
          ?.name.toLowerCase()
          .includes(q) &&
        !accountsById.get(accountId)?.name.toLowerCase().includes(q) &&
        !tx.tag_ids.some((id) => tagNames.get(id)?.toLowerCase().includes(q)) &&
        !(dateSearch && tx.date.includes(q)) &&
        !(amount && tx.amount.includes(amount))
      ) {
        return false;
      }
      if (!matchesReviewFilter(tx, reviewFilter)) return false;
      return (
        selectedCategoryIds === null ||
        selectedCategoryIds.has(tx.category_id ?? UNCATEGORIZED_ID)
      );
    });

    result.sort((a, b) => {
      const pendingOrder = comparePendingFirst(a, b);
      if (pendingOrder !== 0) return pendingOrder;

      const cmp =
        sortKey === "date"
          ? a.date.localeCompare(b.date)
          : sortKey === "amount"
            ? a.to_base - b.to_base
            : (a.payee ?? "").localeCompare(b.payee ?? "");
      return sortDir === "asc" ? cmp : -cmp;
    });
    return result;
  }, [
    transactions,
    query,
    selectedCategoryIds,
    filterAccountId,
    payeeParam,
    directionParam,
    throughDate,
    reviewFilter,
    sortKey,
    sortDir,
    categoryMap,
    accountsById,
    tagNames,
  ]);

  const counts = useMemo(() => reviewCounts(transactions), [transactions]);

  const categoryOptions = useMemo(
    () => buildCategoryOptions(catGroups),
    [catGroups]
  );
  const filterCategories = useMemo(
    () => [
      ...categoryOptions,
      ...catGroups.flatMap(({ groupId, groupName }) =>
        groupId !== null && groupName
          ? [{ id: groupId, name: groupName, group: null }]
          : []
      ),
    ],
    [categoryOptions, catGroups]
  );

  const payeeSuggestions = usePayeeSuggestions(dataScopeKey);

  /*
    Mirrors `filtered` so the row callbacks below don't have to depend on it.
    They are passed to memoized rows, and a new identity on every keystroke
    would defeat the memo and re-render every visible row.
  */
  const filteredRef = useRef(filtered);
  useEffect(() => {
    filteredRef.current = filtered;
  }, [filtered]);

  /*
    Runs after the list has re-rendered without the categorized row. A ref
    rather than state: this schedules a DOM side effect, not a render.

    Focus targets a specific transaction rather than a row index because the
    filtered list can reorder or remove rows before the next frame.
  */
  useEffect(() => {
    const pendingFocus = pendingFocusRef.current;
    if (pendingFocus == null) return;

    const frame = requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(
        `[data-tx-id="${pendingFocus.id}"]`
      );
      const selector = {
        review: "button[aria-label='Mark reviewed']",
        category: "[data-slot='combobox-trigger']",
        details: "[data-tx-details]",
      }[pendingFocus.target];
      const target = row?.querySelector<HTMLElement>(selector);
      (target ?? searchRef.current)?.focus();
      pendingFocusRef.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [filtered, visibleLimit]);

  const hasListFilters =
    query.trim() !== "" ||
    filterCatId !== null ||
    filterAccountId !== null ||
    reviewFilter !== "all";
  const hasFilters =
    hasListFilters ||
    payeeParam !== null ||
    directionParam !== null ||
    throughDate !== null;
  const totals = useMemo(
    () => (hasFilters ? filteredTotals(filtered, categoryMap) : null),
    [hasFilters, filtered, categoryMap]
  );

  function clearFilters() {
    setQuery("");
    changeList({
      review: null,
      category: null,
      account: null,
      payee: null,
      direction: null,
      through: null,
    });
  }

  function changeSort(key: SortKey, dir: SortDir) {
    changeList({
      sort: key === "date" ? null : key,
      order: dir === "asc" ? dir : null,
    });
  }

  function toggleSort(key: SortKey) {
    changeSort(key, sortKey === key && sortDir === "desc" ? "asc" : "desc");
  }

  const handleCategoryChange = useCallback(
    (txId: number, newCatId: number | null) => {
      const current = filteredRef.current;
      const index = current.findIndex((tx) => tx.id === txId);
      const transaction = current[index];
      if (!transaction) return;
      const patch = inlineCategoryPatch(transaction, newCatId);
      const shouldReview = patch.status === "reviewed";

      const removesRow =
        (selectedCategoryIds !== null &&
          !selectedCategoryIds.has(newCatId ?? UNCATEGORIZED_ID)) ||
        (reviewFilter === "unreviewed" && shouldReview) ||
        (directionParam !== null &&
          classifyCashFlowTransaction(
            { ...transaction, category_id: newCatId },
            categoryMap
          ) !== directionParam);
      if (removesRow) {
        const next = current[index + 1] ?? current[index - 1];
        pendingFocusRef.current = { id: next?.id, target: "category" };
      }

      if (shouldReview) {
        setSelection((selection) => {
          if (selection.month !== monthKey || !selection.ids.has(txId))
            return selection;
          const ids = new Set(selection.ids);
          ids.delete(txId);
          return { month: monthKey, ids };
        });
      }
      void update(txId, patch);
      if (removesRow) return false;
    },
    [
      selectedCategoryIds,
      monthKey,
      reviewFilter,
      directionParam,
      categoryMap,
      update,
    ]
  );

  const handlePayeeChange = useCallback(
    (id: number, payee: string) => void update(id, { payee }),
    [update]
  );

  const handleTagsChange = useCallback(
    (id: number, tagIds: number[]) => void update(id, { tag_ids: tagIds }),
    [update]
  );

  function setCategoryFilter(id: number | null) {
    changeList({ category: id?.toString() ?? null });
  }

  function clearReportFilter() {
    changeList({ payee: null, direction: null, through: null });
  }

  const handleOpen = useCallback(
    (id: number) => setEditing({ month: monthKey, id }),
    [monthKey]
  );

  const setSelected = useCallback(
    (id: number, selected: boolean) => {
      setSelection((current) => {
        const next = new Set(current.month === monthKey ? current.ids : []);
        if (selected) next.add(id);
        else next.delete(id);
        return { month: monthKey, ids: next };
      });
    },
    [monthKey]
  );

  const handleReview = useCallback(
    (id: number, reviewed: boolean) => {
      if (reviewFilter === "unreviewed" && reviewed) {
        const current = filteredRef.current;
        const index = current.findIndex((transaction) => transaction.id === id);
        const next = current[index + 1] ?? current[index - 1];
        pendingFocusRef.current = { id: next?.id, target: "review" };
      }
      if (reviewed) setSelected(id, false);
      void update(id, { status: reviewed ? "reviewed" : "unreviewed" });
    },
    [reviewFilter, setSelected, update]
  );

  const selectedSaving = [...selectedIds].some((id) => savingIds.has(id));
  const visibleTransactions = filtered.slice(0, visibleLimit);
  const visibleIds = new Set(visibleTransactions.map(({ id }) => id));
  const selectable = filtered.filter(
    (tx) => isReviewableTransaction(tx) || canGroupTransaction(tx)
  );
  const selectedTransactions = transactions.filter((tx) =>
    selectedIds.has(tx.id)
  );
  const bulkEditable = selectedTransactions.filter(isReviewableTransaction);
  const canGroupSelection =
    selectedTransactions.length >= 2 &&
    selectedTransactions.every(canGroupTransaction);
  const allSelected =
    selectable.length > 0 && selectable.every((tx) => selectedIds.has(tx.id));
  const someMatchingSelected = selectable.some((tx) => selectedIds.has(tx.id));
  const hiddenCount = selectedTransactions.filter(
    ({ id }) => !visibleIds.has(id)
  ).length;

  const editingTransaction =
    editing?.month !== monthKey
      ? null
      : (transactions.find((transaction) => transaction.id === editing.id) ??
        null);

  if (!hasDataSource) return <ConnectionPrompt />;

  return (
    <div>
      <PageHeader
        title="Transactions"
        actions={
          <MonthSelector
            year={selectedYear}
            month={selectedMonth}
            onPrev={onPrev}
            onNext={onNext}
            onToday={onToday}
            onSelectMonth={onSelectMonth}
            refreshing={refreshing || pending}
          />
        }
      />

      <PageSidebarLayout>
        <PageSidebar aria-labelledby="transactions-month-summary">
          <PageSidebarHeading id="transactions-month-summary">
            Month summary
          </PageSidebarHeading>
          <MonthSummary
            year={selectedYear}
            month={selectedMonth}
            comparisonKey={monthKey}
            transactions={transactions}
            categoryMap={categoryMap}
            primaryCurrency={primaryCurrency}
            loading={loading}
            error={error}
            pendingSelected={directionParam === "pending-spending"}
            onPendingSelect={() => {
              if (directionParam === "pending-spending")
                return clearReportFilter();
              setQuery("");
              changeList({
                review: null,
                payee: null,
                account: null,
                through: null,
                category: null,
                direction: "pending-spending",
              });
            }}
            selectedCategoryId={filterCatId}
            onCategorySelect={(id) => {
              if (id === filterCatId) {
                setCategoryFilter(null);
                return;
              }
              setQuery("");
              changeList({ review: null, category: String(id) });
            }}
          />
        </PageSidebar>
        <section
          aria-label="Transaction list"
          className="@container/ledger min-w-0 @page-sidebar/main:col-start-1 @page-sidebar/main:row-start-1"
        >
          <TransactionToolbar
            searchRef={searchRef}
            loading={loading}
            totalCount={transactions.length}
            counts={counts}
            reviewFilter={reviewFilter}
            onReviewFilterChange={(value) =>
              changeList({ review: value === "all" ? null : value })
            }
            query={query}
            onQueryChange={changeQuery}
            categoryId={filterCatId}
            accountId={filterAccountId}
            categories={filterCategories}
            accounts={accountOptions}
            onCategoryChange={setCategoryFilter}
            onAccountChange={(id) => changeList({ account: id })}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortChange={changeSort}
          />

          {(payeeParam !== null ||
            directionParam !== null ||
            throughDate !== null) && (
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs wrap-anywhere text-muted-foreground">
              <span>
                {[
                  directionParam === "pending-spending"
                    ? "Pending spending"
                    : directionParam === "income"
                      ? "Income"
                      : directionParam === "spending"
                        ? "Spending"
                        : null,
                  payeeParam === "" ? "Unknown payee" : payeeParam,
                  throughDate
                    ? `Through ${formatShortDate(throughDate)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>
              {hasListFilters && (
                <Button size="xs" variant="ghost" onClick={clearReportFilter}>
                  {directionParam === "pending-spending"
                    ? "Clear filter"
                    : "Clear report filter"}
                </Button>
              )}
            </div>
          )}
          {totals && !loading && !error && filtered.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-muted px-3 py-1 text-xs text-muted-foreground">
              <div
                role="status"
                className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 tabular-nums"
              >
                <span className="font-medium text-foreground">
                  {filtered.length} of {transactions.length}
                </span>
                {reviewFilter === "attention" && (
                  <span>Marked for deletion in Lunch Money</span>
                )}
                {totals.income !== 0 && (
                  <span>
                    Income{" "}
                    {formatCurrency(totals.income, primaryCurrency, true)}
                  </span>
                )}
                {totals.spending !== 0 && (
                  <span>
                    {totals.spending < 0 ? "Net refunds" : "Spent"}{" "}
                    {formatCurrency(
                      Math.abs(totals.spending),
                      primaryCurrency,
                      true
                    )}
                  </span>
                )}
                {totals.pending > 0 && (
                  <span>
                    Pending purchases{" "}
                    {formatCurrency(totals.pending, primaryCurrency, true)}
                  </span>
                )}
              </div>
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          )}
          {/* Table header */}
          <div
            className={cn(
              "grid items-center gap-x-1 px-2 text-xs font-semibold text-muted-foreground @xl/ledger:gap-x-2",
              TRANSACTION_GRID_COLUMNS
            )}
          >
            <button
              type="button"
              aria-label={
                allSelected
                  ? "Deselect all matching transactions"
                  : "Select all matching transactions"
              }
              title={
                allSelected
                  ? "Deselect all matching transactions"
                  : "Select all matching transactions"
              }
              disabled={selectable.length === 0 || loading}
              aria-pressed={allSelected}
              className="flex min-h-8 items-center justify-center rounded-lg disabled:opacity-40"
              onClick={() => {
                setSelection((current) => {
                  const ids = new Set(
                    current.month === monthKey ? current.ids : []
                  );
                  for (const { id } of selectable) {
                    if (allSelected) ids.delete(id);
                    else ids.add(id);
                  }
                  return { month: monthKey, ids };
                });
              }}
            >
              <span
                className={cn(
                  "flex size-4 items-center justify-center rounded border",
                  allSelected &&
                    "border-primary bg-primary text-primary-foreground"
                )}
              >
                {allSelected ? (
                  <Check className="size-3" />
                ) : someMatchingSelected ? (
                  <Minus className="size-3" />
                ) : null}
              </span>
            </button>
            <button
              className="hidden min-h-8 pl-10 text-left hover:text-foreground @xl/ledger:block"
              aria-label={
                sortKey === "payee"
                  ? `Sort by description, currently ${sortDir === "asc" ? "ascending" : "descending"}`
                  : "Sort by description"
              }
              onClick={() => toggleSort("payee")}
            >
              Description{" "}
              <SortIcon active={sortKey === "payee"} dir={sortDir} />
            </button>
            <span className="pl-10 @xl/ledger:hidden">Description</span>
            <span className="hidden pl-2 @xl/ledger:block">Category</span>
            <button
              className="hidden min-h-8 text-center hover:text-foreground @xl/ledger:block"
              aria-label={
                sortKey === "date"
                  ? `Sort by date, currently ${sortDir === "asc" ? "ascending" : "descending"}`
                  : "Sort by date"
              }
              onClick={() => toggleSort("date")}
            >
              Date <SortIcon active={sortKey === "date"} dir={sortDir} />
            </button>
            <button
              className="hidden min-h-8 text-right hover:text-foreground @xl/ledger:block"
              aria-label={
                sortKey === "amount"
                  ? `Sort by amount, currently ${sortDir === "asc" ? "ascending" : "descending"}`
                  : "Sort by amount"
              }
              onClick={() => toggleSort("amount")}
            >
              Amount <SortIcon active={sortKey === "amount"} dir={sortDir} />
            </button>
            <span className="text-center">Tags</span>
            <span className="sr-only">Review status</span>
          </div>

          {loading ? (
            <TransactionListLoading />
          ) : error ? (
            <ErrorState
              title="Couldn’t load transactions"
              onRetry={() => {
                if (appError) retry();
                if (monthError) setAttempt((n) => n + 1);
              }}
            />
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card px-6 py-12 text-center">
              <p className="font-medium">
                {transactions.length === 0
                  ? "No transactions this month"
                  : reviewFilter === "unreviewed" && counts.unreviewed === 0
                    ? "No transactions need review"
                    : "No matching transactions"}
              </p>
              {transactions.length === 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Choose another month to review your activity.
                </p>
              )}
              {hasFilters && (
                <Button
                  variant="outline"
                  className="mt-4 h-10"
                  onClick={clearFilters}
                >
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <>
              <Card
                aria-busy={refreshing || pending}
                inert={refreshing || pending}
                className="relative gap-0 divide-y divide-border/50 py-0"
              >
                {visibleTransactions.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    transaction={tx}
                    categoryName={
                      (tx.category_id != null
                        ? categoryMap.get(tx.category_id)
                        : undefined
                      )?.name ?? UNCATEGORIZED.name
                    }
                    accountName={
                      accountsById.get(transactionAccountKey(tx))?.name
                    }
                    recurringMatch={recurringMatch(
                      tx.recurring_id,
                      recurringItems
                    )}
                    categoryOptions={categoryOptions}
                    tags={tags}
                    payeeSuggestions={payeeSuggestions}
                    saving={savingIds.has(tx.id)}
                    error={errors.get(tx.id)}
                    selected={selectedIds.has(tx.id)}
                    onSelect={setSelected}
                    onOpen={handleOpen}
                    onPayeeChange={handlePayeeChange}
                    onCategoryChange={handleCategoryChange}
                    onTagsChange={handleTagsChange}
                    onReview={handleReview}
                  />
                ))}
              </Card>

              <div className="mt-page-gap flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                <span>
                  {filtered.length > visibleLimit && `${visibleLimit} of `}
                  {filtered.length}{" "}
                  {filtered.length === 1 ? "transaction" : "transactions"}
                </span>
                {filtered.length > visibleLimit && (
                  <Button
                    variant="outline"
                    className="h-10"
                    onClick={() => {
                      pendingFocusRef.current = {
                        id: filtered[visibleLimit].id,
                        target: "details",
                      };
                      replace({ pages: String(pages + 1) });
                    }}
                  >
                    Show{" "}
                    {Math.min(
                      TRANSACTIONS_PER_PAGE,
                      filtered.length - visibleLimit
                    )}{" "}
                    more
                  </Button>
                )}
              </div>
            </>
          )}
          <TransactionSelectionBar
            selectedCount={selectedTransactions.length}
            hiddenCount={hiddenCount}
            disabled={selectedSaving}
            canBulkEdit={bulkEditable.length > 0}
            canGroup={canGroupSelection}
            onDeselectHidden={() =>
              setSelection({
                month: monthKey,
                ids: new Set(
                  selectedTransactions
                    .filter(({ id }) => visibleIds.has(id))
                    .map(({ id }) => id)
                ),
              })
            }
            onBulkEdit={() => setBulkEditMonth(monthKey)}
            onGroup={() =>
              setStructure({
                type: "group-create",
                transactions: selectedTransactions,
              })
            }
            onClear={() => setSelection({ month: monthKey, ids: new Set() })}
          />
        </section>
      </PageSidebarLayout>

      {bulkEditMonth === monthKey && (
        <BulkEditDialog
          key={monthKey}
          skippedCount={selectedTransactions.length - bulkEditable.length}
          transactions={bulkEditable}
          visibleIds={visibleIds}
          accountName={(tx) =>
            accountsById.get(transactionAccountKey(tx))?.name
          }
          categories={categoryOptions}
          tags={tags}
          onClose={() => setBulkEditMonth(undefined)}
          onSave={async (edit) => {
            await editMany(
              bulkEditable.map(({ id }) => id),
              edit
            );
            setSelection((current) =>
              current.month === monthKey
                ? { month: monthKey, ids: new Set() }
                : current
            );
          }}
        />
      )}
      {editingTransaction && (
        <TransactionEditor
          key={`${monthKey}:${editingTransaction.id}`}
          transaction={editingTransaction}
          monthTransactions={transactions}
          categoryOptions={categoryOptions}
          accounts={accounts}
          tags={tags}
          recurringItems={recurringItems}
          recurringItemsLoading={recurringItemsLoading}
          recurringItemsError={recurringItemsError}
          onRefreshRecurringItems={refreshRecurringItems}
          isDemo={isDemo}
          payeeSuggestions={payeeSuggestions}
          saving={savingIds.has(editingTransaction.id)}
          error={errors.get(editingTransaction.id)}
          onClose={() => setEditing(null)}
          onReview={(reviewed) => {
            const id = editingTransaction.id;
            void update(id, {
              status: reviewed ? "reviewed" : "unreviewed",
            }).then((saved) => {
              if (!saved || !reviewed) return;
              setSelection((current) => {
                if (current.month !== monthKey || !current.ids.has(id))
                  return current;
                const ids = new Set(current.ids);
                ids.delete(id);
                return { month: monthKey, ids };
              });
            });
          }}
          onSave={(patch) => update(editingTransaction.id, patch)}
          onDelete={async () => {
            const deleted = await remove(editingTransaction.id);
            if (deleted) setSelected(editingTransaction.id, false);
            return deleted;
          }}
          onSplit={() => {
            setStructure({ type: "split", transaction: editingTransaction });
            setEditing(null);
          }}
          onUngroup={async () => {
            await ungroupTransaction(editingTransaction.id);
            await refresh().catch(() => undefined);
          }}
        />
      )}
      {structure?.type === "split" && (
        <SplitEditor
          key={`split-${structure.transaction.id}`}
          transaction={structure.transaction}
          categories={categoryOptions}
          tags={tags}
          recurringItems={recurringItems}
          isDemo={isDemo}
          onClose={() => setStructure(null)}
          onCommitted={refresh}
        />
      )}
      {structure?.type === "group-create" && (
        <GroupEditor
          key={`group-create-${structure.transactions.map((tx) => tx.id).join("-")}`}
          transactions={structure.transactions}
          categories={categoryOptions}
          onClose={() => setStructure(null)}
          onCommitted={async () => {
            try {
              await refresh();
            } finally {
              setSelection({ month: monthKey, ids: new Set() });
            }
          }}
        />
      )}
    </div>
  );
}

export default function TransactionsPageWrapper() {
  return (
    <Suspense
      fallback={
        <div>
          <PageHeader title="Transactions" />
          <TransactionListLoading />
        </div>
      }
    >
      <TransactionsPage />
    </Suspense>
  );
}
