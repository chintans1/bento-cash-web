import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "rounded-2xl bg-muted motion-safe:animate-pulse",
        className
      )}
      {...props}
    />
  );
}

export { Skeleton };

export function SkeletonRows({
  label,
  count,
  rowClassName,
  className,
  icon = true,
}: {
  label: string;
  count: number;
  rowClassName: string;
  className?: string;
  icon?: boolean;
}) {
  return (
    <div role="status" aria-label={label} className={className}>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className={cn("flex items-center gap-3", rowClassName)}
        >
          {icon && <Skeleton className="size-8 shrink-0 rounded-full" />}
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-3/5 rounded" />
            <Skeleton className="h-2 w-2/5 rounded" />
          </div>
          <Skeleton className="h-3 w-14 rounded" />
        </div>
      ))}
    </div>
  );
}
