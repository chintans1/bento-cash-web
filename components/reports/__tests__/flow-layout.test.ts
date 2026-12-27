import { expect, it } from "vitest";
import {
  buildBranches,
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
    rows.slice(2, 8).map((row) => row.name)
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
    expect(leaves.map((point) => point.node.name).sort()).toEqual(
      rows.map((row) => row.name).sort()
    );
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
