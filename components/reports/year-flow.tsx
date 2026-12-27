import { useCallback, useMemo, useState } from "react";
import { combineGroups, type Flow } from "@/lib/lunchmoney/year-review";
import { Button } from "@/components/ui/button";

import { ChartTooltipFrame } from "@/components/ui/chart";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
import { formatCurrency, formatCompactCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FlowDetails, type FlowNode } from "./flow-details";

const sum = (rows: Flow[]) => rows.reduce((n, r) => n + r.amount, 0);
const incomeColor = "var(--sidebar-primary)";
const muted = "var(--muted-foreground)";

function aggregate(name: string, parts: Flow[], color = muted): FlowNode {
  return { name, amount: sum(parts), color, parts };
}
function limit(rows: Flow[], max: number, label: string): FlowNode[] {
  if (rows.length <= max) return rows;
  return [...rows.slice(0, max - 1), aggregate(label, rows.slice(max - 1))];
}

type Section = { parent?: FlowNode; items: FlowNode[]; collapse?: boolean };
export function YearFlow({
  left,
  right,
  invested,
  payroll,
  grouped,
  currency,
  cash,
  stubOnly,
}: {
  left: Flow[];
  right: Flow[];
  invested: number;
  payroll: Flow[];
  grouped: boolean;
  currency: string;
  cash: { income: number; spent: number; transferred: number };
  stubOnly: number;
}) {
  const [all, setAll] = useState(false);

  const [selection, setSelection] = useState<{
    node: FlowNode;
    trigger: HTMLElement | null;
  }>();
  const pay = left.find((row) => row.kind === "pay");
  const incomes = left.filter((row) => row.kind !== "pay");
  if (pay || invested)
    incomes.unshift({
      ...pay,
      name: "Paychecks",
      kind: "pay",
      amount: (pay?.amount ?? 0) + invested,
      color: incomeColor,
    });
  const savings = [
    ...right.filter((r) => r.kind === "surplus" || r.kind === "transfer"),
    ...payroll,
  ];
  const expenses = right.filter(
    (r) => r.kind !== "surplus" && r.kind !== "transfer"
  );
  const credits = left.filter((r) => r.kind === "refund");
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const sources = all ? incomes : limit(incomes, 5, "Other sources");
  const branches = grouped
    ? combineGroups(expenses)
    : expenses.map((row) => ({ ...row, items: [row] }));
  const sections: Section[] = [];
  if (savings.length)
    sections.push({
      parent: aggregate(
        left.some((r) => r.kind === "gap") ? "Investments" : "Savings",
        savings,
        "var(--positive)"
      ),
      items: savings,
      collapse: !all && savings.length > 1,
    });
  const direct: FlowNode[] = [];
  let remaining = all ? Infinity : 10;
  let shown = 0;
  for (const branch of branches) {
    if (remaining <= 0) break;
    shown++;
    if (grouped && branch.group && branch.group !== "Ungrouped") {
      const color = categoryColor(branch.name);
      const items = limit(
        branch.items,
        all ? Infinity : Math.min(remaining, 5),
        "Other in " + branch.name
      );
      sections.push({
        collapse: !all,
        parent: aggregate(branch.name, branch.items, color),
        items: items.map((row) => ({ ...row, color })),
      });
      remaining -= items.length;
    } else {
      direct.push(branch.items[0]);
      remaining--;
    }
  }
  const hidden = branches.slice(shown);
  if (hidden.length)
    direct.push(
      aggregate(
        "Other spending",
        hidden.flatMap((b) => b.items)
      )
    );
  if (direct.length)
    sections.push({
      parent: grouped
        ? undefined
        : aggregate("Spending", expenses, "var(--series-1)"),
      items: direct,
    });
  const expandable =
    all ||
    sources.length < incomes.length ||
    hidden.length > 0 ||
    sections.some((s) => s.items.some((item) => item.parts));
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
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {credits.length || left.some((r) => r.kind === "gap")
            ? `Total sources ${money(total)} · `
            : ""}
          Select a flow to see details
        </span>
        {(expandable || sections.some((s) => s.collapse)) && (
          <Button
            className={expandable ? undefined : "@[660px]:hidden"}
            size="sm"
            variant="ghost"
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? "Show fewer flows" : "Show all flows"}
          </Button>
        )}
      </div>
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
          cash={cash}
          stubOnly={stubOnly}
        />
      )}
    </div>
  );
}

type Point = {
  node: FlowNode;
  x: number;
  y: number;
  h: number;
  side: "source" | "parent" | "leaf";
  parent?: Point;
};
type Ribbon = { point: Point; path: string };
function layout(
  sources: FlowNode[],
  sections: Section[],
  width: number,
  total: number
) {
  const compact = width < 660;
  const bar = compact ? 6 : 9;
  const hub = Math.round(width * (compact ? 0.36 : 0.27));
  const end =
    width -
    Math.min(compact ? 190 : 220, Math.round(width * (compact ? 0.44 : 0.23)));
  const split = Math.round((hub + end) / 2);
  const leaves = sections.flatMap((s) => s.items);
  const depth = compact ? 190 : Math.max(220, 360 - leaves.length * 9);
  const scale = depth / total;
  const gap = compact ? 44 : 38;
  const points: Point[] = [],
    ribbons: Ribbon[] = [];
  function band(x: number, y: number, x2: number, y2: number, point: Point) {
    const mid = (x + x2) / 2,
      h = point.h;
    ribbons.push({
      point,
      path: `M${x} ${y} C${mid} ${y} ${mid} ${y2} ${x2} ${y2} v${h} C${mid} ${y2 + h} ${mid} ${y + h} ${x} ${y + h}Z`,
    });
  }
  // Space label centers independently of ribbon thickness. Never inflate a small amount.
  function stack(rows: FlowNode[], side: "source" | "leaf") {
    let bottom = 0,
      center = -gap / 2;
    return rows.map((node) => {
      const h = node.amount * scale;
      center = Math.max(center + gap, bottom + Math.max(h / 2 + 4, gap / 2));
      bottom = center + Math.max(h / 2 + 4, gap / 2);
      return {
        node,
        x: side === "source" ? 0 : end,
        y: center - h / 2,
        h,
        side,
      };
    });
  }
  const inputs = stack(sources, "source");
  const outputs = stack(
    compact
      ? sections.flatMap((s) => (s.collapse && s.parent ? [s.parent] : s.items))
      : leaves,
    "leaf"
  );
  const extent = (rows: Point[]) => {
    const last = rows.at(-1);
    return last ? last.y + last.h / 2 + Math.max(gap / 2, last.h / 2 + 4) : 0;
  };
  const height = Math.max(extent(inputs), extent(outputs), depth + 8);
  const pool = (height - depth) / 2;
  let cursor = pool;
  const inputOffset = (height - extent(inputs)) / 2;
  for (const point of inputs) {
    point.y += inputOffset;
    points.push(point);
    band(bar, point.y, hub, cursor, point);
    cursor += point.h;
  }
  cursor = pool;
  const offset = (height - extent(outputs)) / 2;
  outputs.forEach((p) => {
    p.y += offset;
  });
  if (compact) {
    for (const point of outputs) {
      points.push(point);
      band(hub + bar, cursor, end, point.y, point);
      cursor += point.h;
    }
  } else {
    let index = 0;
    for (const section of sections) {
      const children = outputs.slice(index, index + section.items.length);
      index += children.length;
      const first = children[0],
        last = children[children.length - 1];
      let parent: Point | undefined;
      let branch = cursor;
      if (section.parent) {
        const h = section.parent.amount * scale;
        branch = (first.y + last.y + last.h - h) / 2;
        parent = {
          node: section.parent,
          x: split,
          y: branch,
          h,
          side: "parent",
        };
        points.push(parent);
        band(hub + bar, cursor, split, branch, parent);
      }
      for (const child of children) {
        const point = { ...child, parent };
        points.push(point);
        if (parent) band(split + bar, branch, end, child.y, point);
        else {
          band(hub + bar, branch, split, child.y, point);
          band(split, child.y, end, child.y, point);
        }
        branch += child.h;
        cursor += child.h;
      }
    }
  }
  return { points, ribbons, height, hub, depth, bar, pool, compact, split };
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
    const exact = (r: Flow) => formatCurrency(r.amount / 100, currency, true);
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
