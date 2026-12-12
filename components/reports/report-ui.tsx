import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ReportMetric({
  label,
  value,
  note,
  color,
  tone = "default",
}: {
  label: string;
  value: string;
  note?: string;
  color?: string;
  tone?: "default" | "positive" | "negative";
}) {
  return (
    <div className="max-w-64 min-w-0">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {color && (
          <span
            className="size-2 rounded-xs bg-(--swatch)"
            style={{ "--swatch": color } as React.CSSProperties}
          />
        )}
        {label}
      </p>
      <p
        className={cn(
          "mt-1 font-heading text-lg font-semibold wrap-anywhere tabular-nums @2xl/main:text-xl",
          tone === "positive" && "text-positive",
          tone === "negative" && "text-negative"
        )}
      >
        {value}
      </p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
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
