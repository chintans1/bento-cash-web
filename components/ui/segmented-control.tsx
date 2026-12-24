"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SegmentedControl<T extends string | number>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly { value: T; label: ReactNode; ariaLabel?: string }[];
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const indicator = marker.current;
    const next = indicator?.parentElement ?? null;
    const from = previous.current;
    previous.current = next;
    if (
      !indicator ||
      !next ||
      !from?.isConnected ||
      from === next ||
      from.offsetTop !== next.offsetTop ||
      document.documentElement.dataset.inputModality === "keyboard" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const slide = indicator.animate(
      [
        {
          transform: `translateX(${from.offsetLeft - next.offsetLeft}px)`,
          width: `${from.offsetWidth}px`,
        },
        { transform: "translateX(0)", width: `${next.offsetWidth}px` },
      ],
      { duration: 180, easing: "cubic-bezier(.2,.8,.2,1)" }
    );
    return () => slide.cancel();
  }, [value]);

  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "relative isolate flex w-fit max-w-full rounded-compact-control bg-muted p-(--segment-inset) [--segment-inset:--spacing(0.5)]",
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-label={option.ariaLabel}
          aria-pressed={option.value === value}
          className={cn(
            "relative min-h-7 rounded-[calc(var(--radius-compact-control)-var(--segment-inset))] px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            option.value === value
              ? "text-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {option.value === value && (
            <span
              aria-hidden
              ref={marker}
              className="pointer-events-none absolute inset-y-0 left-0 -z-10 w-full rounded-inherit bg-card shadow-sm"
            />
          )}
          {option.label}
        </button>
      ))}
    </div>
  );
}
