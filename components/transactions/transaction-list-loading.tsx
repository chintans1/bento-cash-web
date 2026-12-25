import { SkeletonRows } from "@/components/ui/skeleton";

/** Placeholder skeleton list while a month's transactions are loading. */
export function TransactionListLoading() {
  return (
    <SkeletonRows
      label="Loading transactions"
      count={12}
      rowClassName="h-14 @xl/ledger:h-11"
      icon={false}
    />
  );
}
