"use client";

import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MONTH_NAMES, isCurrentOrFutureMonth } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

/** Shared prev/next month navigation bar with `[` and `]` keyboard shortcuts. */
export function MonthSelector({
  year,
  month,
  onPrev,
  onNext,
  onToday,
  onSelectMonth,
  refreshing,
  enableShortcuts = true,
  allowFuture = false,
  className,
}: {
  year: number;
  month: number;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onSelectMonth: (next: { year: number; month: number }) => void;
  /** Shows a quiet spinner while the month's data is in flight. */
  refreshing?: boolean;
  /** Enables `[` and `]` keyboard shortcuts when focus is outside inputs. */
  enableShortcuts?: boolean;
  allowFuture?: boolean;
  className?: string;
}) {
  const monthName = MONTH_NAMES[month - 1];
  const atCurrentMonth = isCurrentOrFutureMonth(year, month);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(year);
  const now = new Date();
  const current = year === now.getFullYear() && month === now.getMonth() + 1;
  const disableNext = allowFuture
    ? year === 2100 && month === 12
    : atCurrentMonth;
  const disablePrev = allowFuture && year === 2000 && month === 1;
  useEffect(() => {
    if (!enableShortcuts || open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") ||
        target?.closest('[role="dialog"]')
      ) {
        return;
      }

      if (event.key === "[" && !disablePrev) {
        onPrev();
      } else if (event.key === "]" && !disableNext) {
        onNext();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableShortcuts, open, onPrev, onNext, disableNext, disablePrev]);

  return (
    <div
      className={cn("flex items-center justify-end @lg/main:gap-1", className)}
    >
      {(allowFuture ? !current : !atCurrentMonth) && (
        <Button
          variant="ghost"
          className="h-10 @max-lg/main:w-10 @max-lg/main:px-0"
          title="This month"
          onClick={onToday}
        >
          <CalendarDays aria-hidden className="@lg/main:hidden" />
          <span className="@max-lg/main:sr-only">This month</span>
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label="Previous month"
        title="Previous month ([)"
        disabled={disablePrev}
        onClick={onPrev}
      >
        {refreshing && (
          <Loader2
            aria-hidden
            className="size-4 animate-spin @lg/main:hidden"
          />
        )}
        <ChevronLeft
          className={cn("size-4", refreshing && "@max-lg/main:hidden")}
        />
      </Button>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setViewYear(year);
          setOpen(next);
        }}
      >
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              className="h-10 gap-1 px-1 tabular-nums @lg/main:min-w-32"
            />
          }
          aria-label={`Choose month, ${monthName} ${year}`}
        >
          <span aria-live="polite">
            <span className="@max-lg/main:sr-only">{monthName}</span>
            <span aria-hidden className="@lg/main:hidden">
              {monthName.slice(0, 3)}
            </span>{" "}
            {year}
          </span>
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="max-h-(--available-height) gap-2 overflow-y-auto p-3"
        >
          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="Previous year"
              disabled={viewYear <= (allowFuture ? 2000 : 1)}
              onClick={() => setViewYear(viewYear - 1)}
            >
              <ChevronLeft />
            </Button>
            <PopoverTitle aria-live="polite" className="tabular-nums">
              <span className="sr-only">Choose month in </span>
              {viewYear}
            </PopoverTitle>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="Next year"
              disabled={viewYear >= (allowFuture ? 2100 : now.getFullYear())}
              onClick={() => setViewYear(viewYear + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MONTH_NAMES.map((name, i) => {
              const selected = viewYear === year && i + 1 === month;
              const today =
                viewYear === now.getFullYear() && i === now.getMonth();
              return (
                <Button
                  key={name}
                  className="h-10"
                  variant={selected ? "default" : today ? "outline" : "ghost"}
                  aria-label={`${name} ${viewYear}`}
                  aria-pressed={selected}
                  disabled={
                    !allowFuture &&
                    viewYear === now.getFullYear() &&
                    i > now.getMonth()
                  }
                  onClick={() => {
                    setOpen(false);
                    if (!selected)
                      onSelectMonth({ year: viewYear, month: i + 1 });
                  }}
                >
                  {name.slice(0, 3)}
                </Button>
              );
            })}
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setOpen(false);
              if (!current) onToday();
            }}
          >
            This month
          </Button>
        </PopoverContent>
      </Popover>
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label="Next month"
        title="Next month (])"
        disabled={disableNext}
        onClick={onNext}
      >
        <ChevronRight className="size-4" />
      </Button>
      <Loader2
        aria-hidden={!refreshing}
        className={cn(
          "hidden size-3.5 animate-spin text-muted-foreground transition-opacity @lg/main:block",
          refreshing ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
}
