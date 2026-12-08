"use client";

import { useEffect } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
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
  className?: string;
}) {
  const atCurrentMonth = isCurrentOrFutureMonth(year, month);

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

      if (event.key === "[") {
        onPrev();
      } else if (event.key === "]" && !atCurrentMonth) {
        onNext();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableShortcuts, onPrev, onNext, atCurrentMonth]);

  return (
    <div className={cn("flex items-center justify-end gap-1", className)}>
      {!atCurrentMonth && (
        <Button variant="ghost" className="h-10" onClick={onToday}>
          This month
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label="Previous month"
        title="Previous month ([)"
        onClick={onPrev}
      >
        <ChevronLeft className="size-4" />
      </Button>
      <span
        aria-live="polite"
        className="min-w-32 text-center text-sm font-medium tabular-nums"
      >
        {MONTH_NAMES[month - 1]} {year}
      </span>
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label="Next month"
        title="Next month (])"
        disabled={atCurrentMonth}
        onClick={onNext}
      >
        <ChevronRight className="size-4" />
      </Button>
      <Loader2
        aria-hidden={!refreshing}
        className={cn(
          "size-3.5 animate-spin text-muted-foreground transition-opacity",
          refreshing ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
}
