"use client";

import { useEffect } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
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
  /** Shows a quiet spinner while the month's data is in flight. */
  refreshing?: boolean;
  /** Enables `[` and `]` keyboard shortcuts when focus is outside inputs. */
  enableShortcuts?: boolean;
  allowFuture?: boolean;
  className?: string;
}) {
  const monthName = MONTH_NAMES[month - 1];
  const atCurrentMonth = isCurrentOrFutureMonth(year, month);

  const now = new Date();
  const current = year === now.getFullYear() && month === now.getMonth() + 1;
  const disableNext = allowFuture
    ? year === 2100 && month === 12
    : atCurrentMonth;
  const disablePrev = allowFuture && year === 2000 && month === 1;
  useEffect(() => {
    if (!enableShortcuts) return;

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
  }, [enableShortcuts, onPrev, onNext, disableNext, disablePrev]);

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
      <span
        aria-live="polite"
        className="min-w-18 text-center text-sm font-medium whitespace-nowrap tabular-nums @lg/main:min-w-32"
      >
        <span className="@max-lg/main:sr-only">{monthName}</span>
        <span aria-hidden className="@lg/main:hidden">
          {monthName.slice(0, 3)}
        </span>{" "}
        {year}
      </span>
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
