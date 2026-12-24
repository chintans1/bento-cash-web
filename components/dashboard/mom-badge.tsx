import { cn } from "@/lib/utils";
import type { MoMDelta } from "@/lib/lunchmoney/analytics";

export function MoMBadge({ delta }: { delta: MoMDelta | undefined }) {
  if (!delta || delta.pct === null || Math.round(Math.abs(delta.pct)) === 0)
    return null;
  const pct = delta.pct;
  const isUp = pct > 0;
  const label = `${isUp ? "+" : ""}${pct.toFixed(0)}%`;
  return (
    <span
      title="vs last month"
      className={cn(
        "shrink-0 text-(length:--text-micro) tabular-nums",
        isUp ? "text-negative" : "text-positive"
      )}
    >
      {label}
      <span className="sr-only"> vs last month</span>
    </span>
  );
}
