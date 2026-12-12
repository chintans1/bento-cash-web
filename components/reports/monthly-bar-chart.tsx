"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { MonthlyReport } from "@/lib/lunchmoney/reports";
import { formatCompactCurrency, formatCurrency } from "@/lib/format";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

const config = {
  income: { label: "Income", color: "var(--sidebar-primary)" },
  spend: { label: "Spending", color: "var(--series-1)" },
  previous: { label: "Previous period", color: "var(--muted-foreground)" },
};

export function MonthlyBarChart({
  data,
  previous,
  dataKey,
  currency,
}: {
  data: MonthlyReport[];
  previous: MonthlyReport[];
  dataKey: "both" | "income" | "spend";
  currency: string;
}) {
  const both = dataKey === "both";
  const points = both
    ? data.length === 1
      ? [...previous, ...data]
      : data
    : data.map((m, i) => ({
        ...m,
        previous: previous[i][dataKey],
        previousLabel: previous[i].label,
      }));
  const keys = both
    ? (["income", "spend"] as const)
    : ([dataKey, "previous"] as const);
  return (
    <div className="space-y-3">
      {!both && (
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          {keys.map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span
                className="size-2 rounded-xs bg-(--swatch) data-[previous=true]:opacity-45"
                style={
                  {
                    "--swatch": config[k].color,
                  } as React.CSSProperties
                }
                data-previous={k === "previous"}
              />
              {config[k].label}
            </span>
          ))}
        </div>
      )}
      <ChartContainer
        config={config}
        className="aspect-auto h-56 w-full sm:h-64"
        initialDimension={{ width: 900, height: 256 }}
      >
        <BarChart
          data={points}
          barGap={3}
          barCategoryGap="22%"
          margin={{ left: 0, right: 6, top: 6 }}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            minTickGap={16}
            tickMargin={10}
            tickFormatter={(v: string) => v.split(" ")[0]}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tickMargin={8}
            width="auto"
            tickFormatter={(v: number) => formatCompactCurrency(v, currency)}
          />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={
              <ChartTooltipContent
                formatter={(v, name, item) => {
                  return (
                    <div className="flex w-full justify-between gap-5">
                      <span>
                        {name === "previous"
                          ? item.payload.previousLabel
                          : config[name as keyof typeof config].label}
                      </span>
                      <strong className="tabular-nums">
                        {formatCurrency(Number(v), currency, true)}
                      </strong>
                    </div>
                  );
                }}
              />
            }
          />
          {keys.map((k) => (
            <Bar
              key={k}
              isAnimationActive={false}
              dataKey={k}
              fill={config[k].color}
              fillOpacity={k === "previous" ? 0.45 : 1}
              radius={[4, 4, 0, 0]}
              maxBarSize={54}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </div>
  );
}
