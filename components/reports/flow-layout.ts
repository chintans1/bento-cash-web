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
  return {
    name,
    amount: sum(parts),
    color,
    parts: parts.flatMap((row: FlowNode) => row.parts ?? [row]),
  };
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
  extraTaxes?: Flow[];
  extraBenefits?: Flow[];
  taxes?: Flow[];
  benefits?: Flow[];
  employerMatch?: number;
};
export function buildBranches(
  {
    left,
    right,
    payroll,
    invested,
    grouped,
    extraTaxes = [],
    extraBenefits = [],
    taxes = [],
    benefits = [],
    employerMatch = 0,
  }: FlowModel,
  all: boolean
) {
  const taxTotal = sum(taxes);
  const benefitTotal = sum(benefits);
  const payrollAdd = invested + taxTotal + benefitTotal;
  const pay = left.find((row) => row.kind === "pay");
  const incomes = left.filter((row) => row.kind !== "pay");
  const matchRow: Flow | null =
    employerMatch > 0
      ? {
          name: "Employer match",
          kind: "match",
          amount: employerMatch,
          color: "var(--investment-tax-free)",
        }
      : null;
  if (matchRow) incomes.unshift(matchRow);
  if (pay || payrollAdd)
    incomes.unshift({
      ...pay,
      name:
        payrollAdd && /^paychecks?$/i.test(pay?.name ?? "Paychecks")
          ? "Gross pay"
          : (pay?.name ?? "Paychecks"),
      kind: "pay",
      amount: (pay?.amount ?? 0) + payrollAdd,
      color: incomeColor,
    });
  const savings = [
    ...right.filter((r) => r.kind === "surplus" || r.kind === "transfer"),
    ...payroll,
    ...(matchRow ? [matchRow] : []),
  ];
  const expenses = right.filter(
    (r) => r.kind !== "surplus" && r.kind !== "transfer"
  );
  const shortfall = left.some((r) => r.kind === "gap");
  const regular = incomes.filter((r) => r.kind !== "gap");
  const sources = all
    ? incomes
    : [
        ...limit(regular, 5, "Other sources"),
        ...incomes.filter((r) => r.kind === "gap"),
      ];
  const spending = expenses.filter((r) => r.kind !== "paidTax");
  const spendingItems: FlowNode[] = grouped
    ? combineGroups(spending).map((branch) =>
        branch.group && branch.group !== "Ungrouped"
          ? aggregate(branch.name, branch.items, categoryColor(branch.name))
          : branch.items[0]
      )
    : spending;
  const sections: Section[] = [];
  let expandable = !all && sources.length < incomes.length;
  function section(name: string, rows: FlowNode[], color: string, max: number) {
    if (!rows.length) return;
    const items = all ? rows : limit(rows, max, "Other " + name.toLowerCase());
    if (items.length < rows.length) expandable = true;
    sections.push({
      parent: aggregate(name, rows, color),
      items,
      collapse: !all,
    });
  }
  section(
    "Spending",
    [...spendingItems, ...benefits, ...extraBenefits].sort(
      (a, b) => b.amount - a.amount
    ),
    "var(--series-1)",
    8
  );
  section(
    "Taxes",
    [
      ...taxes,
      ...extraTaxes,
      ...expenses
        .filter((r) => r.kind === "paidTax")
        .map((r) => ({ ...r, color: "var(--investment-other)" })),
    ],
    "var(--investment-other)",
    5
  );
  section("Savings", savings, "var(--positive)", 5);
  return {
    sources,
    sections,
    expandable: all || expandable,
    shortfall,
  };
}
export type Point = {
  node: FlowNode;
  x: number;
  y: number;
  h: number;
  side: "source" | "parent" | "leaf";
  parent?: Point;
};
export type Ribbon = {
  point: Point;
  path: string;
  fromHub?: boolean;
};
export type LayoutOptions = {
  labelWidth?: number;
  sourceX?: number;
  parentWidth?: number;
  gap?: number;
  sourceGap?: number;
  bar?: number;
};

export function exportLayout(
  sources: FlowNode[],
  sections: Section[],
  total: number,
  {
    sourceWidth,
    parentWidth,
    leafWidth,
  }: { sourceWidth: number; parentWidth: number; leafWidth: number }
) {
  const leaves = sections.flatMap((s) => s.items);
  const gap = leaves.length > 20 ? 28 : 34;
  const sourceGap = 52;
  const estimatedHeight = Math.max(
    leaves.length * gap,
    sources.length * sourceGap,
    320
  );
  const minRibbons = 240 + Math.max(260, parentWidth + 44) + 240;
  const targetWidth = Math.min(
    2400,
    Math.max(1440, Math.round(estimatedHeight * 1.35))
  );
  const width = Math.max(
    targetWidth,
    sourceWidth + leafWidth + minRibbons + 20
  );
  return {
    width,
    gap,
    sourceGap,
    ...layout(sources, sections, width, total, {
      labelWidth: leafWidth,
      sourceX: sourceWidth,
      parentWidth,
      gap,
      sourceGap,
      bar: 10,
    }),
  };
}

export function layout(
  sources: FlowNode[],
  sections: Section[],
  width: number,
  total: number,
  options?: number | LayoutOptions
) {
  const opts: LayoutOptions =
    typeof options === "number" ? { labelWidth: options } : (options ?? {});
  const compact = width < 660 && opts.sourceX === undefined;
  const bar = opts.bar ?? (compact ? 6 : 9);
  const sourceX = opts.sourceX ?? 0;
  const end =
    width -
    (opts.labelWidth ??
      Math.min(
        compact ? 190 : 220,
        Math.round(width * (compact ? 0.44 : 0.23))
      ));
  let hub: number;
  let split: number;
  if (opts.sourceX !== undefined) {
    const available = Math.max(0, end - sourceX - bar);
    const leftSpan = Math.round(available * 0.29);
    hub = sourceX + bar + leftSpan;
    const midAvailable = Math.max(0, end - hub - bar);
    const midSpan = Math.max(
      Math.round(midAvailable * 0.5),
      Math.min(Math.round(midAvailable * 0.62), (opts.parentWidth ?? 0) + 32)
    );
    split = hub + bar + midSpan;
  } else {
    hub = Math.round(width * (compact ? 0.36 : 0.27));
    split = Math.round((hub + end) / 2);
  }
  const leaves = sections.flatMap((s) => s.items);
  const gap = opts.gap ?? (compact ? 44 : 38);
  const sourceGap = opts.sourceGap ?? gap;
  const rowCount = Math.max(leaves.length, sources.length);
  // Give long exports enough depth to keep narrow flows visible when scaled to fit.
  const depth = compact
    ? 190
    : opts.labelWidth
      ? Math.max(
          opts.sourceX !== undefined ? 320 : 240,
          Math.min(Math.round(rowCount * gap * 0.58), 14 * rowCount)
        )
      : Math.max(220, 360 - leaves.length * 9);
  const scale = depth / total;
  const points: Point[] = [],
    ribbons: Ribbon[] = [];
  function band(
    x: number,
    y: number,
    x2: number,
    y2: number,
    point: Point,
    fromHub = false
  ) {
    const mid = (x + x2) / 2,
      h = point.h;
    ribbons.push({
      point,
      fromHub,
      path: `M${x} ${y} C${mid} ${y} ${mid} ${y2} ${x2} ${y2} v${h} C${mid} ${y2 + h} ${mid} ${y + h} ${x} ${y + h}Z`,
    });
  }
  // Space label centers independently of ribbon thickness. Never inflate a small amount.
  function stack(rows: FlowNode[], side: "source" | "leaf", rowGap: number) {
    let bottom = 0,
      center = -rowGap / 2;
    return rows.map((node) => {
      const h = node.amount * scale;
      center = Math.max(
        center + rowGap,
        bottom + Math.max(h / 2 + 4, rowGap / 2)
      );
      bottom = center + Math.max(h / 2 + 4, rowGap / 2);
      return {
        node,
        x: side === "source" ? sourceX : end,
        y: center - h / 2,
        h,
        side,
      };
    });
  }
  const inputs = stack(sources, "source", sourceGap);
  const outputs = stack(
    compact
      ? sections.flatMap((s) => (s.collapse && s.parent ? [s.parent] : s.items))
      : leaves,
    "leaf",
    gap
  );
  // Leave room for two lines at the allocation bar even for tiny adjacent sections.
  if (opts.sourceX !== undefined) {
    let offset = 0,
      index = 0;
    for (const section of sections) {
      if (index > 0) offset += Math.max(0, 50 - gap);
      const endIndex = index + section.items.length;
      while (index < endIndex) outputs[index++].y += offset;
    }
  }
  const extent = (rows: Point[], rowGap: number) => {
    const last = rows.at(-1);
    return last
      ? last.y + last.h / 2 + Math.max(rowGap / 2, last.h / 2 + 4)
      : 0;
  };
  const height = Math.max(
    extent(inputs, sourceGap),
    extent(outputs, gap),
    depth + 8
  );
  const pool = (height - depth) / 2;
  let cursor = pool;
  const inputOffset = (height - extent(inputs, sourceGap)) / 2;
  for (const point of inputs) {
    point.y += inputOffset;
    points.push(point);
    band(sourceX + bar, point.y, hub, cursor, point);
    cursor += point.h;
  }
  cursor = pool;
  const offset = (height - extent(outputs, gap)) / 2;
  outputs.forEach((p) => {
    p.y += offset;
  });
  if (compact) {
    for (const point of outputs) {
      points.push(point);
      band(hub + bar, cursor, end, point.y, point, true);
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
        band(hub + bar, cursor, split, branch, parent, true);
      }
      for (const child of children) {
        const point = { ...child, parent };
        points.push(point);
        if (parent) band(split + bar, branch, end, child.y, point);
        else {
          band(hub + bar, branch, split, child.y, point, true);
          band(split, child.y, end, child.y, point);
        }
        branch += child.h;
        cursor += child.h;
      }
    }
  }
  return {
    points,
    ribbons,
    height,
    hub,
    depth,
    bar,
    pool,
    compact,
    split,
    sourceX,
    end,
  };
}
