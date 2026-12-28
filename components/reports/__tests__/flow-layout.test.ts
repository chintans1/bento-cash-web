import { expect, it } from "vitest";
import {
  buildBranches,
  exportLayout,
  layout,
  rankedParts,
  sum,
  type FlowModel,
} from "../flow-layout";

const rows = Array.from({ length: 65 }, (_, i) => ({
  name: "Category " + i,
  amount: 1000 - i,
  group: "Group " + (i % 13),
  color: "var(--positive)",
}));
const model: FlowModel = {
  left: [{ name: "Income", amount: sum(rows), color: "var(--positive)" }],
  right: rows,
  payroll: [],
  grouped: true,
  invested: 0,
};

it("ranks categories across groups before taking the first six without changing the report", () => {
  const { sections } = buildBranches(model, false);
  const other = sections
    .flatMap((section) => section.items)
    .find((row) => row.name === "Other spending")!;
  const order = other.parts!.map((row) => row.name);
  const ranked = rankedParts(other)!;
  expect(ranked.slice(0, 6).map((row) => row.name)).toEqual(
    rows.slice(7, 13).map((row) => row.name)
  );
  expect(sum(ranked)).toBe(other.amount);
  expect(other.parts!.map((row) => row.name)).toEqual(order);
});
it.each([true, false])(
  "exports all categories with non-overlapping labels (grouped %s)",
  (grouped) => {
    const { sources, sections } = buildBranches({ ...model, grouped }, true);
    const { points, height } = layout(
      sources,
      sections,
      1136,
      sum(sources),
      230
    );
    const leaves = points.filter((point) => point.side === "leaf");
    expect(
      leaves
        .flatMap(({ node }) => node.parts ?? [node])
        .map((row) => row.name)
        .sort()
    ).toEqual(rows.map((row) => row.name).sort());
    expect(sum(leaves.map((point) => point.node))).toBe(sum(sources));
    let previous = -20;
    for (const point of leaves) {
      const center = point.y + point.h / 2;
      expect(center - previous).toBeGreaterThanOrEqual(37.99);
      expect(center + 18).toBeLessThanOrEqual(height);
      previous = center;
    }
  }
);

it("keeps the selected salary category when adding direct investments", () => {
  const { sources } = buildBranches(
    {
      ...model,
      left: [
        {
          name: "Employment income",
          kind: "pay",
          amount: 50000,
          color: "var(--positive)",
        },
      ],
      invested: 10000,
    },
    true
  );
  expect(sources).toMatchObject([{ name: "Employment income", amount: 60000 }]);
});

it.each([true, false])(
  "uses a wider, shorter export layout with non-overlapping outside labels (grouped %s)",
  (grouped) => {
    const { sources, sections } = buildBranches({ ...model, grouped }, true);
    const result = exportLayout(sources, sections, sum(sources), {
      sourceWidth: 210,
      parentWidth: 190,
      leafWidth: 310,
    });
    const leaves = result.points.filter((point) => point.side === "leaf");
    const inputs = result.points.filter((point) => point.side === "source");
    expect(result.width).toBeGreaterThan(result.height);
    expect(result.sourceX).toBe(210);
    expect(result.hub - (result.sourceX + result.bar)).toBeGreaterThanOrEqual(
      240
    );
    expect(result.split - (result.hub + result.bar)).toBeGreaterThanOrEqual(
      260
    );
    expect(result.end - (result.split + result.bar)).toBeGreaterThanOrEqual(
      240
    );
    expect(inputs.every((point) => point.x === 210)).toBe(true);
    expect(
      leaves
        .flatMap(({ node }) => node.parts ?? [node])
        .map((row) => row.name)
        .sort()
    ).toEqual(rows.map((row) => row.name).sort());
    let previous = -20;
    for (const point of leaves) {
      const center = point.y + point.h / 2;
      expect(center - previous).toBeGreaterThanOrEqual(result.gap - 0.01);
      expect(center + result.gap / 2 - 1).toBeLessThanOrEqual(result.height);
      previous = center;
    }
  }
);

it("balances gross pay, employer match, taxes, and benefits across sources and sections", () => {
  const taxes = [
    {
      name: "Federal income tax",
      amount: 18000,
      color: "var(--investment-other)",
      kind: "tax" as const,
    },
    {
      name: "Social Security",
      amount: 6200,
      color: "var(--investment-other)",
      kind: "tax" as const,
    },
  ];
  const benefits = [
    {
      name: "Health insurance",
      amount: 3000,
      color: "var(--cat-5)",
      kind: "benefit" as const,
    },
  ];
  const payroll = [
    { name: "401(k)", amount: 8000, color: "var(--investment-deferred)" },
  ];
  const { sources, sections } = buildBranches(
    {
      left: [
        {
          name: "Paycheck",
          kind: "pay",
          amount: 60000,
          color: "var(--sidebar-primary)",
        },
        { name: "Interest", amount: 2000, color: "var(--sidebar-primary)" },
      ],
      right: [
        {
          name: "Cash surplus",
          kind: "surplus",
          amount: 12000,
          color: "var(--positive)",
        },
        {
          name: "Rent",
          group: "Housing",
          amount: 30000,
          color: "var(--cat-1)",
        },
        {
          name: "Food",
          group: "Everyday",
          amount: 20000,
          color: "var(--cat-2)",
        },
      ],
      payroll,
      invested: 8000,
      taxes,
      benefits,
      employerMatch: 4000,
      grouped: true,
    },
    true
  );
  expect(sources).toMatchObject([
    { name: "Gross pay", kind: "pay", amount: 95200 },
    { name: "Employer match", kind: "match", amount: 4000 },
    { name: "Interest", amount: 2000 },
  ]);
  const leaves = sections.flatMap((section) => section.items);
  expect(sum(leaves)).toBe(sum(sources));
  expect(sections.map((section) => section.parent?.name)).toEqual([
    "Spending",
    "Taxes",
    "Savings",
  ]);
  expect(sections[0].items.map((r) => r.name)).toEqual([
    "Housing",
    "Everyday",
    "Health insurance",
  ]);
  expect(sections[2].items).toMatchObject([
    { name: "Cash surplus", amount: 12000 },
    { name: "401(k)", amount: 8000 },
    { name: "Employer match", kind: "match", amount: 4000 },
  ]);
});

it("keeps two lines of space for small adjacent allocations and many sources", () => {
  const row = (name: string, amount: number) => ({
    name,
    amount,
    color: "green",
  });
  const sources = Array.from({ length: 14 }, (_, i) => row("Pay " + i, 1000));
  const sections = [
    row("Spending", 13998),
    row("Taxes", 1),
    row("Savings", 1),
  ].map((parent) => ({ parent, items: [parent] }));
  const { points, height } = exportLayout(sources, sections, sum(sources), {
    sourceWidth: 220,
    parentWidth: 200,
    leafWidth: 380,
  });
  for (const side of ["parent", "source"]) {
    let previous = -25;
    for (const point of points.filter((p) => p.side === side)) {
      const center = point.y + point.h / 2;
      expect(center - previous).toBeGreaterThanOrEqual(49.99);
      expect(center + 18).toBeLessThanOrEqual(height);
      previous = center;
    }
  }
});
