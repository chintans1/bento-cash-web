"use client";

import type { CSSProperties, MouseEventHandler, ReactNode } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarClock, Clock3, Pencil } from "lucide-react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { CategoryIcon } from "@/lib/lunchmoney/category-icons";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import type { salaryCashFlow } from "@/lib/budget";
import { round } from "@/lib/budget/schema";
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
  money,
  isChild,
  forecast,
  openPosted,
  review,
  editBudget,
}: {
  category: SpendingCategory;
  money: (value: number | null) => string;
  isChild?: boolean;
  forecast?: number | null;
  openPosted?: () => void;
  review?: { count: number; open: () => void };
  editBudget?: MouseEventHandler<HTMLButtonElement>;
}) {
  const remaining =
    category.planned === null
      ? null
      : round(category.planned - category.amount - (category.pending ?? 0));
  const forecastOverPlan =
    forecast != null &&
    category.planned !== null &&
    forecast > category.planned;
  const upcoming = category.upcoming > 0 ? money(category.upcoming) : null;
  // The recurring total can still include a pending bill until it posts.
  const available =
    upcoming &&
    !category.pendingBill &&
    remaining !== null &&
    forecast === undefined
      ? money(round(remaining - category.upcoming))
      : null;
  const postedAmount = (
    <>
      {category.pending ? (
        <Clock3
          aria-hidden
          className="mr-1.5 inline-block size-3.5 align-text-bottom text-muted-foreground"
        />
      ) : null}
      {money(category.amount)}
    </>
  );
  const posted = openPosted ? (
    <button
      type="button"
      className="min-h-10 underline decoration-muted-foreground/40 underline-offset-4 hover:decoration-current"
      aria-label={`View ${category.label} transactions, ${money(category.amount)} posted${category.pending ? ", " + money(category.pending) + " pending" : ""}`}
      onClick={openPosted}
    >
      {postedAmount}
    </button>
  ) : (
    <span tabIndex={category.pending ? 0 : undefined}>{postedAmount}</span>
  );
  const isGroup = category.children !== undefined;
  return (
    <TableRow
      className={cn(
        "group/budget-row border-0 focus-within:bg-muted/40 hover:bg-muted/40",
        isGroup && "bg-muted/50 font-semibold hover:bg-muted/50"
      )}
    >
      <TableCell className="min-w-36 py-0 pr-1.5 pl-(--card-spacing) whitespace-normal">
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
          <span className="inline-flex min-h-10 min-w-0 items-center wrap-anywhere">
            {isGroup && <span className="sr-only">Category group: </span>}
            {review ? (
              <button
                type="button"
                className="min-h-10 text-left underline underline-offset-4"
                onClick={review.open}
              >
                Uncategorized ({review.count})
              </button>
            ) : (
              category.label
            )}
          </span>
        </div>
      </TableCell>
      <TableCell className="py-0 pr-2 pl-1.5 text-right text-xs tabular-nums sm:text-sm">
        {editBudget ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(
              "-mr-1.5 gap-1.5 rounded-lg px-1.5 text-xs tabular-nums sm:text-sm",
              category.planned === null && "text-sidebar-primary"
            )}
            aria-label={
              category.planned === null
                ? `Add plan for ${category.label}`
                : `Preview ${category.label} budget, plan ${money(category.planned)}`
            }
            onClick={editBudget}
          >
            <Pencil
              aria-hidden="true"
              strokeWidth={1.5}
              className="hidden size-3 text-muted-foreground transition-opacity group-focus-within/budget-row:opacity-100 group-hover/budget-row:opacity-100 @lg/main:block pointer-fine:opacity-0"
            />
            {category.planned === null ? "Add plan" : money(category.planned)}
          </Button>
        ) : (
          money(category.planned)
        )}
      </TableCell>
      <TableCell className="py-0 pr-2 pl-1.5 text-right text-xs tabular-nums sm:text-sm">
        {upcoming && (
          <Popover>
            <PopoverTrigger
              openOnHover
              aria-label={`${category.label}: Upcoming recurring bills ${upcoming}${available ? ", Available after bills " + available : ""}`}
              className="inline-flex size-7 items-center justify-center rounded-lg align-middle text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted"
            >
              <CalendarClock aria-hidden className="size-4" />
            </PopoverTrigger>
            <PopoverContent
              side="top"
              className="w-fit rounded-xl p-3"
              aria-label={category.label}
            >
              <dl className="space-y-1 [&>div]:gap-5">
                <SummaryLine
                  label="Upcoming recurring bills"
                  value={upcoming}
                />
                {available && (
                  <SummaryLine
                    label="Available after bills"
                    value={available}
                  />
                )}
              </dl>
            </PopoverContent>
          </Popover>
        )}
        {category.pending ? (
          <Tooltip>
            <TooltipTrigger render={posted} />
            <TooltipContent>{money(category.pending)} pending</TooltipContent>
          </Tooltip>
        ) : (
          posted
        )}
      </TableCell>
      <TableCell
        className={cn(
          "py-0 pr-(--card-spacing) text-right text-xs tabular-nums sm:text-sm",
          forecastOverPlan && "text-negative",
          forecast === undefined && [
            !isGroup && "font-medium",
            remaining === null || remaining === 0
              ? "text-muted-foreground"
              : remaining > 0
                ? "text-positive"
                : "text-negative",
          ]
        )}
      >
        {money(forecast === undefined ? remaining : forecast)}
      </TableCell>
    </TableRow>
  );
}
