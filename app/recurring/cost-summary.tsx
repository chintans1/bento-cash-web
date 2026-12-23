import { formatCurrency } from "@/lib/format";

export function CostSummary({
  annual,
  monthly,
  currency,
}: {
  annual: number;
  monthly: number;
  currency: string;
}) {
  const money = (value: number) => formatCurrency(value, currency, true);
  return (
    <dl className="grid grid-cols-2 divide-x">
      {(
        [
          ["Monthly average", monthly],
          ["Annualized cost", annual],
        ] as const
      ).map(([label, amount]) => (
        <div key={label} className="min-w-0 first:pr-3 last:pl-4">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 font-heading text-lg font-semibold wrap-anywhere tabular-nums">
            {money(amount)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
