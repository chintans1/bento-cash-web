import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  ActivitySummary,
  activityRowClass,
} from "@/components/transactions/activity-summary";
import { useAppData } from "@/hooks/use-app-data";
import { cn } from "@/lib/utils";
import { rankedParts, type FlowNode } from "./flow-layout";
import { formatCurrency, formatShortDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

const pageSize = 20;

export function FlowDetails({
  node,
  currency,
  trigger,
  onClose,
  cash,
  invested,
  estimated,
  stubOnly,
  payroll,
}: {
  node: FlowNode;
  currency: string;
  onClose: () => void;
  trigger: HTMLElement | null;
  cash: { income: number; spent: number; transferred: number; taxes: number };
  invested: number;
  estimated: number;
  stubOnly: number;
  payroll?: {
    taxes: number;
    benefits: number;
    matchPerCheck: number;
    matchChecks: number;
  };
}) {
  const [open, setOpen] = useState(true);
  const title = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const { categoryMap } = useAppData();
  const list = useRef<HTMLHeadingElement>(null);
  function changePage(next: number) {
    setPage(next);
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "start" });
  }
  const parts = useMemo(() => rankedParts(node), [node]);
  const rows = useMemo(
    () =>
      (node.parts ?? [node])
        .flatMap((part) =>
          (part.transactions ?? []).map((tx) => ({
            tx,
            source: part.name,
            label:
              categoryMap.get(tx.category_id ?? -1)?.name ?? "Uncategorized",
          }))
        )
        .sort(
          (a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.id - a.tx.id
        ),
    [node, categoryMap]
  );
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? rows.filter(({ tx, label, source }) =>
          [tx.payee, label, source, tx.date]
            .join(" ")
            .toLowerCase()
            .includes(term)
        )
      : rows;
  }, [query, rows]);
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const balance = node.kind === "surplus" || node.kind === "gap";
  const includesPay =
    node.kind === "pay" || parts?.some((row) => row.kind === "pay");
  const isTax = node.kind === "tax";
  const isBenefit = node.kind === "benefit";
  const isMatch = node.kind === "match";
  const payrollWithheld = [
    payroll && payroll.taxes > 0 ? `${money(payroll.taxes)} in taxes` : null,
    payroll && payroll.benefits > 0
      ? `${money(payroll.benefits)} in benefits`
      : null,
    invested > 0 ? `${money(invested)} in payroll investments` : null,
  ].filter(Boolean);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(next) => !next && onClose()}
    >
      <SheetContent
        initialFocus={title}
        finalFocus={() => trigger}
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <SheetHeader className="gap-1 pr-16 pb-4">
          <SheetTitle
            ref={title}
            tabIndex={-1}
            className="wrap-anywhere outline-none"
          >
            {node.name}
          </SheetTitle>
          <SheetDescription className="text-2xl font-semibold text-foreground tabular-nums">
            {money(node.amount)}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-4">
          {balance && (
            <dl className="space-y-2 tabular-nums">
              <div className="flex justify-between">
                <dt>Income received</dt>
                <dd>{money(cash.income)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Net spending</dt>
                <dd>{money(-cash.spent)}</dd>
              </div>
              {cash.taxes !== 0 && (
                <div className="flex justify-between">
                  <dt>Net taxes paid</dt>
                  <dd>{money(-cash.taxes)}</dd>
                </div>
              )}
              {cash.transferred !== 0 && (
                <div className="flex justify-between">
                  <dt>Savings transfers</dt>
                  <dd>{money(-cash.transferred)}</dd>
                </div>
              )}
            </dl>
          )}
          {parts && (
            <dl className="space-y-2 tabular-nums">
              {(expanded ? parts : parts.slice(0, 6)).map((part, i) => (
                <div key={i} className="flex justify-between gap-3">
                  <dt className="wrap-anywhere">{part.name}</dt>
                  <dd className="shrink-0 font-medium">{money(part.amount)}</dd>
                </div>
              ))}
            </dl>
          )}
          {parts && parts.length > 6 && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show less" : `Show all ${parts.length}`}
            </Button>
          )}
          {includesPay && (payrollWithheld.length > 0 || stubOnly > 0) && (
            <p className="text-sm text-muted-foreground">
              {payroll && (payroll.taxes > 0 || payroll.benefits > 0) ? (
                <>
                  Gross pay includes {payrollWithheld.join(", ")} withheld
                  before net deposits.{" "}
                </>
              ) : (
                invested > 0 && (
                  <>
                    This total includes{" "}
                    {estimated === invested ? "an estimated " : ""}
                    {money(invested)} invested directly from paychecks. These
                    contributions don’t appear as separate transactions.{" "}
                    {estimated > 0 && estimated < invested && (
                      <>{money(estimated)} is estimated. </>
                    )}
                  </>
                )
              )}
              {stubOnly > 0 && (
                <>
                  Pay stubs account for {money(stubOnly)} with no matching
                  deposits.
                </>
              )}
            </p>
          )}
          {node.withheld && payroll && (
            <p className="text-sm text-muted-foreground">
              Includes{" "}
              {money(
                node.withheld.tax +
                  node.withheld.benefits +
                  node.withheld.investments
              )}{" "}
              in deductions entered for this source.
            </p>
          )}
          {isMatch && (
            <p className="text-sm text-muted-foreground">
              {!node.manualMatch &&
              payroll &&
              payroll.matchPerCheck > 0 &&
              payroll.matchChecks > 0
                ? `Estimated from your salary plan (${money(payroll.matchPerCheck)} × ${payroll.matchChecks} ${payroll.matchChecks === 1 ? "payday" : "paydays"}). `
                : ""}
              Employer contributions don’t appear as bank transactions or count
              toward employee 401(k) deferral limits.
            </p>
          )}
          {isTax && (
            <p className="text-sm text-muted-foreground">
              Withheld from paychecks before net deposit. See Payroll in the
              report for recorded and estimated amounts.
            </p>
          )}
          {isBenefit && (
            <p className="text-sm text-muted-foreground">
              Deducted from paychecks before net deposit. See Payroll in the
              report for recorded and estimated amounts.
            </p>
          )}
          {!balance &&
            !parts &&
            !includesPay &&
            !isMatch &&
            !isTax &&
            !isBenefit &&
            !rows.length && (
              <p className="text-muted-foreground">
                This contribution comes from payroll. See Payroll in the report
                for recorded and estimated amounts.
              </p>
            )}
          {rows.length > 0 && (
            <>
              <h4 ref={list} tabIndex={-1} className="font-medium outline-none">
                Transactions ({matches.length})
              </h4>
              {rows.length > pageSize && (
                <SearchField
                  label="Search transactions"
                  value={query}
                  onChange={(value) => {
                    setQuery(value);
                    setPage(0);
                  }}
                />
              )}
              <ul className="divide-y divide-border/60 border-t">
                {matches
                  .slice(page * pageSize, (page + 1) * pageSize)
                  .map(({ tx, label }) => (
                    <li key={tx.id}>
                      <Link
                        prefetch={false}
                        href={`/transactions?month=${tx.date.slice(0, 7)}&transaction=${tx.id}`}
                        className={cn(activityRowClass, "interactive-row")}
                      >
                        <ActivitySummary
                          payee={tx.payee || "Unknown payee"}
                          date={formatShortDate(tx.date)}
                          category={label}
                          amount={tx.to_base}
                          currency={currency}
                        />
                      </Link>
                    </li>
                  ))}
              </ul>
              {!matches.length && <p role="status">No matching transactions</p>}
            </>
          )}
        </div>
        {matches.length > pageSize && (
          <div className="flex shrink-0 items-center justify-between border-t px-6 py-3">
            <Button
              variant="outline"
              size="sm"
              disabled={!page}
              onClick={() => changePage(page - 1)}
            >
              Previous
            </Button>
            <span aria-live="polite">
              {page + 1} / {Math.ceil(matches.length / pageSize)}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={(page + 1) * pageSize >= matches.length}
              onClick={() => changePage(page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
