"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoryRow } from "./category-row";
import { SkeletonRows } from "@/components/ui/skeleton";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import type { CategoryTotal, MoMDelta } from "@/lib/lunchmoney/analytics";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import type { Transaction } from "@/lib/lunchmoney/client";

export function SpendByCategoryCard({
  transactionsHref,
  categoryTotals,
  momDeltas,
  maxCatSpend,
  categoryMap,
  primaryCurrency,
  transactions,
  loading,
  error,
}: {
  transactionsHref: string;
  categoryTotals: CategoryTotal[];
  momDeltas: Map<number, MoMDelta>;
  maxCatSpend: number;
  categoryMap: Map<number, CategoryInfo>;
  primaryCurrency: string;
  transactions: Transaction[];
  loading: boolean;
  error: string | null;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Top expense categories</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <SkeletonRows
            label="Loading categories"
            count={10}
            className="space-y-1.5"
            rowClassName="h-11"
          />
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : categoryTotals.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No spending this month.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {categoryTotals.map((cat) => (
              <CategoryRow
                key={cat.id}
                transactionsHref={transactionsHref}
                cat={cat}
                color={categoryColor(cat.name)}
                maxSpend={maxCatSpend}
                categoryMap={categoryMap}
                delta={momDeltas.get(cat.id)}
                primaryCurrency={primaryCurrency}
                transactions={transactions}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
