import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder skeleton list while a month's transactions are loading. */
export function TransactionListLoading() {
  return (
    <div role="status" className="flex flex-col gap-2">
      <p className="mb-1 text-sm text-muted-foreground">
        Loading transactions…
      </p>
      {Array.from({ length: 12 }).map((_, i) => (
        <Skeleton key={i} className="h-9 rounded-lg" />
      ))}
    </div>
  );
}
