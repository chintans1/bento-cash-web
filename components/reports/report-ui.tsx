import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ReportMetric({
  label,
  value,
  note,
  tone = "default",
}: {
  label: string;
  value: string;
  note: string;
  tone?: "default" | "positive" | "negative";
}) {
  return (
    <div className="min-w-0 rounded-xl bg-muted p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 font-heading text-xl font-semibold break-words tabular-nums @2xl/main:text-2xl",
          tone === "positive" && "text-positive",
          tone === "negative" && "text-negative"
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

export function EmptyBreakdown({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl bg-muted px-6 py-10 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}
