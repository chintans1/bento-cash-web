"use client";

import { useId, useState, type ReactNode, type Ref } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

export function SummaryCard({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn("gap-0 px-(--card-spacing)", className)}>
      {children}
    </Card>
  );
}

export function SummaryAmount({
  label,
  amount,
  primaryCurrency,
  emphasizePositive,
}: {
  label: string;
  amount: number;
  primaryCurrency: string;
  emphasizePositive?: boolean;
}) {
  return (
    <div>
      <h3 className="text-sm text-muted-foreground">{label}</h3>
      <p
        className={cn(
          "mt-2 font-heading text-4xl font-semibold tracking-tight wrap-anywhere tabular-nums",
          amount < 0 && "text-negative",
          emphasizePositive && amount > 0 && "text-positive"
        )}
      >
        {formatCurrency(amount, primaryCurrency, true)}
      </p>
    </div>
  );
}

export function SummaryTotals({
  first,
  second,
  primaryCurrency,
  footer,
}: {
  first: { label: string; amount: number };
  second: { label: string; amount: number };
  primaryCurrency: string;
  footer?: ReactNode;
}) {
  return (
    <div className="mt-panel border-b border-border pb-panel">
      <dl className="grid grid-cols-2 gap-4">
        {[first, second].map(({ label, amount }, index) => (
          <div
            key={label}
            className={cn(
              "min-w-0",
              index === 1 && "border-l border-border pl-4"
            )}
          >
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1.5 text-base font-medium wrap-anywhere tabular-nums">
              {formatCurrency(amount, primaryCurrency, true)}
            </dd>
          </div>
        ))}
      </dl>
      {footer}
    </div>
  );
}

/** Keep supporting detail expanded in the sidebar and optional above a list. */
export function SummaryDetails({
  label,
  children,
  className,
  ref,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}) {
  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={() => setExpanded(!expanded)}
        className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg text-left text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @page-sidebar/main:hidden"
      >
        {label}
        <ChevronDown
          aria-hidden
          className={cn("size-4", expanded && "rotate-180")}
        />
      </button>
      <div
        id={detailsId}
        ref={ref}
        className={cn(
          className,
          !expanded && "hidden @page-sidebar/main:block"
        )}
      >
        {children}
      </div>
    </>
  );
}
