import { combineGroups, type Flow } from "@/lib/lunchmoney/year-review";
import { categoryColor } from "@/lib/lunchmoney/category-colors";
export type FlowNode = Flow & { parts?: Flow[] };
export function rankedParts(node: FlowNode) {
  return node.parts?.slice().sort((a, b) => b.amount - a.amount);
}
export const sum = (rows: Flow[]) => rows.reduce((n, r) => n + r.amount, 0);
export const incomeColor = "var(--sidebar-primary)";
const muted = "var(--muted-foreground)";

function aggregate(name: string, parts: Flow[], color = muted): FlowNode {
  return { name, amount: sum(parts), color, parts };
}
function limit(rows: Flow[], max: number, label: string): FlowNode[] {
  if (rows.length <= max) return rows;
  return [...rows.slice(0, max - 1), aggregate(label, rows.slice(max - 1))];
}

export type Section = {
  parent?: FlowNode;
  items: FlowNode[];
  collapse?: boolean;
};

export type FlowModel = {
  left: Flow[];
  right: Flow[];
  payroll: Flow[];
  invested: number;
  grouped: boolean;
};
export function buildBranches(
  { left, right, payroll, invested, grouped }: FlowModel,
  all: boolean
) {
  const pay = left.find((row) => row.kind === "pay");
  const incomes = left.filter((row) => row.kind !== "pay");
  if (pay || invested)
    incomes.unshift({
      ...pay,
      name: pay?.name ?? "Paychecks",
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
  const shortfall = left.some((r) => r.kind === "gap");
  const sources = all ? incomes : limit(incomes, 5, "Other sources");
  const branches = grouped
    ? combineGroups(expenses)
    : expenses.map((row) => ({ ...row, items: [row] }));
  const sections: Section[] = [];
  if (savings.length)
    sections.push({
      parent: aggregate(
        shortfall ? "Investments" : "Savings",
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
  return { sources, sections, expandable, expenses, shortfall };
}
export type Point = {
  node: FlowNode;
  x: number;
  y: number;
  h: number;
  side: "source" | "parent" | "leaf";
  parent?: Point;
};
type Ribbon = { point: Point; path: string };
export function layout(
  sources: FlowNode[],
  sections: Section[],
  width: number,
  total: number,
  labelWidth?: number
) {
  const compact = width < 660;
  const bar = compact ? 6 : 9;
  const hub = Math.round(width * (compact ? 0.36 : 0.27));
  const end =
    width -
    (labelWidth ??
      Math.min(
        compact ? 190 : 220,
        Math.round(width * (compact ? 0.44 : 0.23))
      ));
  const split = Math.round((hub + end) / 2);
  const leaves = sections.flatMap((s) => s.items);
  // Give long exports enough depth to keep narrow flows visible when scaled to fit.
  const depth = compact
    ? 190
    : Math.max(
        220,
        360 - leaves.length * 9,
        labelWidth ? 14 * Math.max(leaves.length, sources.length) : 0
      );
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
