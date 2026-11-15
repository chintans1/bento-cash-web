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
    <details className="group border-t border-bento-hairline">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-sm py-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 text-sm font-medium">{date}</span>
        <span className="text-right text-sm tabular-nums">
          {money(net)} net
        </span>
        {comparison && (
          <span className="text-right text-xs text-bento-subtle tabular-nums">
            {signed(comparison.netDifference)} vs forecast
          </span>
        )}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-bento-subtle group-open:rotate-180"
        />
      </summary>
      {comparison ? (
        <Table aria-label={`${date} paycheck comparison`} className="mb-3">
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
        <p className="pb-3 text-sm text-bento-subtle">
          {money(check.gross)} gross. No regular-pay forecast for this check.
        </p>
      )}
    </details>
  );
}
