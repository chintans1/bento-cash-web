import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChangeValue } from "@/components/accounts/net-worth-performance-card";
import { formatMonthKey } from "@/lib/date-utils";
import type { PortfolioChart } from "@/lib/lunchmoney/net-worth-history";

export function PortfolioChanges({
  chart,
  primaryCurrency,
}: {
  chart: PortfolioChart;
  primaryCurrency: string;
}) {
  const first = chart.points[0];
  const last = chart.points.at(-1);
  if (!first || !last || first === last) return null;
  const changes = chart.types
    .flatMap(({ id, label, color }) => {
      const start = first.balances[id];
      const end = last.balances[id];
      if (start === undefined || end === undefined) return [];
      const value = end - start;
      return [
        {
          id,
          label,
          color,
          value,
          percent: start ? (value / Math.abs(start)) * 100 : null,
        },
      ];
    })
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  if (!changes.length) return null;
  return (
    <Card size="sm" className="gap-2">
      <CardHeader>
        <CardTitle className="text-sm font-semibold">
          Changes across all investments
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {formatMonthKey(first.month)} – {formatMonthKey(last.month)}
        </p>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border/60">
          {changes.map(({ id, label, color, value, percent }) => (
            <li
              key={id}
              className="flex items-center gap-2 py-panel-row text-xs last:pb-0"
            >
              <span
                className="size-2 shrink-0 rounded-xs bg-(--type-color)"
                style={{ "--type-color": color } as React.CSSProperties}
              />
              <span className="flex-1">{label}</span>
              <ChangeValue
                value={value}
                percent={percent}
                currency={primaryCurrency}
                debt={false}
              />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
