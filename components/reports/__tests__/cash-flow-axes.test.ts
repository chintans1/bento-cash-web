import { expect, it } from "vitest";
import { cashFlowAxes } from "../cash-flow-axes";

it("keeps the default axes when no values fall below zero", () => {
  expect(
    cashFlowAxes([
      { income: 100, spend: 80, savingsRate: 20 },
      { income: 0, spend: 10, savingsRate: null },
    ])
  ).toBeNull();
});

it.each([
  [20, -25, 80, 125],
  [0, -500, 100, 600],
  [-5, -10, 105, 110],
  [110, 20, -10, 80],
])("aligns zero for rates %s and %s", (first, second, spendA, spendB) => {
  const axes = cashFlowAxes([
    { income: 100, spend: spendA, savingsRate: first },
    { income: 100, spend: spendB, savingsRate: second },
  ])!;
  const zero = ([min, max]: number[]) => -min / (max - min);
  expect(zero(axes.money.domain)).toBeCloseTo(zero(axes.rate.domain));
  expect(axes.money.ticks).toContain(0);
  expect(axes.rate.ticks).toContain(0);
  expect(axes.rate.domain[0]).toBeLessThanOrEqual(second);
  expect(axes.rate.domain[1]).toBeGreaterThanOrEqual(first);
  expect(axes.money.domain[0]).toBeLessThanOrEqual(spendA);
  expect(axes.money.domain[1]).toBeGreaterThanOrEqual(Math.max(100, spendB));
});
