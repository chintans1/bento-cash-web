import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type StatCardProps = {
  label: string;
  value: string;
  sub?: string;
  loading?: boolean;
  /** Extra classes applied to the value element — use for size and color. */
  valueClassName?: string;
  /** Extra classes applied to the sub element. */
  subClassName?: string;
  onClick?: () => void;
  /** Adds an active ring when true. */
  active?: boolean;
  /** Classes for the active ring, e.g. "ring-2 ring-primary/50". */
  activeClassName?: string;
  className?: string;
};

export function StatCard({
  label,
  value,
  sub,
  loading = false,
  valueClassName,
  subClassName,
  onClick,
  active,
  activeClassName,
  className,
}: StatCardProps) {
  return (
    <Card
      size="sm"
      className={cn(
        "relative gap-0 py-0",
        onClick &&
          "pointer-press cursor-pointer transition-shadow hover:shadow-lg",
        active && activeClassName,
        className
      )}
    >
      {onClick && (
        <button
          type="button"
          onClick={onClick}
          aria-label={`${label}: ${value}`}
          aria-pressed={active}
          className="absolute inset-0 z-10 rounded-inherit"
        />
      )}
      <div className="p-(--card-spacing)">
        <p className="text-(length:--text-caption) font-medium tracking-stat text-muted-foreground uppercase">
          {label}
        </p>
        {loading ? (
          <Skeleton className="mt-1.5 h-8 w-24 rounded-md" />
        ) : (
          <p
            className={cn(
              "mt-1 font-heading text-2xl font-semibold tabular-nums",
              valueClassName
            )}
          >
            {value}
          </p>
        )}
        {!loading && sub && (
          <p
            className={cn(
              "mt-0.5 text-(length:--text-caption) text-muted-foreground",
              subClassName
            )}
          >
            {sub}
          </p>
        )}
      </div>
    </Card>
  );
}
