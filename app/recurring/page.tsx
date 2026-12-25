"use client";

import {
  createContext,
  useContext,
  type ComponentProps,
  type CSSProperties,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChevronRight, ChevronDown } from "lucide-react";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import {
  frequency,
  activeCosts,
  nextOccurrence,
  reviewItems,
} from "@/lib/budget/recurring-insights";
import { recurringItemName } from "@/lib/lunchmoney/transaction-structure";
import { PaymentDetails } from "./payment-details";
import { CostSummary } from "./cost-summary";
import { Upcoming } from "./upcoming";
import { SearchField } from "@/components/ui/search-field";
import { useConnectionSetting } from "@/hooks/use-connection-setting";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  expenseGroups,
  inferGroup,
  readGroups,
  type ExpenseGroup,
} from "@/lib/budget/recurring-groups";
import { MonthSelector } from "@/components/month-selector";
import {
  PageSidebarLayout,
  PageSidebar,
  PageSidebarHeading,
} from "@/components/ui/page-sidebar-layout";
import { SummaryCard, SummaryAmount } from "@/components/ui/summary-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Calendar as DateGrid,
  CalendarDayButton,
} from "@/components/ui/calendar";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverTitle,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { CategoryIcon } from "@/lib/lunchmoney/category-icons";
import { format, addMonths, isMatch } from "date-fns";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ErrorState } from "@/components/ui/state-card";
import { Skeleton, SkeletonRows } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useDashboardSelection } from "@/hooks/use-dashboard-selection";
import { useMonthNavigation } from "@/hooks/use-month-navigation";
import {
  type RecurringItem,
  getRecurringItems,
  getRecurringTransactions,
} from "@/lib/lunchmoney/client";
import {
  groupPaymentDays,
  recurringCalendar,
  filterCalendar,
} from "@/lib/budget/recurring-calendar";
import { monthKeyOf, MONTH_NAMES } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/format";

type CalendarData = ReturnType<typeof recurringCalendar>;
type Row = CalendarData["rows"][number];

const Schedule = createContext<
  | (CalendarData & { today: string; openPayment: (id: number) => void })
  | undefined
>(undefined);
const segmenter = new Intl.Segmenter();
function emoji(name: string) {
  if (!/\p{Extended_Pictographic}/u.test(name)) return null;
  for (const { segment } of segmenter.segment(name)) {
    if (/\p{Extended_Pictographic}/u.test(segment)) return segment;
  }
}

function Merchant({ row }: { row: Pick<Row, "id" | "payee"> }) {
  const [failed, setFailed] = useState<string>();
  const data = useContext(Schedule);
  const { categoryMap } = useAppData();
  const categoryId = data?.categories.get(row.id);
  const category =
    categoryId == null ? null : categoryMap.get(categoryId)?.name;
  const logo = data?.logos.get(row.id);
  return (
    <span
      aria-hidden
      style={
        {
          "--item-color": categoryColor(category || row.payee),
        } as CSSProperties
      }
      className="inline-grid size-8 shrink-0 place-items-center overflow-hidden rounded-xl bg-item-tint text-lg text-(--item-color) ring-1 ring-border"
    >
      {logo && logo !== failed ? (
        <img
          alt=""
          className="size-full bg-white object-contain"
          src={logo}
          referrerPolicy="no-referrer"
          onError={() => setFailed(logo)}
        />
      ) : (
        (emoji(category ?? "") ??
        emoji(row.payee) ?? (
          <CategoryIcon name={category || row.payee} className="size-4.5" />
        ))
      )}
    </span>
  );
}

const paymentRowClass =
  "relative isolate flex w-full items-center gap-3 rounded-lg py-3 text-left focus-visible:outline-ring before:pointer-events-none before:absolute before:-inset-x-2.5 before:inset-y-1 before:-z-10 before:rounded-xl before:transition-colors hover:before:bg-muted/60 aria-expanded:before:bg-muted/60";

function MerchantStack({ rows }: { rows: Row[] }) {
  return (
    <span
      aria-hidden
      className="relative flex size-8 shrink-0 items-center justify-center"
    >
      {rows.slice(0, 3).map((row, index) => (
        <span
          key={row.key}
          className={cn(
            "absolute flex scale-80 rounded-xl bg-card ring-1 ring-card",
            index === 0
              ? "z-20 -translate-x-1 -rotate-9"
              : index === 1
                ? rows.length > 2
                  ? "z-10"
                  : "translate-x-1 rotate-9"
                : "translate-x-1.5 rotate-9"
          )}
        >
          <Merchant row={row} />
        </span>
      ))}
    </span>
  );
}

function DayPayments({
  rows,
  calendar,
  subscriptions = false,
  unconfirmed = false,
}: {
  rows: Row[];
  calendar?: ComponentProps<typeof CalendarDayButton>;
  subscriptions?: boolean;
  unconfirmed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const schedule = useContext(Schedule);
  const { primaryCurrency } = useAppData();
  const date = new Date(rows[0].date + "T12:00:00");
  const title = format(date, "MMMM d");
  const total = formatCurrency(
    rows.reduce((sum, row) => sum + row.amount, 0),
    primaryCurrency,
    true
  );
  const label = rows.length + (subscriptions ? " subscriptions" : " payments");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {calendar ? (
        <CalendarDayButton
          {...calendar}
          onClick={undefined}
          render={<PopoverTrigger />}
          aria-label={title + ", " + label + ", " + total}
        >
          {open ? (
            <span className="grid size-8 place-items-center rounded-full bg-foreground font-semibold text-background">
              {date.getDate()}
            </span>
          ) : (
            <DayIcon rows={rows} />
          )}
        </CalendarDayButton>
      ) : (
        <PopoverTrigger className={paymentRowClass}>
          <MerchantStack rows={rows} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{label}</span>
            <span className="text-xs text-muted-foreground">
              {format(date, "EEE, MMM d")}
            </span>
          </span>
          {unconfirmed && <Badge variant="secondary">Unconfirmed</Badge>}
          <span className="font-medium">{total}</span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
      )}
      <PopoverContent
        side="top"
        sideOffset={6}
        className="max-h-(--available-height) max-w-(--available-width) gap-1 overflow-y-auto p-3"
      >
        <PopoverTitle className="flex justify-between gap-2 border-b px-1 pb-2 text-sm font-semibold">
          <span>{title}</span>
          <span>{total}</span>
        </PopoverTitle>
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            className="flex min-h-11 w-full items-center gap-2 rounded-xl px-1 text-left hover:bg-muted"
            onClick={() => {
              setOpen(false);
              schedule?.openPayment(row.id);
            }}
          >
            <Merchant row={row} />
            <span className="min-w-0 flex-1 truncate">{row.payee}</span>
            {calendar && (
              <span className="text-xs text-muted-foreground">
                {row.paid
                  ? "Paid"
                  : schedule && row.date < schedule.today
                    ? "Unconfirmed"
                    : "Due"}
              </span>
            )}
            <span>{formatCurrency(row.amount, primaryCurrency, true)}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function BillDay(props: ComponentProps<typeof CalendarDayButton>) {
  const data = useContext(Schedule);
  const date = props.day.date;
  const group = data?.days.get(format(date, "yyyy-MM-dd"));
  const row = group?.[0];
  if (!row || !group) return <CalendarDayButton {...props} />;
  if (group.length > 1) return <DayPayments rows={group} calendar={props} />;
  return (
    <CalendarDayButton
      {...props}
      aria-label={format(date, "MMMM d") + ", " + row.payee}
    >
      <DayIcon rows={group} />
    </CalendarDayButton>
  );
}

function DayIcon({ rows }: { rows: Row[] }) {
  return (
    <span className="relative flex">
      {rows.length > 1 ? (
        <MerchantStack rows={rows} />
      ) : (
        <Merchant row={rows[0]} />
      )}
      <Badge
        variant="outline"
        className="absolute -right-1.5 -bottom-1.5 h-4 min-w-4 rounded-md bg-card px-0.5 calendar-badge text-card-foreground shadow-sm"
      >
        {Number(rows[0].date.slice(-2))}
      </Badge>
    </span>
  );
}

function ReviewSection({
  title,
  items,
  onOpen,
}: {
  title: string;
  items: RecurringItem[];
  onOpen: (id: number) => void;
}) {
  const [limit, setLimit] = useState(10);
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const search = query.trim().toLowerCase();
    return search
      ? items.filter((item) =>
          recurringItemName(item).toLowerCase().includes(search)
        )
      : items;
  }, [items, query]);
  const { primaryCurrency } = useAppData();
  if (!items.length) return null;
  return (
    <details className="group/review">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm py-3 font-medium focus-visible:outline-ring">
        {title}
        <span className="mr-auto text-muted-foreground">({items.length})</span>
        <ChevronDown className="size-4 text-muted-foreground group-open/review:rotate-180" />
      </summary>
      {items.length > 10 && (
        <SearchField
          label={`Search ${title.toLowerCase()}`}
          value={query}
          onChange={(text) => {
            setQuery(text);
            setLimit(10);
          }}
        />
      )}
      {!matches.length && (
        <p className="py-3 text-muted-foreground">No matching payments.</p>
      )}
      <ul className="divide-y">
        {matches.slice(0, limit).map((item) => {
          const c = item.transaction_criteria;
          const payee = recurringItemName(item);
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpen(item.id)}
                className={paymentRowClass}
              >
                <Merchant row={{ id: item.id, payee }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{payee}</span>
                  <span className="text-xs text-muted-foreground">
                    {c.end_date && title === "Ending soon"
                      ? `Ends ${format(new Date(c.end_date + "T12:00:00"), "MMM d")}`
                      : frequency(c)}
                  </span>
                </span>
                <span className="tabular-nums">
                  {formatCurrency(c.to_base, primaryCurrency, true)}
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
            </li>
          );
        })}
      </ul>
      {matches.length > limit && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLimit((n) => n + 10)}
        >
          Show more
        </Button>
      )}
    </details>
  );
}

function PaymentGroup({
  title,
  days,
  total,
  currency,
  flagBefore,
  subscriptions,
  onOpen,
}: {
  title: string;
  days: Row[][];
  total: number;
  currency: string;
  flagBefore?: string;
  subscriptions: boolean;
  onOpen: (id: number) => void;
}) {
  const data = useContext(Schedule);
  const [limit, setLimit] = useState(30);
  if (!days.length) return null;
  return (
    <Card className="gap-0">
      <CardHeader className="flex items-center justify-between gap-3 pb-panel-row">
        <CardTitle>
          <h3>{title}</h3>
        </CardTitle>
        <span className="font-heading text-base font-semibold tabular-nums">
          {formatCurrency(total, currency, true)}
        </span>
      </CardHeader>
      <CardContent>
        <ul className="divide-y border-t">
          {days.slice(0, limit).map((day) => {
            const row = day[0];
            if (day.length > 1)
              return (
                <li key={row.date}>
                  <DayPayments
                    rows={day}
                    subscriptions={subscriptions}
                    unconfirmed={!!flagBefore && row.date < flagBefore}
                  />
                </li>
              );
            return (
              <li key={row.key}>
                <button
                  type="button"
                  className={paymentRowClass}
                  onClick={() => onOpen(row.id)}
                >
                  <Merchant row={row} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {row.payee}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {format(new Date(row.date + "T12:00:00"), "EEE, MMM d")}
                    </span>
                  </span>
                  {flagBefore && row.date < flagBefore && (
                    <Badge variant="secondary">Unconfirmed</Badge>
                  )}
                  <span className="text-right">
                    <span className="block font-medium tabular-nums">
                      {formatCurrency(row.amount, currency, true)}
                    </span>
                    {data && (
                      <span className="text-xs text-muted-foreground">
                        {frequency(data.byId.get(row.id)!.transaction_criteria)}
                      </span>
                    )}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            );
          })}
        </ul>
        {limit < days.length && (
          <Button
            className="mt-panel-row"
            variant="secondary"
            size="sm"
            onClick={() => setLimit((l) => l + 30)}
          >
            Show more
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function ActiveCosts({
  today,
  includes,
}: {
  today: string;
  includes: (item: RecurringItem) => boolean;
}) {
  const {
    recurringItems,
    recurringItemsLoading,
    recurringItemsError,
    loading,
    error,
    primaryCurrency,
    refreshRecurringItems,
  } = useAppData();
  const totals = useMemo(
    () => activeCosts(recurringItems.filter(includes), today),
    [recurringItems, today, includes]
  );
  if (error) return null;
  return (
    <section className="mt-panel border-t pt-panel">
      <h3 className="mb-3 font-medium">Active expenses today</h3>
      {recurringItemsError ? (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void refreshRecurringItems().catch(() => {})}
        >
          Retry cost estimate
        </Button>
      ) : loading || recurringItemsLoading ? (
        <Skeleton className="h-12" />
      ) : (
        <CostSummary {...totals} currency={primaryCurrency} />
      )}
    </section>
  );
}

function Calendar() {
  const nav = useMonthNavigation(true);
  const { year, month } = nav;
  const { primaryCurrency, loading, error, retry, categoryMap, catGroups } =
    useAppData();
  const now = new Date();
  const today = format(now, "yyyy-MM-dd");
  const current = today.slice(0, 7);
  const period = monthKeyOf(year, month);
  const past = period < current;
  const future = period > current;
  const name = MONTH_NAMES[month - 1];
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    period: string;
    data: CalendarData | null;
  }>();
  const [detail, setDetail] = useState<number>();
  const requestedDate = useDashboardSelection("date");
  const [filter, setFilter] = useState<string | undefined>(() =>
    requestedDate?.startsWith(period + "-") &&
    isMatch(requestedDate, "yyyy-MM-dd")
      ? requestedDate
      : undefined
  );
  const [dueFirst, setDueFirst] = useState(true);
  const sheet = useRef<HTMLDivElement>(null);
  const previous = useRef(period);
  useEffect(() => {
    const before = previous.current;
    previous.current = period;
    if (
      before === period ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const flip = sheet.current?.animate(
      [
        {
          transform: `perspective(900px) rotateX(${period > before ? -72 : 72}deg)`,
          opacity: 0.25,
        },
        { transform: "perspective(900px) rotateX(0deg)", opacity: 1 },
      ],
      { duration: 320, easing: "cubic-bezier(0.2,0,0,1)" }
    );
    return () => flip?.cancel();
  }, [period]);
  useEffect(() => {
    let active = true;
    const [y, m] = (future ? current : period).split("-").map(Number);
    const ledger = getRecurringTransactions(y, m);
    Promise.all([
      getRecurringItems({ year, month }),
      future ? ledger.catch(() => null) : ledger,
    ])
      .then(([items, charges]) => {
        if (!active) return;
        if (!future && charges?.has_more) throw new Error("Incomplete month");
        setResult({
          period,
          data: recurringCalendar(
            items,
            charges?.transactions ?? [],
            period,
            today
          ),
        });
      })
      .catch(() => {
        if (active) setResult({ period, data: null });
      });
    return () => {
      active = false;
    };
  }, [period, year, month, attempt, current, today, future]);
  const all = result?.period === period ? result.data : undefined;
  const [view, setView] = useState<ExpenseGroup | "All">("All");
  const settings = useConnectionSetting("recurring_groups", "{}");
  const overrides = useMemo(() => readGroups(settings.value), [settings.value]);
  const autoGroup = useMemo(() => {
    const parents = new Map<number, string>();
    for (const group of catGroups)
      if (group.groupName)
        for (const child of group.items) parents.set(child.id, group.groupName);
    return (item: RecurringItem) => {
      const category =
        item.overrides.category_id ?? all?.categories.get(item.id);
      return inferGroup(
        item,
        categoryMap.get(category ?? -1)?.name,
        parents.get(category ?? -1)
      );
    };
  }, [categoryMap, catGroups, all]);
  const includes = useMemo(
    () => (item: RecurringItem) =>
      view === "All" || (overrides[item.id] ?? autoGroup(item)) === view,
    [view, overrides, autoGroup]
  );
  const data = useMemo(() => {
    if (!all || view === "All") return all;
    return filterCalendar(all, includes);
  }, [all, view, includes]);
  const schedule = useMemo(
    () => (data ? { ...data, today, openPayment: setDetail } : undefined),
    [data, today]
  );
  const selected = filter?.startsWith(period) ? filter : undefined;
  const groups = useMemo(
    () =>
      groupPaymentDays(
        (selected ? data?.days.get(selected) : data?.rows) ?? []
      ),
    [data, selected]
  );
  const first = new Date(year, month - 1, 1);
  const review = useMemo(
    () =>
      all && period === current
        ? reviewItems(all.byId.values(), today, includes)
        : null,
    [all, today, period, current, includes]
  );
  const item = detail == null ? null : all?.byId.get(detail);
  const scheduled =
    item && period === current
      ? all?.rows.find((r) => r.id === item.id && !r.paid && r.date >= today)
          ?.date
      : null;
  const next = item
    ? (scheduled ??
      nextOccurrence(
        item.transaction_criteria,
        period === current && item.status === "reviewed"
          ? format(addMonths(first, 1), "yyyy-MM-dd")
          : today
      ))
    : null;
  const busy = loading || data === undefined;
  const failed = error || data === null;
  function navigate(action: () => void) {
    setFilter(undefined);
    setDetail(undefined);
    action();
  }
  return (
    <div>
      <PageHeader
        title="Recurring"
        actions={
          <MonthSelector
            {...nav}
            allowFuture
            refreshing={nav.pending || (!failed && busy)}
            onPrev={() => navigate(nav.onPrev)}
            onNext={() => navigate(nav.onNext)}
            onToday={() => navigate(nav.onToday)}
          />
        }
      />
      <SegmentedControl<ExpenseGroup | "All">
        label="Recurring expenses"
        className="mb-page-gap"
        options={["All" as const, ...expenseGroups].map((value) => ({
          label: value,
          value,
        }))}
        value={view}
        onChange={(value) => {
          setView(value);
          setFilter(undefined);
        }}
      />
      <Schedule.Provider value={schedule}>
        <PageSidebarLayout>
          <PageSidebar aria-labelledby="recurring-summary">
            <PageSidebarHeading
              id="recurring-summary"
              className="@page-sidebar/main:min-h-8"
            >
              Month summary
            </PageSidebarHeading>
            <SummaryCard>
              {failed ? null : busy ? (
                <Skeleton className="h-16 w-48" />
              ) : (
                <SummaryAmount
                  label={
                    past
                      ? `Paid in ${name}`
                      : future
                        ? `Due in ${name}`
                        : "Remaining this month"
                  }
                  amount={past ? data.paidTotal : data.remaining}
                  primaryCurrency={primaryCurrency}
                />
              )}
              {data && period === current && !loading && (
                <Upcoming
                  key={today}
                  today={today}
                  currency={primaryCurrency}
                  rows={data.due}
                  includes={includes}
                />
              )}
              <div className="mt-panel border-t pt-panel">
                <div ref={sheet} className="origin-top">
                  <DateGrid
                    fixedWeeks
                    mode="single"
                    hideNavigation
                    disableNavigation
                    month={first}
                    weekStartsOn={1}
                    className="w-full bg-transparent p-0"
                    classNames={{
                      root: "w-full",
                      month_caption: "hidden",
                      week: "flex w-full",
                      day: "group/day flex flex-1 items-center justify-center p-0",
                      day_button:
                        "h-12 aspect-auto rounded-xl text-sm disabled:opacity-100 [&>span]:opacity-100",
                      disabled: "",
                      outside: "text-muted-foreground/50",
                      today: "rounded-xl bg-muted font-bold",
                    }}
                    formatters={{ formatWeekdayName: (d) => format(d, "EEE") }}
                    components={{ DayButton: BillDay }}
                    disabled={(d) => !data?.days.has(format(d, "yyyy-MM-dd"))}
                    selected={
                      selected ? new Date(selected + "T12:00:00") : undefined
                    }
                    onSelect={(d) => {
                      setFilter(d ? format(d, "yyyy-MM-dd") : undefined);
                    }}
                  />
                </div>
              </div>
              <ActiveCosts today={today} includes={includes} />
            </SummaryCard>
          </PageSidebar>
          <section className="min-w-0 @page-sidebar/main:col-start-1 @page-sidebar/main:row-start-1">
            {failed ? (
              <ErrorState
                title="Couldn’t load recurring expenses"
                onRetry={() => {
                  if (error) retry();
                  setResult(undefined);
                  setAttempt((a) => a + 1);
                }}
              />
            ) : busy ? (
              <div>
                <Skeleton className="mb-panel-row h-8 w-24 rounded-lg" />
                <SkeletonRows
                  label="Loading payments"
                  count={5}
                  className="rounded-2xl bg-card px-panel py-panel"
                  rowClassName="h-14"
                />
              </div>
            ) : (
              <>
                <div className="mb-panel-row flex min-h-8 items-center gap-2">
                  <h2 className="mr-auto text-sm font-semibold">
                    {selected
                      ? format(new Date(selected + "T12:00:00"), "MMMM d")
                      : "Payments"}
                  </h2>
                  {selected && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setFilter(undefined)}
                    >
                      All dates
                    </Button>
                  )}
                  {groups.due.days.length > 0 &&
                    groups.paid.days.length > 0 && (
                      <Select
                        value={dueFirst ? "first" : "last"}
                        onValueChange={(value) => {
                          if (value) setDueFirst(value === "first");
                        }}
                      >
                        <SelectTrigger
                          size="sm"
                          aria-label="Payment order"
                          className="w-28"
                        >
                          <SelectValue>
                            {() => (dueFirst ? "Due first" : "Due last")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false} align="end">
                          <SelectItem value="first">Due first</SelectItem>
                          <SelectItem value="last">Due last</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                </div>
                <div key={selected ?? period} className="grid gap-page-gap">
                  {!data.rows.length && (
                    <Card>
                      <CardContent className="text-muted-foreground">
                        No{" "}
                        {view === "All"
                          ? "recurring expenses"
                          : view === "Housing"
                            ? "housing payments"
                            : view === "Other"
                              ? "other payments"
                              : "subscriptions"}{" "}
                        in {name}.
                      </CardContent>
                    </Card>
                  )}
                  {(dueFirst
                    ? (["due", "paid"] as const)
                    : (["paid", "due"] as const)
                  ).map((key) => (
                    <PaymentGroup
                      key={key}
                      title={
                        key === "paid" ? "Paid" : past ? "Unconfirmed" : "Due"
                      }
                      {...groups[key]}
                      subscriptions={view === "Subscriptions"}
                      onOpen={setDetail}
                      currency={primaryCurrency}
                      flagBefore={key === "due" && !past ? today : undefined}
                    />
                  ))}
                  {review &&
                    !selected &&
                    review.suggested.length +
                      review.ending.length +
                      review.duplicates.length >
                      0 && (
                      <Card className="gap-0 py-1">
                        <CardContent className="divide-y">
                          <ReviewSection
                            title="Possible duplicates"
                            items={review.duplicates}
                            onOpen={setDetail}
                          />
                          <ReviewSection
                            title="Ending soon"
                            items={review.ending}
                            onOpen={setDetail}
                          />
                          <ReviewSection
                            title="Suggested by Lunch Money"
                            items={review.suggested}
                            onOpen={setDetail}
                          />
                        </CardContent>
                      </Card>
                    )}
                </div>
              </>
            )}
          </section>
        </PageSidebarLayout>
        {item && data && (
          <PaymentDetails
            key={item.id}
            item={item}
            today={today}
            next={next}
            estimated={!scheduled}
            automatic={autoGroup(item)}
            override={overrides[item.id]}
            editable={settings.ready}
            onGroupChange={(value) => {
              const updated = { ...overrides };
              if (value) updated[item.id] = value;
              else delete updated[item.id];
              settings.setValue(JSON.stringify(updated));
              setFilter(undefined);
            }}
            category={categoryMap.get(data.categories.get(item.id) ?? -1)?.name}
            icon={
              <Merchant row={{ id: item.id, payee: recurringItemName(item) }} />
            }
            close={() => setDetail(undefined)}
          />
        )}
      </Schedule.Provider>
    </div>
  );
}

function Workspace() {
  const { hasDataSource, dataScopeKey } = useAuth();
  return hasDataSource ? <Calendar key={dataScopeKey} /> : <ConnectionPrompt />;
}
export default function RecurringPage() {
  return (
    <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
      <Workspace />
    </Suspense>
  );
}
