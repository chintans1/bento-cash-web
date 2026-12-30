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
} from "@/lib/budget";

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

  const largestChange = comparison?.lines.reduce<
    (typeof comparison.lines)[number] | undefined
  >(
    (largest, line) =>
      Math.abs(line.difference) > Math.abs(largest?.difference ?? 0)
        ? line
        : largest,
    undefined
  );

  function signed(amount: number) {
    return `${amount > 0 ? "+" : ""}${money(amount)}`;
  }

  return (
    <details className="group border-b border-border/50 last:border-0">
      <summary className="interactive-row flex min-h-11 cursor-pointer list-none items-center gap-3 px-(--card-spacing) py-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring/40 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 text-sm font-medium">{date}</span>
        <span className="flex flex-col items-end text-right text-sm tabular-nums">
          {money(net)} take-home
          {comparison && (
            <span className="text-right text-xs text-muted-foreground tabular-nums">
              {comparison.netDifference === 0
                ? "Take-home matches forecast"
                : `${money(Math.abs(comparison.netDifference))} ${comparison.netDifference > 0 ? "above" : "below"} forecast`}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      {comparison ? (
        <>
          {largestChange && (
            <p className="px-(--card-spacing) text-sm text-muted-foreground">
              Largest change · {largestChange.label}{" "}
              {money(Math.abs(largestChange.difference))}{" "}
              {largestChange.difference > 0 ? "above" : "below"} forecast.
            </p>
          )}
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
                ...comparison.lines.filter(
                  (line) => line.planned !== 0 || line.posted !== 0
                ),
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
        </>
      ) : (
        <p className="px-(--card-spacing) pb-panel-row text-sm text-muted-foreground">
          {money(check.gross)} gross. No forecast is available for this payday.
        </p>
      )}
    </details>
  );
}
