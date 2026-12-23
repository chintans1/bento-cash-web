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
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Calendar as DateGrid,
  CalendarDayButton,
} from "@/components/ui/calendar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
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
        <span className={n % 2 ? "rotate-6" : "-rotate-6"}>
          <Merchant row={row} />
        </span>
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
  const [sort, setSort] = useState("due");
  const [limit, setLimit] = useState(30);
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
  const rows = useMemo(() => {
    const list = (selected ? data?.days.get(selected) : data?.rows) ?? [];
    if (sort === "amount") return [...list].sort((a, b) => b.amount - a.amount);
    if (sort === "due")
      return [...list].sort((a, b) => Number(a.paid) - Number(b.paid));
    return list;
  }, [data, selected, sort]);
  const first = new Date(year, month - 1, 1);
  const money = (amount: number) =>
    formatCurrency(amount, primaryCurrency, true);
  const busy = loading || data === undefined;
  const failed = error || data === null;
  function navigate(action: () => void) {
    setFilter(undefined);
    setLimit(30);
    action();
  }
  return (
    <div>
      <PageHeader title="Recurring" />
      <Schedule.Provider value={data ?? undefined}>
        <div className="mx-auto max-w-md lg:grid lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-12">
          <div>
            <div
              className="mb-9 grid min-h-24 place-content-center gap-2 text-center"
              aria-live="polite"
            >
              {failed ? null : busy ? (
                <Skeleton className="h-16 w-48" />
              ) : (
                <>
                  <p className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
                    {money(past ? data.paidTotal : data.remaining)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {past
                      ? `Paid in ${name} · ${money(data.remaining)} unconfirmed`
                      : future
                        ? `Due in ${name}`
                        : "Remaining this month"}
                  </p>
                </>
              )}
            </div>
            <Card className="relative gap-0 overflow-visible rounded-3xl px-2 pt-4 pb-5 calendar-stack sm:px-4">
              <div
                aria-hidden
                className="absolute inset-x-6 -top-2.5 flex justify-between"
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <span
                    key={i}
                    className="h-5 w-1.5 rounded-full bg-linear-to-r from-ring via-white to-muted-foreground shadow-sm"
                  />
                ))}
              </div>
              <div className="mb-2 flex items-center px-1">
                <h2
                  aria-live="polite"
                  className="mr-auto text-lg font-semibold"
                >
                  {name}{" "}
                  <span className="font-normal text-muted-foreground">
                    {year}
                  </span>
                </h2>
                {period !== current && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate(nav.onToday)}
                  >
                    Today
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label="Previous month"
                  disabled={nav.pending || period === "2000-01"}
                  onClick={() => navigate(nav.onPrev)}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label="Next month"
                  disabled={nav.pending || period === "2100-12"}
                  onClick={() => navigate(nav.onNext)}
                >
                  <ChevronRight />
                </Button>
              </div>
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
                      "h-12 aspect-auto rounded-xl text-sm disabled:opacity-100 [&>span]:opacity-100 sm:h-14",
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
                    setLimit(30);
                  }}
                />
              </div>
            </Card>
          </div>
          <section className="mt-10 lg:mt-4">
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
              <Skeleton className="h-48 rounded-3xl" />
            ) : (
              <>
                <div className="mb-3 flex items-center gap-2">
                  <h2 className="mr-auto text-lg font-semibold">
                    {selected
                      ? format(new Date(selected + "T12:00:00"), "MMM d")
                      : past
                        ? "Payment history"
                        : future
                          ? "Upcoming"
                          : "This month"}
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
                  <Select
                    value={sort}
                    onValueChange={(value) => {
                      if (value) setSort(value);
                    }}
                  >
                    <SelectTrigger
                      size="sm"
                      aria-label="Sort recurring expenses"
                      className="rounded-full bg-muted"
                    >
                      <SelectValue>
                        {() =>
                          sort === "amount"
                            ? "By amount"
                            : sort === "due"
                              ? "Due first"
                              : "By date"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="due">Due first</SelectItem>
                      <SelectItem value="date">By date</SelectItem>
                      <SelectItem value="amount">By amount</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {!rows.length && (
                  <p className="text-sm text-muted-foreground">
                    No recurring expenses for {name}.
                  </p>
                )}
                <ul>
                  {rows.slice(0, limit).map((row) => (
                    <li
                      key={row.key}
                      className="flex items-center gap-3 py-2.5"
                    >
                      <Merchant row={row} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {row.payee}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {format(
                            new Date(row.date + "T12:00:00"),
                            "EEEE, MMM d"
                          )}{" "}
                          ·{" "}
                          {row.paid
                            ? "Paid"
                            : past || row.date < today
                              ? "Unconfirmed"
                              : "Due"}
                        </p>
                      </div>
                      <span className="text-sm font-medium tabular-nums">
                        {money(row.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
                {limit < rows.length && (
                  <Button
                    variant="secondary"
                    onClick={() => setLimit((l) => l + 30)}
                  >
                    Show more
                  </Button>
                )}
              </>
            )}
          </section>
        </div>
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
    <Suspense fallback={<Skeleton className="h-48 rounded-3xl" />}>
      <Workspace />
    </Suspense>
  );
}
