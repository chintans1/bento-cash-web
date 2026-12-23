"use client";

import {
  createContext,
  useContext,
  type ComponentProps,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
import { Badge } from "@/components/ui/badge";
import { CategoryIcon } from "@/lib/lunchmoney/category-icons";
import { format } from "date-fns";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ErrorState } from "@/components/ui/state-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useAppData } from "@/hooks/use-app-data";
import { useMonthNavigation } from "@/hooks/use-month-navigation";
import {
  getRecurringItems,
  getRecurringTransactions,
} from "@/lib/lunchmoney/client";
import { recurringCalendar } from "@/lib/budget/recurring-calendar";
import { monthKeyOf, MONTH_NAMES } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/format";

type CalendarData = ReturnType<typeof recurringCalendar>;
type Row = CalendarData["rows"][number];

const Schedule = createContext<CalendarData | undefined>(undefined);
const segmenter = new Intl.Segmenter();
function emoji(name: string) {
  if (!/\p{Extended_Pictographic}/u.test(name)) return null;
  for (const { segment } of segmenter.segment(name)) {
    if (/\p{Extended_Pictographic}/u.test(segment)) return segment;
  }
}

function Merchant({ row }: { row: Row }) {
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
      className="inline-grid size-8 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-lg text-foreground shadow-sm ring-1 ring-border"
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

function BillDay(props: ComponentProps<typeof CalendarDayButton>) {
  const data = useContext(Schedule);
  const date = props.day.date;
  const group = data?.days.get(format(date, "yyyy-MM-dd"));
  const row = group?.[0];
  if (!row || !group) return <CalendarDayButton {...props} />;
  const n = date.getDate();
  return (
    <CalendarDayButton
      {...props}
      aria-label={`${format(date, "MMMM d")}, ${group.map((r) => r.payee).join(", ")}`}
    >
      <span className="relative flex">
        <Merchant row={row} />
        {group.length > 1 && (
          <Badge className="absolute -top-1.5 -left-1.5 h-4 px-1 calendar-badge">
            +{group.length - 1}
          </Badge>
        )}
        <Badge
          variant="outline"
          className="absolute -right-1.5 -bottom-1.5 h-4 min-w-4 rounded-md bg-card px-0.5 calendar-badge text-card-foreground shadow-sm"
        >
          {n}
        </Badge>
      </span>
    </CalendarDayButton>
  );
}

function PaymentGroup({
  title,
  rows,
  total,
  currency,
  flagBefore,
}: {
  title: string;
  rows: Row[];
  total: number;
  currency: string;
  flagBefore?: string;
}) {
  const [limit, setLimit] = useState(30);
  if (!rows.length) return null;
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
          {rows.slice(0, limit).map((row) => (
            <li
              key={row.key}
              className="flex items-center gap-3 py-3 last:pb-0"
            >
              <Merchant row={row} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{row.payee}</p>
                <p className="text-xs text-muted-foreground">
                  {format(new Date(row.date + "T12:00:00"), "EEEE, MMM d")}
                </p>
              </div>
              {flagBefore && row.date < flagBefore && (
                <Badge variant="secondary">Unconfirmed</Badge>
              )}
              <span className="font-medium tabular-nums">
                {formatCurrency(row.amount, currency, true)}
              </span>
            </li>
          ))}
        </ul>
        {limit < rows.length && (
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

function Calendar() {
  const nav = useMonthNavigation(true);
  const { year, month } = nav;
  const { primaryCurrency, loading, error, retry } = useAppData();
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
  const [filter, setFilter] = useState<string>();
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
  const data = result?.period === period ? result.data : undefined;
  const selected = filter?.startsWith(period) ? filter : undefined;
  const groups = useMemo(() => {
    const due = { rows: [] as Row[], total: 0 };
    const paid = { rows: [] as Row[], total: 0 };
    const list = selected ? data?.days.get(selected) : data?.rows;
    for (const row of list ?? []) {
      const group = row.paid ? paid : due;
      group.rows.push(row);
      group.total += row.amount;
    }
    return { due, paid };
  }, [data, selected]);
  const first = new Date(year, month - 1, 1);
  const busy = loading || data === undefined;
  const failed = error || data === null;
  function navigate(action: () => void) {
    setFilter(undefined);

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
      <Schedule.Provider value={data ?? undefined}>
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
              <div className="mt-panel border-t pt-panel">
                <div ref={sheet} className="origin-top">
                  <DateGrid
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
              <Skeleton className="h-48 rounded-2xl" />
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
                  {groups.due.rows.length > 0 &&
                    groups.paid.rows.length > 0 && (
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
                        No recurring expenses in {name}.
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
                      currency={primaryCurrency}
                      flagBefore={key === "due" && !past ? today : undefined}
                    />
                  ))}
                </div>
              </>
            )}
          </section>
        </PageSidebarLayout>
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
