import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";

import { ChartTooltipFrame } from "@/components/ui/chart";
import {
  buildBranches,
  layout,
  incomeColor,
  sum,
  type Point,
  type FlowModel,
  type FlowNode,
  type Section,
} from "./flow-layout";
import { formatCurrency, formatCompactCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FlowDetails } from "./flow-details";

export function YearFlow({
  model,
  currency,
  cash,
  stubOnly,
  estimated,
  payroll,
}: {
  model: FlowModel;
  estimated: number;
  currency: string;
  cash: { income: number; spent: number; transferred: number };
  stubOnly: number;
  payroll?: {
    taxes: number;
    benefits: number;
    matchPerCheck: number;
    matchChecks: number;
  };
}) {
  const [all, setAll] = useState(false);

  const [selection, setSelection] = useState<{
    node: FlowNode;
    trigger: HTMLElement | null;
  }>();
  const { left, invested } = model;
  const credits = left.filter((r) => r.kind === "refund");
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const { sources, sections, expandable, expenses, shortfall } = buildBranches(
    model,
    all
  );
  const total = sum(sources);
  if (!total) return null;
  return (
    <div className="@container space-y-2">
      <Diagram
        sources={sources}
        sections={sections}
        currency={currency}
        total={total}
        onSelect={(node, trigger) => {
          setSelection({ node, trigger });
        }}
      />
      {(expandable || sections.some((s) => s.collapse)) && (
        <Button
          className={cn("ml-auto flex", !expandable && "@[660px]:hidden")}
          size="sm"
          variant="ghost"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer flows" : "Show all flows"}
        </Button>
      )}
      {(credits.length > 0 || shortfall) && (
        <p className="text-xs text-muted-foreground">
          Total sources {money(total)}
        </p>
      )}
      {credits.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            Spending {money(sum(expenses))} − excess refunds{" "}
            {money(sum(credits))} = {money(sum(expenses) - sum(credits))} net
          </summary>
          {credits.map((c, i) => (
            <div key={i} className="flex justify-between">
              <span>{c.name}</span>
              {money(c.amount)}
            </div>
          ))}
        </details>
      )}
      {selection && (
        <FlowDetails
          {...selection}
          onClose={() => setSelection(undefined)}
          currency={currency}
          invested={invested}
          estimated={estimated}
          cash={cash}
          stubOnly={stubOnly}
          payroll={payroll}
        />
      )}
    </div>
  );
}

function Diagram({
  sources,
  sections,
  currency,
  total,
  onSelect,
}: {
  sources: FlowNode[];
  sections: Section[];
  currency: string;
  total: number;
  onSelect: (row: FlowNode, trigger: HTMLElement | null) => void;
}) {
  const [width, setWidth] = useState(0);
  const measure = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width)
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const [active, setActive] = useState<Point>();
  const { points, ribbons, height, hub, depth, bar, pool, compact, split } =
    useMemo(
      () => layout(sources, sections, width, total),
      [sources, sections, width, total]
    );
  const focus = active && points.includes(active) ? active : undefined;
  const related = (p: Point) =>
    !focus || p === focus || focus.parent === p || p.parent === focus;
  const labels = useMemo(() => {
    const share = (n: number) =>
      n / total < 0.01 ? "<1%" : Math.round((n / total) * 100) + "%";
    const exact = (r: FlowNode) =>
      formatCurrency(r.amount / 100, currency, true);
    return points.map((p) => {
      const parent = p.side === "parent";
      const available =
        p.side === "source" ? hub : parent ? split - hub - bar : width - p.x;
      const amount = formatCurrency(
        p.node.amount / 100,
        currency,
        p.node.amount < 100
      );
      const label =
        amount.length * 7 + 54 > available
          ? formatCompactCurrency(p.node.amount / 100, currency)
          : amount;

      return {
        parent,
        available,
        label,
        percent: share(p.node.amount),
        amount: exact(p.node),
      };
    });
  }, [points, total, currency, hub, bar, width, split]);
  const current = focus && labels[points.indexOf(focus)];
  return (
    <div
      ref={measure}
      role="group"
      aria-label="Cash flow"
      className="relative h-(--flow-height) tabular-nums"
      style={{ "--flow-height": height + "px" } as React.CSSProperties}
      onMouseLeave={() => setActive(undefined)}
    >
      {width > 0 && (
        <>
          <svg width="100%" height={height} aria-hidden>
            {ribbons.map(({ point, path }, i) => (
              <path
                key={i}
                d={path}
                fill={point.node.color}
                className="cursor-pointer transition-opacity duration-150 motion-reduce:transition-none"
                opacity={focus ? (related(point) ? 0.44 : 0.12) : 0.25}
                onMouseEnter={() => setActive(point)}
                onMouseLeave={() => setActive(undefined)}
                onClick={() => onSelect(point.node, null)}
              />
            ))}
            <rect
              x={hub}
              y={pool}
              height={depth}
              width={bar}
              fill={incomeColor}
            />
            {points.map((point, i) => (
              <rect
                key={i}
                x={point.x}
                y={point.y}
                height={Math.max(1, point.h)}
                width={bar}
                fill={point.node.color}
                opacity={related(point) ? 1 : 0.3}
                className="cursor-pointer"
                onMouseEnter={() => setActive(point)}
                onMouseLeave={() => setActive(undefined)}
                onClick={() => onSelect(point.node, null)}
              />
            ))}
          </svg>
          {points.map((p, i) => {
            const { parent, available, label, percent, amount } = labels[i];
            return (
              <button
                key={i}
                type="button"
                aria-haspopup="dialog"
                aria-label={`${p.node.name}, ${amount}, ${percent} of total`}
                style={
                  {
                    "--flow-x": (parent ? p.x + bar - available : p.x) + "px",
                    "--flow-y": p.y + p.h / 2 + "px",
                    "--flow-width": available + "px",
                    "--flow-padding": bar + 7 + "px",
                  } as React.CSSProperties
                }
                className={cn(
                  "absolute top-(--flow-y) left-(--flow-x) flex w-(--flow-width) -translate-y-1/2 cursor-pointer flex-col justify-center rounded-sm text-left text-xs leading-4 focus-visible:ring-2 focus-visible:ring-ring",
                  compact ? "h-11" : "h-9.5",
                  parent
                    ? "pr-(--flow-padding) text-right"
                    : "pl-(--flow-padding)"
                )}
                onClick={(e) => onSelect(p.node, e.currentTarget)}
                onFocus={() => setActive(p)}
                onBlur={() => setActive(undefined)}
                onMouseEnter={() => setActive(p)}
                onMouseLeave={() => setActive(undefined)}
              >
                <span
                  className={cn(
                    "block w-full truncate font-medium",
                    focus === p && "underline underline-offset-2"
                  )}
                >
                  {p.node.name}
                </span>
                <span className="block w-full truncate">
                  {label}{" "}
                  <span className="text-muted-foreground">({percent})</span>
                </span>
              </button>
            );
          })}
          {focus && current && (
            <ChartTooltipFrame
              aria-hidden
              className={cn(
                "pointer-events-none absolute z-10 w-max max-w-full wrap-anywhere",
                focus.side === "leaf" ? "right-0" : "left-(--tip-x)",
                focus.y + focus.h / 2 > height / 2
                  ? "bottom-(--tip-y)"
                  : "top-(--tip-y)"
              )}
              style={
                {
                  "--tip-x": (focus.side === "parent" ? hub + bar : 0) + "px",
                  "--tip-y":
                    Math.min(
                      focus.y + focus.h / 2,
                      height - focus.y - focus.h / 2
                    ) +
                    24 +
                    "px",
                } as React.CSSProperties
              }
            >
              <div className="font-medium">{focus.node.name}</div>
              {current.amount} · {current.percent} of total
            </ChartTooltipFrame>
          )}
        </>
      )}
    </div>
  );
}
