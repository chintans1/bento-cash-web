import Link from "next/link";
import { formatCurrency, formatShortDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import type { scheduledBills } from "@/lib/budget/scheduled-bills";
import { SkeletonRows } from "@/components/ui/skeleton";

export function UpcomingBillsCard({
  bills,
  primaryCurrency,
  loading,
  error,
}: {
  bills: ReturnType<typeof scheduledBills>;
  primaryCurrency: string;
  loading: boolean;
  error: boolean;
}) {
  const total = bills.reduce((sum, bill) => sum + bill.amount, 0);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-baseline justify-between gap-2">
          <CardTitle className="text-lg">Upcoming bills</CardTitle>
          {!loading && !error && bills.length > 0 && (
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {formatCurrency(total, primaryCurrency, true)} due
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <SkeletonRows
            label="Loading upcoming bills"
            count={3}
            className="space-y-1"
            rowClassName="h-12"
          />
        ) : error ? (
          <p className="text-sm text-muted-foreground">
            Couldn’t load upcoming bills.
          </p>
        ) : bills.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No upcoming bills this month.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {bills.map((bill) => (
              <li key={`${bill.id}:${bill.date}`}>
                <Link
                  prefetch={false}
                  href={`/recurring?month=${bill.date.slice(0, 7)}&date=${bill.date}`}
                  className="interactive-row flex items-center gap-3 rounded-xl px-1 py-1.5 before:inset-y-0 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-item-tint text-xs font-semibold text-item-ink"
                    style={
                      {
                        "--item-color": categoryColor(bill.payee),
                      } as React.CSSProperties
                    }
                    aria-hidden="true"
                  >
                    {bill.payee.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{bill.payee}</p>
                    <p className="text-(length:--text-caption) text-muted-foreground">
                      Due {formatShortDate(bill.date)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs tabular-nums">
                    {formatCurrency(bill.amount, primaryCurrency, true)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
