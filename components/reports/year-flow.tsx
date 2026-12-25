import { useId, useState } from "react";
import type { Flow } from "@/lib/lunchmoney/year-review";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";

const sum = (rows: Flow[]) => rows.reduce((n, r) => n + r.amount, 0);
const blue = "#149ab6",
  green = "#29a573",
  amber = "#e6973f";
const colors = [
  "#ecae32",
  "#dc698a",
  "#637cde",
  "#39a9ab",
  "#a474cd",
  "#d97756",
];
function limit(rows: Flow[], max: number, label: string): Flow[] {
  if (rows.length <= max) return rows;
  return [
    ...rows.slice(0, max - 1),
    {
      kind: "other",
      name: label,
      amount: sum(rows.slice(max - 1)),
      color: "#8595a9",
    },
  ];
}

export function YearFlow({
  left,
  right,
  invested,
  payroll,
  currency,
}: {
  left: Flow[];
  right: Flow[];
  invested: number;
  payroll: Flow[];
  currency: string;
}) {
  const [all, setAll] = useState(false);
  const pay = left.find((r) => r.kind === "pay");
  const incomes = left.filter((r) => r.kind !== "pay");
  if (pay || invested)
    incomes.unshift({
      name: "Paychecks",
      amount: (pay?.amount ?? 0) + invested,
      color: blue,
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
  const spent = all ? expenses : limit(expenses, 6, "Other spending");
  const sections = [
    {
      name: left.some((r) => r.kind === "gap") ? "Invested" : "Saved",
      color: green,
      amount: sum(savings),
      items: savings,
    },
    {
      name: credits.length ? "Spending" : "Spent",
      color: amber,
      amount: sum(spent),
      items: spent.map((r, i) => ({
        ...r,
        color:
          r.kind || r.name === "Other spending"
            ? r.color
            : colors[i % colors.length],
      })),
    },
  ].filter((s) => s.amount);
  const props = {
    sources,
    sections,
    expand: () => setAll(true),
    currency,
    extra: left.some((r) => r.kind === "gap" || r.kind === "refund"),
  };
  return (
    <>
      <div className="hidden @3xl/main:block">
        <Diagram {...props} />
      </div>
      <div className="@3xl/main:hidden">
        <Diagram {...props} compact />
      </div>
      {(expenses.length > 6 || incomes.length > 5) && (
        <Button
          size="sm"
          variant="outline"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all
            ? "Collapse breakdown"
            : expenses.length > 6
              ? `Show ${expenses.length - 5} more expenses · ${money(sum(expenses.slice(5)))}`
              : "Show all sources"}
        </Button>
      )}
      {credits.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            Spending {money(sum(expenses))} − excess refunds{" "}
            {money(sum(credits))} = {money(sum(expenses) - sum(credits))} net
          </summary>
          <p className="my-2 text-muted-foreground">
            Refunds reduce each category’s spending. Only the amount above its
            purchases appears on the left.
          </p>
          {credits.map((c, i) => (
            <div key={i} className="flex justify-between">
              <span>{c.name}</span>
              {money(c.amount)}
            </div>
          ))}
        </details>
      )}
    </>
  );
}

type Section = Flow & { items: Flow[] };

function Diagram({
  sources,
  sections,
  currency,
  extra,
  expand,
  compact = false,
}: {
  sources: Flow[];
  sections: Section[];
  currency: string;
  extra: boolean;
  expand: () => void;
  compact?: boolean;
}) {
  const id = useId();
  const total = sum(sources);
  const money = (n: number) => formatCurrency(n / 100, currency, n < 10000);
  const width = compact ? 390 : 1000,
    bar = compact ? 6 : 10;
  const hub = compact ? 190 : 245,
    split = compact ? 190 : 505,
    end = width - bar;
  const depth = compact ? 170 : 310;
  const scale = depth / total;
  const span = (r: Flow) => Math.max(compact ? 46 : 48, r.amount * scale + 12);
  const space = (rows: Flow[]) => rows.reduce((s, r) => s + span(r), 0);
  const leaves = sections.flatMap((s) => s.items);
  const height = Math.max(space(sources), space(leaves));
  const pool = (height - depth) / 2;
  const links: React.ReactNode[] = [],
    nodes: React.ReactNode[] = [];
  function band(
    x: number,
    y: number,
    x2: number,
    y2: number,
    amount: number,
    from: string,
    to: string
  ) {
    const h = amount * scale,
      mid = (x + bar + x2) / 2;
    const key = id + "-flow-" + links.length;
    links.push(
      <g key={key}>
        <linearGradient id={key}>
          <stop stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <path
          fill={`url(#${key})`}
          className="opacity-25 transition-opacity duration-150 hover:opacity-50"
          d={`M${x + bar} ${y} C${mid} ${y} ${mid} ${y2} ${x2} ${y2} v${h} C${mid} ${y2 + h} ${mid} ${y + h} ${x + bar} ${y + h}Z`}
        />
      </g>
    );
  }
  function node(x: number, y: number, r: Flow, hidden = false) {
    const h = r.amount * scale;
    const tx = x === end ? x - 10 : x + bar + 10;
    const max = compact ? 18 : 23;
    const percent = ((100 * r.amount) / total).toFixed(1) + "%";
    nodes.push(
      <g
        key={nodes.length}
        className={r.kind === "other" ? "cursor-pointer underline" : undefined}
        onClick={r.kind === "other" ? expand : undefined}
      >
        {r.kind === "other" && (
          <rect
            x={x === end ? end - 175 : 0}
            y={y + h / 2 - 22}
            width={185}
            height={44}
            fill="transparent"
          />
        )}
        <title>
          {r.name} · {formatCurrency(r.amount / 100, currency, true)} ·{" "}
          {percent}
        </title>
        <rect
          x={x}
          y={y}
          width={bar}
          height={Math.max(1, h)}
          rx={1}
          fill={r.color}
        />
        {!hidden && (
          <text
            x={tx}
            y={y + h / 2 - 4}
            textAnchor={x === end ? "end" : "start"}
            fill="currentColor"
            fontSize={compact ? 13 : 15}
          >
            {r.kind === "other" ? "+ " : ""}
            {r.name.length > max ? r.name.slice(0, max - 1) + "…" : r.name}
            <tspan
              x={tx}
              dy={compact ? 17 : 21}
              fontSize={compact ? 14 : 17}
              fontWeight="650"
            >
              {money(r.amount)}
            </tspan>
            {x !== hub && (
              <tspan dx={6} opacity={0.72} fontSize={compact ? 11 : 13}>
                {percent}
              </tspan>
            )}
          </text>
        )}
      </g>
    );
  }
  let top = (height - space(sources)) / 2,
    cursor = pool;
  for (const source of sources) {
    const h = source.amount * scale,
      y = top + (span(source) - h) / 2;
    band(0, y, hub, cursor, source.amount, source.color, blue);
    node(0, y, source);
    top += span(source);
    cursor += h;
  }
  node(
    hub,
    pool,
    { name: extra ? "Total sources" : "Income", amount: total, color: blue },
    compact
  );
  top = (height - space(leaves)) / 2;
  cursor = pool;
  for (const section of sections) {
    const h = section.amount * scale;
    let branch = compact ? cursor : top + (space(section.items) - h) / 2;
    if (!compact) {
      band(hub, cursor, split, branch, section.amount, blue, section.color);
      node(split, branch, section);
    }
    for (const row of section.items) {
      const size = row.amount * scale,
        y = top + (span(row) - size) / 2;
      band(
        split,
        branch,
        end,
        y,
        row.amount,
        compact ? blue : section.color,
        row.color
      );
      node(end, y, row);
      top += span(row);
      branch += size;
    }
    cursor += h;
  }
  return (
    <svg
      role="img"
      aria-label={[...sources, ...sections, ...leaves]
        .map((r) => r.name + " " + money(r.amount))
        .join(", ")}
      className="mx-auto w-full max-w-5xl tabular-nums"
      viewBox={`0 0 ${width} ${height}`}
    >
      {links}
      <g>{nodes}</g>
    </svg>
  );
}
