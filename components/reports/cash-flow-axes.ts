import type { MonthlyReport } from "@/lib/lunchmoney/reports";

type Point = Pick<MonthlyReport, "income" | "spend" | "savingsRate">;

function scale(high: number, low: number, above: number, below: number) {
  const minimum = Math.max(high / above, -low / below, 0.1);
  const unit = 10 ** Math.floor(Math.log10(minimum));
  const step = Math.ceil(minimum / unit) * unit;
  const ticks = Array.from({ length: above + below + 1 }, (_, i) =>
    Number(((i - below) * step).toFixed(2))
  );
  const domain: [number, number] = [ticks[0], ticks[ticks.length - 1]];
  return { domain, ticks: low < 0 ? ticks : ticks.slice(below) };
}

// Match the number of intervals on each side of zero, while allowing
// dollars and percentages to use different increments.
export function cashFlowAxes(points: Point[]) {
  let high = 0,
    low = 0,
    highRate = 0,
    lowRate = 0;
  for (const { income, spend, savingsRate } of points) {
    high = Math.max(high, income, spend);
    low = Math.min(low, income, spend);
    highRate = Math.max(highRate, savingsRate ?? 0);
    lowRate = Math.min(lowRate, savingsRate ?? 0);
  }
  if (low === 0 && lowRate === 0) return null;
  const negativeShare = Math.max(
    -low / (high - low || 1),
    -lowRate / (highRate - lowRate || 1)
  );
  const below = Math.max(1, Math.min(3, Math.round(5 * negativeShare)));
  return {
    money: scale(high, low, 5 - below, below),
    rate: scale(highRate, lowRate, 5 - below, below),
  };
}
