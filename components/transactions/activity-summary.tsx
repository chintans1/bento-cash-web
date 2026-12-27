import { ChevronRight } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

export const activityRowClass =
  "flex cursor-pointer list-none items-start gap-2.5 rounded-md py-panel-row text-left focus-visible:outline-ring [&::-webkit-details-marker]:hidden";

export function activitySign(amount: number) {
  return amount < 0 ? "+" : amount > 0 ? "−" : "";
}

export function ActivitySummary({
  payee,
  date,
  category,
  amount,
  currency,
  pending,
  warning,
}: {
  payee: string;
  date: string | null;
  category: string;
  amount: number;
  currency: string;
  pending?: boolean;
  warning?: string;
}) {
  return (
    <>
      <div className="min-w-0 flex-1">
        <span className="block font-medium wrap-anywhere">{payee}</span>
        <span className="mt-0.5 block text-xs wrap-anywhere text-muted-foreground">
          {date}, {category}
        </span>
      </div>
      <div className="shrink-0 text-right">
        <span
          className={cn(
            "block font-medium tabular-nums",
            amount < 0 && !pending && "text-positive"
          )}
        >
          {activitySign(amount)}
          {formatCurrency(Math.abs(amount), currency, true)}
        </span>
        {(pending || warning) && (
          <span className="mt-0.5 block text-xs text-warning-foreground">
            {pending ? "Pending" : warning}
          </span>
        )}
      </div>
      <ChevronRight
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-muted-foreground group-open/transaction:rotate-90"
      />
    </>
  );
}
