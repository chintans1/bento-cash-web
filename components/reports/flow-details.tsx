import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { Flow } from "@/lib/lunchmoney/year-review";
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

export type FlowNode = Flow & { parts?: Flow[] };

const pageSize = 20;

export function FlowDetails({
  node,
  currency,
  trigger,
  onClose,
  cash,
  invested,
  stubOnly,
}: {
  node: FlowNode;
  currency: string;
  onClose: () => void;
  trigger: HTMLElement | null;
  cash: { income: number; spent: number; transferred: number };
  invested: number;
  stubOnly: number;
}) {
  const [open, setOpen] = useState(true);
  const title = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const parts = node.parts;
  const rows = useMemo(
    () =>
      (node.parts ?? [node])
        .flatMap((part) =>
          (part.transactions ?? []).map((tx) => ({ tx, label: part.name }))
        )
        .sort(
          (a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.id - a.tx.id
        ),
    [node]
  );
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? rows.filter(({ tx, label }) =>
          [tx.payee, label, tx.date].join(" ").toLowerCase().includes(term)
        )
      : rows;
  }, [query, rows]);
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const balance = node.kind === "surplus" || node.kind === "gap";
  const includesPay =
    node.kind === "pay" || parts?.some((row) => row.kind === "pay");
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
        <div className="space-y-4 overflow-y-auto px-6 pb-6">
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
              {cash.transferred > 0 && (
                <div className="flex justify-between">
                  <dt>Investment transfers</dt>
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
                  <dd>{money(part.amount)}</dd>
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
          {includesPay && (invested > 0 || stubOnly > 0) && (
            <p className="text-sm text-muted-foreground">
              Includes{" "}
              {[
                invested > 0 && money(invested) + " in payroll investments",
                stubOnly > 0 &&
                  money(stubOnly) + " from pay stubs without deposits",
              ]
                .filter(Boolean)
                .join(" and ")}{" "}
              outside the ledger.
            </p>
          )}
          {!balance && !parts && !includesPay && !rows.length && (
            <p className="text-muted-foreground">
              This contribution comes from payroll. See Investments in the
              report for recorded and estimated amounts.
            </p>
          )}
          {rows.length > 0 && (
            <>
              <h4 className="font-medium">Transactions ({rows.length})</h4>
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
              {matches.length > pageSize && (
                <div className="flex items-center justify-between">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!page}
                    onClick={() => setPage(page - 1)}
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
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
              <ul className="divide-y border-y">
                {matches
                  .slice(page * pageSize, (page + 1) * pageSize)
                  .map(({ tx, label }) => (
                    <li key={tx.id}>
                      <Link
                        prefetch={false}
                        href={`/transactions?month=${tx.date.slice(0, 7)}&transaction=${tx.id}`}
                        className="interactive-row flex items-center gap-2 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">
                            {tx.payee || label}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {formatShortDate(tx.date)}
                            {parts && " · " + label}
                          </p>
                        </div>
                        <span className="tabular-nums">
                          {formatCurrency(-tx.to_base, currency, true)}
                        </span>
                        <ChevronRight
                          aria-hidden
                          className="size-4 text-muted-foreground"
                        />
                      </Link>
                    </li>
                  ))}
              </ul>
              {!matches.length && <p role="status">No matching transactions</p>}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
