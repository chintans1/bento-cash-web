import { expect, it } from "vitest";
import { categoryForecasts } from "../forecast";
const history = [40, 50, 5000].map((amount) => ({
  label: "",
  variable: new Map([[1, amount]]),
  totals: new Map([[1, amount + 100]]),
}));
const child = { id: 1, label: "Food", amount: 90, upcoming: 20, planned: 160 };
const group = {
  id: 2,
  label: "Home",
  amount: 120,
  upcoming: 30,
  planned: 300,
  children: [child],
};
it("uses median remaining activity and caps it at typical monthly spending", () => {
  const estimates = categoryForecasts([group], history, false);
  expect(estimates.get(1)).toBe(150);
  expect(estimates.get(2)).toBe(190);
});
it("keeps spikes, fixed bills and month-end values at posted plus upcoming", () => {
  expect(
    categoryForecasts([{ ...child, amount: 400 }], history, false).get(1)
  ).toBe(420);
  expect(categoryForecasts([group], history, true).get(2)).toBe(150);
  expect(
    categoryForecasts(
      [child],
      history.map((m) => ({ ...m, variable: new Map() })),
      false
    ).get(1)
  ).toBe(110);
});
