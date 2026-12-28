import { z } from "zod";
import type { CategoryInfo } from "./categories";

const id = z.number().int().positive();
const amount = z.number().nonnegative().max(1e10);
const source = z.object({
  name: z.string().trim().min(1).max(60),
  ids: z.array(id).min(1).max(100),
  basis: z.enum(["recorded", "plan", "net"]),
  tax: amount,
  benefits: amount,
  investments: amount,
  match: amount,
});
const settings = z
  .object({
    sources: z.array(source).max(100),
    allocations: z.record(
      z.string().regex(/^\d+$/),
      z.enum(["spending", "tax", "saving"])
    ),
  })
  .refine(({ sources }) => {
    const ids = sources.flatMap((s) => s.ids);
    return (
      new Set(ids).size === ids.length &&
      sources.filter((s) => s.basis === "plan").length <= 1
    );
  });
export type ReviewSettings = z.infer<typeof settings>;
export type IncomeSource = z.infer<typeof source>;
export const defaults: ReviewSettings = { sources: [], allocations: {} };
export function readReviewSettings(value: string) {
  try {
    return settings.safeParse(JSON.parse(value)).data ?? null;
  } catch {
    return null;
  }
}
export function eligibleIncome(category?: CategoryInfo) {
  return category?.is_income && !category.exclude_from_totals;
}
export function allocation(name: string) {
  return /^(?:(?:federal|state|local|provincial|estimated|quarterly) )?(?:income )?tax(?:es| payments?)?$/i.test(
    name.trim()
  )
    ? "tax"
    : "spending";
}
