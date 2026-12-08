"use client";

import type { CSSProperties, MouseEventHandler, ReactNode } from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { CategoryIcon } from "@/lib/lunchmoney/category-icons";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import type { salaryCashFlow } from "@/lib/budget";
import { cn } from "@/lib/utils";

export type BudgetFlowData = ReturnType<typeof salaryCashFlow>;
export type SpendingCategory = BudgetFlowData["spendingCategories"][number];

export function SectionHeading({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-panel-row flex min-h-8 flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {action}
    </div>
  );
}

export function SummaryLine({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-right text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

export function SpendingCategoryRow({
  category,
  monthKey,
  money,
  isChild,
  editBudget,
}: {
  category: SpendingCategory;
  monthKey: string;
  money: (value: number | null) => string;
  isChild?: boolean;
  editBudget?: MouseEventHandler<HTMLButtonElement>;
}) {
  const isGroup = category.children !== undefined;
  return (
    <TableRow
      className={cn(
        "group/budget-row border-0 focus-within:bg-muted/40 hover:bg-muted/40",
        isGroup && "bg-muted/50 font-semibold hover:bg-muted/50"
      )}
    >
      <TableCell className="py-0 pr-1.5 pl-(--card-spacing) whitespace-normal">
        <div className={cn("flex items-center gap-2", isChild && "pl-4")}>
          <span
            aria-hidden="true"
            className="grid size-6 shrink-0 place-items-center rounded-full bg-item-tint text-(--item-color)"
            style={
              {
                "--item-color": categoryColor(category.label),
              } as CSSProperties
            }
          >
            <CategoryIcon name={category.label} className="size-3.5" />
          </span>
          {!isGroup && category.amount > 0 ? (
            <Link
              href={`/transactions?month=${monthKey}&category=${category.id}`}
              className="inline-flex min-h-10 min-w-0 items-center rounded-sm font-medium wrap-anywhere hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              {category.label}
            </Link>
          ) : (
            <span className="inline-flex min-h-10 min-w-0 items-center wrap-anywhere">
              {isGroup && <span className="sr-only">Category group: </span>}
              {category.label}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="py-0 pr-2 pl-1.5 text-right text-xs tabular-nums sm:text-sm">
        {editBudget ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-mr-1.5 gap-1.5 rounded-lg px-1.5 text-xs tabular-nums sm:text-sm"
            aria-label={`Preview ${category.label} budget, plan ${money(category.planned)}`}
            onClick={editBudget}
          >
            <Pencil
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-3 text-muted-foreground transition-opacity group-focus-within/budget-row:opacity-100 group-hover/budget-row:opacity-100 pointer-fine:opacity-0"
            />
            {money(category.planned)}
          </Button>
        ) : (
          money(category.planned)
        )}
      </TableCell>
      <TableCell className="py-0 pr-(--card-spacing) pl-1.5 text-right text-xs tabular-nums sm:text-sm">
        {money(category.amount)}
      </TableCell>
    </TableRow>
  );
}
