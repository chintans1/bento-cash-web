import { ChevronDown } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, formatShortDate } from "@/lib/format";
import {
  paycheckNet,
  type RecordedPaycheck,
  type salaryCashFlow,
} from "@/lib/salary-cash-flow";

export function PaycheckComparison({
  check,
  comparison,
  currency,
}: {
  check: RecordedPaycheck;
  comparison: ReturnType<typeof salaryCashFlow>["paycheckComparisons"][number];
  currency: string;
}) {
  const money = (amount: number) => formatCurrency(amount, currency, true);
  const net = paycheckNet(check);
  const date = formatShortDate(check.date);

  function signed(amount: number) {
    return `${amount > 0 ? "+" : ""}${money(amount)}`;
  }

  return (
    <details className="group border-b border-bento-hairline/50 last:border-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-(--card-spacing) py-2 transition-colors duration-150 hover:bg-bento-raised/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring/40 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 text-sm font-medium">{date}</span>
        <span className="text-right text-sm tabular-nums">
          {money(net)} net
        </span>
        {comparison && (
          <span className="text-right text-xs text-bento-subtle tabular-nums">
            {comparison.netDifference === 0
              ? "Matches forecast"
              : `${signed(comparison.netDifference)} vs forecast`}
          </span>
        )}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-bento-subtle transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      {comparison ? (
        <Table
          aria-label={`${date} paycheck comparison`}
          containerClassName="px-(--card-spacing) pb-panel-row"
        >
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="pl-0">
                <span className="sr-only">Paycheck line</span>
              </TableHead>
              <TableHead scope="col" className="px-1 text-right">
                Forecast
              </TableHead>
              <TableHead scope="col" className="px-1 text-right">
                Actual
              </TableHead>
              <TableHead scope="col" className="pr-0 pl-1 text-right">
                Difference
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[
              ...comparison.lines,
              {
                label: "Take-home pay",
                planned: comparison.forecastNet,
                posted: net,
                difference: comparison.netDifference,
              },
            ].map(({ label, planned, posted, difference }) => (
              <TableRow key={label} className="last:font-semibold">
                <TableHead
                  scope="row"
                  className="h-auto py-2 pr-1 pl-0 text-xs whitespace-normal"
                >
                  {label}
                </TableHead>
                <TableCell className="px-1 text-right text-xs tabular-nums">
                  {money(planned)}
                </TableCell>
                <TableCell className="px-1 text-right text-xs tabular-nums">
                  {money(posted)}
                </TableCell>
                <TableCell className="pr-0 pl-1 text-right text-xs tabular-nums">
                  {signed(difference)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="px-(--card-spacing) pb-panel-row text-sm text-bento-subtle">
          {money(check.gross)} gross. No regular-pay forecast for this check.
        </p>
      )}
    </details>
  );
}
