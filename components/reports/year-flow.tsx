import { useId, useState } from "react";
import type { Flow } from "@/lib/lunchmoney/year-review";
import { Button } from "@/components/ui/button";

type Branch = Flow & { items: Flow[] };
const sum = (rows: Flow[]) => rows.reduce((s, r) => s + r.amount, 0);

function branches(rows: Flow[]) {
  const groups = new Map<string, Branch>();
  const result: Branch[] = [];
  for (const row of rows) {
    const existing = row.group && groups.get(row.group);
    if (existing) {
      existing.items.push(row);
      existing.amount += row.amount;
      continue;
    }
    const branch = { ...row, name: row.group ?? row.name, items: [row] };
    if (row.group) groups.set(row.group, branch);
    result.push(branch);
  }
  return result;
}

function ribbon(x: number, y: number, end: number, to: number, h: number) {
  const mid = (x + end) / 2;
  return `M${x} ${y} C${mid} ${y} ${mid} ${to} ${end} ${to} v${h} C${mid} ${to + h} ${mid} ${y + h} ${x} ${y + h}Z`;
}

export function YearFlow({
  left,
  right,
  invested,
  money,
}: {
  left: Flow[];
  right: Flow[];
  invested: number;
  money: (n: number) => string;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const total = sum(left) + invested;
  const cyan = "var(--color-cyan-600)";
  const payroll = { amount: invested, color: "var(--investment-deferred)" };
  const sources = invested
    ? [{ ...payroll, name: "Direct from pay" }, ...left]
    : left;
  const uses = invested ? [{ ...payroll, name: "Invested" }, ...right] : right;
  const limit = (rows: Flow[]) =>
    expanded || rows.length <= 12
      ? rows
      : [
          ...rows.slice(0, 11),
          {
            name: `Other (${rows.length - 11})`,
            amount: sum(rows.slice(11)),
            color: "#9196ae",
          },
        ];
  const inputs = limit(sources);
  const all = branches(uses);
  const outputs =
    expanded || uses.length <= 12
      ? all
      : all.slice(0, 11).map((branch) => ({
          ...branch,
          items:
            branch.items.length <= 3
              ? branch.items
              : [
                  ...branch.items.slice(0, 2),
                  {
                    name: "Other in " + branch.name,
                    amount: sum(branch.items.slice(2)),
                    color: branch.color,
                  },
                ],
        }));
  if (outputs.length < all.length) {
    const rest = all.slice(outputs.length);
    const other = {
      name: "Other destinations",
      amount: sum(rest),
      color: "#9196ae",
    };
    outputs.push({ ...other, items: [other] });
  }
  const grouped = outputs.some((o) => o.group);
  const scale = 320 / total;
  const span = (r: Flow) => Math.max(54, r.amount * scale + 16);
  const space = (rows: Flow[]) => rows.reduce((s, r) => s + span(r), 0);
  const height = Math.max(
    space(inputs),
    space(outputs.flatMap((o) => o.items))
  );
  const pool = (height - 320) / 2;
  const hub = 260;
  const fork = grouped ? 654 : 990;
  function node(
    x: number,
    y: number,
    row: Flow,
    align: "start" | "end",
    label = true
  ) {
    const h = row.amount * scale;
    const tx = x + (align === "start" ? 20 : -10);
    const cy = y + h / 2;
    const title =
      row.name +
      " · " +
      money(row.amount) +
      " · " +
      ((row.amount / total) * 100).toFixed(1) +
      "%";
    return (
      <g>
        <title>{title}</title>
        <rect x={x} y={y} height={Math.max(h, 1)} width={10} fill={row.color} />
        {label && (
          <text
            x={tx}
            y={cy - 4}
            textAnchor={align}
            fill="currentColor"
            fontSize={15}
          >
            {row.name.length > 24 ? row.name.slice(0, 23) + "…" : row.name}
            <tspan x={tx} dy={20} fontWeight={650}>
              {money(row.amount)}
            </tspan>
            <tspan dx={6} fontSize={13}>
              {((100 * row.amount) / total).toFixed(1)}%
            </tspan>
          </text>
        )}
      </g>
    );
  }
  let inputY = (height - space(inputs)) / 2,
    sourceY = pool;
  const incoming = [];
  for (const [i, r] of inputs.entries()) {
    const h = r.amount * scale,
      y = inputY + (span(r) - h) / 2;
    const d = ribbon(10, y, hub, sourceY, h);
    inputY += span(r);
    sourceY += h;
    incoming.push(
      <g key={i}>
        <path d={d} fill={r.color} opacity={0.24} />
        {node(0, y, r, "start")}
      </g>
    );
  }
  let outY = (height - space(outputs.flatMap((o) => o.items))) / 2,
    start = pool;
  const outgoing = [];
  for (const [i, r] of outputs.entries()) {
    const h = r.amount * scale,
      y = outY + (space(r.items) - h) / 2;
    const d = ribbon(hub + 10, start, fork, y, h);
    start += h;
    let childY = y;
    const children = [];
    for (const [j, child] of r.items.entries()) {
      const size = child.amount * scale;
      const target = outY + (span(child) - size) / 2;
      const path = ribbon(fork + 10, childY, 990, target, size);
      outY += span(child);
      childY += size;
      if (grouped && r.group)
        children.push(
          <g key={j}>
            <path d={path} fill={r.color} opacity={0.26} />
            {node(990, target, child, "end")}
          </g>
        );
    }
    outgoing.push(
      <g
        key={i}
        onMouseEnter={() => setFocus(i)}
        onMouseLeave={() => setFocus(null)}
        className="transition-opacity duration-150"
        opacity={focus === null || focus === i ? 1 : 0.32}
      >
        <linearGradient id={id + i}>
          <stop stopColor={cyan} />
          <stop offset="1" stopColor={r.color} />
        </linearGradient>
        <path
          d={d}
          fill={`url(#${id + i})`}
          opacity={focus === i ? 0.45 : 0.24}
        />
        {children}
        {node(fork, y, r, "end")}
      </g>
    );
  }
  return (
    <>
      <p className="text-xs text-muted-foreground @3xl/main:hidden">
        Scroll across to follow the flow →
      </p>
      <div
        className="overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Yearly money flow"
      >
        <svg
          viewBox={`0 0 1000 ${height + 36}`}
          className="w-full min-w-3xl tabular-nums"
          aria-hidden
        >
          <g
            fill="currentColor"
            opacity={0.65}
            fontSize="12"
            fontWeight="600"
            letterSpacing="1"
          >
            <text y="16">SOURCES</text>
            <text x={hub} y="16">
              TOTAL FLOW
            </text>
            <text x={fork + 10} y="16" textAnchor="end">
              {grouped ? "ALLOCATION" : "DESTINATIONS"}
            </text>
            {grouped && (
              <text x="1000" y="16" textAnchor="end">
                CATEGORIES
              </text>
            )}
          </g>
          <g transform="translate(0 36)">
            {incoming}
            {outgoing}
            {node(
              hub,
              pool,
              { name: "Total flow", amount: total, color: cyan },
              "start",
              false
            )}
            <text
              x={hub + 23}
              y={height / 2}
              fill="currentColor"
              fontSize={17}
              fontWeight={650}
            >
              {money(total)}
            </text>
          </g>
        </svg>
      </div>
      {Math.max(sources.length, uses.length) > 12 && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show fewer" : "Show all flows"}
        </Button>
      )}
      <details>
        <summary className="cursor-pointer text-sm">Full breakdown</summary>
        {[sources, uses].map((rows, i) => (
          <div key={i} className="mt-4">
            <strong>{i ? "Destinations" : "Sources"}</strong>
            {rows.map((r, j) => (
              <div
                key={j}
                className="flex justify-between gap-3 border-b py-2 tabular-nums"
              >
                <span>
                  {r.group && r.group + " / "}
                  {r.name}
                </span>
                <span>
                  {money(r.amount)} · {((r.amount / total) * 100).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        ))}
      </details>
    </>
  );
}
