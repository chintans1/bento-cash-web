import { useId, useState } from "react";
import { combineGroups, type Flow } from "@/lib/lunchmoney/year-review";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";

const sum = (rows: Flow[]) => rows.reduce((n, r) => n + r.amount, 0);
const blue = "#00a3c2",
  green = "#3ca552",
  amber = "#e6973f";
const colors = [
  "#ffbf12",
  "#d73c92",
  "#4364dc",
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
  grouped,
  currency,
}: {
  left: Flow[];
  right: Flow[];
  invested: number;
  payroll: Flow[];
  grouped: boolean;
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
  const branches = grouped
    ? combineGroups(expenses)
    : expenses.map((row) => ({ ...row, items: [row] }));
  const visible = all ? branches : branches.slice(0, 9);
  const sections: Section[] = [];
  if (savings.length)
    sections.push({
      name: left.some((r) => r.kind === "gap") ? "Investments" : "Savings",
      color: green,
      amount: sum(savings),
      items: savings.map((r) => ({ ...r, color: green })),
    });
  const direct: Flow[] = [];
  for (const [i, branch] of visible.entries()) {
    const color = branch.kind ? branch.color : colors[i % colors.length];
    if (grouped && branch.group && branch.group !== "Ungrouped") {
      const items = all
        ? branch.items
        : limit(branch.items, 5, "Other in " + branch.name);
      sections.push({
        ...branch,
        color,
        items: items.map((row) => ({ ...row, color })),
      });
    } else direct.push({ ...branch, color });
  }
  if (visible.length < branches.length)
    direct.push({
      name: "Other spending",
      kind: "other",
      color: "#8994ae",
      amount: sum(branches.slice(visible.length)),
    });
  if (direct.length)
    sections.push({
      name: sections.some((s) => s.group)
        ? "Standalone categories"
        : "Spending",
      amount: sum(direct),
      color: amber,
      items: direct,
      standalone: grouped,
    });
  const expandable =
    branches.length > 9 ||
    incomes.length > 5 ||
    branches.some((r) => r.items.length > 5);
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
        <Diagram
          {...props}
          sections={sections.map((section) =>
            section.group ? { ...section, items: [section] } : section
          )}
          compact
        />
      </div>
      {expandable && (
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show less" : "Show all flows"}
        </Button>
      )}
      {credits.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            Spending {money(sum(expenses))} − excess refunds{" "}
            {money(sum(credits))} = {money(sum(expenses) - sum(credits))} net
          </summary>
          <p className="my-2 text-muted-foreground">
            Refunds above purchases, by category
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

type Section = Flow & { items: Flow[]; standalone?: boolean };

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
  const money = (n: number) =>
    formatCurrency(n / 100, currency, !compact || n < 10000);
  const width = compact ? 390 : 1000,
    bar = compact ? 6 : 10;
  const hub = compact ? 190 : 220,
    split = compact ? 190 : 710,
    end = width - bar;
  const depth = compact ? 175 : 420;
  const scale = depth / total;
  const span = (r: Flow) => Math.max(compact ? 48 : 52, r.amount * scale + 12);
  const space = (rows: Flow[]) => rows.reduce((s, r) => s + span(r), 0);
  const leaves = sections.flatMap((s) => s.items);
  const height = Math.max(space(sources), space(leaves));
  const pool = 6;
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
    const alignEnd = x === end || (!compact && x === split);
    const tx = alignEnd ? x - 10 : x + bar + 10;
    const max = compact ? 20 : 22;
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
            textAnchor={alignEnd ? "end" : "start"}
            fill="currentColor"
            fontSize={compact ? 14 : 15}
          >
            {r.kind === "other" ? "+ " : ""}
            {r.name.length > max ? r.name.slice(0, max - 1) + "…" : r.name}
            <tspan
              x={tx}
              dy={compact ? 17 : 21}
              fontSize={compact ? 15 : 16}
              fontWeight="650"
            >
              {money(r.amount)}
            </tspan>
            {x !== hub && (
              <tspan dx={6} fontSize={compact ? 12 : 14}>
                ({percent})
              </tspan>
            )}
          </text>
        )}
      </g>
    );
  }
  let top = 0,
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
  const junction = compact ? hub : 425;
  if (!compact) {
    band(hub, pool, junction, pool, total, blue, green);
    node(
      junction,
      pool,
      { name: "Income allocation", amount: total, color: green },
      true
    );
  }
  top = 0;
  cursor = pool;
  for (const section of sections) {
    const h = section.amount * scale;
    const viaGroup = !compact && !section.standalone;
    let branch = viaGroup ? top + (space(section.items) - h) / 2 : cursor;
    if (viaGroup) {
      band(
        junction,
        cursor,
        split,
        branch,
        section.amount,
        green,
        section.color
      );
      node(split, branch, section);
    }
    for (const row of section.items) {
      const size = row.amount * scale,
        y = top + (span(row) - size) / 2;
      // Standalone categories pass the group column at their final height.
      // This keeps their ribbons below the preceding group's children.
      if (!compact && !viaGroup) {
        band(junction, branch, split, y, row.amount, green, row.color);
        band(split - bar, y, end, y, row.amount, row.color, row.color);
      } else
        band(
          viaGroup ? split : junction,
          branch,
          end,
          y,
          row.amount,
          viaGroup ? section.color : blue,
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
      className={
        compact
          ? "mx-auto w-full max-w-md tabular-nums"
          : "mx-auto w-full max-w-6xl tabular-nums"
      }
      viewBox={`0 0 ${width} ${height}`}
    >
      {links}
      <g>{nodes}</g>
    </svg>
  );
}
