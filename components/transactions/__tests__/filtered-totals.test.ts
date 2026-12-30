import { expect, it } from "vitest";
import type { Transaction } from "@/lib/lunchmoney/client";
import { filteredTotals } from "../filtered-totals";

it("separates posted income, net spending and pending purchases without counting parents or excluded activity", () => {
  const categories = new Map([
    [1, { name: "Food", is_income: false, exclude_from_totals: false }],
    [2, { name: "Pay", is_income: true, exclude_from_totals: false }],
    [3, { name: "Transfers", is_income: false, exclude_from_totals: true }],
  ]);
  const tx = (to_base: number, fields: Partial<Transaction> = {}) =>
    ({ category_id: 1, to_base, ...fields }) as Transaction;
  expect(
    filteredTotals(
      [
        tx(100),
        tx(-20),
        tx(-500, { category_id: 2 }),
        tx(15, { is_pending: true }),
        tx(-400, { category_id: 2, is_pending: true }),
        tx(50, { category_id: 3 }),
        tx(70, { status: "delete_pending" }),
        tx(80, { is_split_parent: true }),
        tx(40, { group_parent_id: 1 }),
      ],
      categories
    )
  ).toEqual({ income: 500, spending: 80, pending: 15 });
});
