import { LunchMoneyError } from "@lunch-money/lunch-money-js-v2";
import { z } from "zod";
import {
  monthlyBudgetAmount,
  monthlyBudgetOccurrence,
  recurringOnlyBudgetCandidates,
} from "@/lib/lunchmoney/monthly-budget";
import {
  lunchMoneyJson,
  lunchMoneyRoute,
  monthQuery,
  positiveId,
} from "@/lib/server/lunch-money-route";

export const GET = (request: Request) =>
  lunchMoneyRoute(request, monthQuery, (client, { year, month }) =>
    client.getBudgetSummary(year, month)
  );

const updateSchema = monthQuery.extend({
  expectedAmount: z.number().nonnegative().nullable().optional(),
  categoryId: positiveId,
  amount: z
    .number()
    .min(0)
    .max(1_000_000_000)
    .refine((amount) => Number(amount.toFixed(4)) === amount),
});

function handleBudgetWriteError(error: unknown) {
  if (error instanceof LunchMoneyError && error.status === 401)
    throw new LunchMoneyError(
      "Reconnect this Lunch Money budget to continue.",
      401
    );
  if (error instanceof LunchMoneyError && error.status === 429)
    return lunchMoneyJson(
      { error: "Lunch Money is busy. Try again shortly." },
      429
    );
  return lunchMoneyJson(
    { error: "Couldn’t save this budget in Lunch Money." },
    502
  );
}

export const PUT = (request: Request) =>
  lunchMoneyRoute(request, updateSchema, async (client, input) => {
    try {
      const { year, month, categoryId, amount } = input;
      const [summary, { categories }] = await Promise.all([
        client.getBudgetSummary(year, month),
        client.getCategories(),
      ]);
      const category = categories
        .flatMap((category) => [category, ...(category.children ?? [])])
        .find(({ id }) => id === categoryId);
      const target = summary.categories.find(
        ({ category_id }) => category_id === categoryId
      );
      const occurrence = monthlyBudgetOccurrence(target, year, month);
      if (
        !category ||
        category.is_group ||
        category.is_income ||
        category.exclude_from_totals ||
        category.exclude_from_budget ||
        !summary.aligned ||
        !occurrence
      )
        return lunchMoneyJson(
          { error: "This category cannot be edited for this month." },
          400
        );

      if (
        input.expectedAmount !== undefined &&
        monthlyBudgetAmount(target, occurrence) !== input.expectedAmount
      )
        return lunchMoneyJson(
          {
            error:
              "The plan changed. Reopen the preview to review the new amount.",
          },
          409
        );
      const budgetCurrency = occurrence.budgeted_currency;
      if (
        budgetCurrency &&
        budgetCurrency.toLowerCase() !==
          (await client.getMe()).primary_currency.toLowerCase()
      )
        return lunchMoneyJson(
          { error: "Edit budgets in a different currency in Lunch Money." },
          400
        );

      await client.upsertBudget({
        start_date: occurrence.start_date,
        category_id: categoryId,
        amount,
        ...(budgetCurrency && { currency: budgetCurrency }),
        notes: occurrence.notes,
      });
      return lunchMoneyJson({ data: null });
    } catch (error) {
      return handleBudgetWriteError(error);
    }
  });

export const POST = (request: Request) =>
  lunchMoneyRoute(request, monthQuery, async (client, { year, month }) => {
    try {
      const [summary, { categories }, me] = await Promise.all([
        client.getBudgetSummary(year, month),
        client.getCategories(),
        client.getMe(),
      ]);
      if (!summary.aligned)
        return lunchMoneyJson(
          {
            error:
              "The Lunch Money budget period differs from this calendar month.",
          },
          400
        );

      const categoryById = new Map(
        categories
          .flatMap((category) => [category, ...(category.children ?? [])])
          .map((category) => [category.id, category])
      );
      const candidates = recurringOnlyBudgetCandidates(
        summary,
        categoryById,
        year,
        month,
        me.primary_currency
      );
      for (const item of candidates) {
        await client.upsertBudget({
          start_date: item.startDate,
          category_id: item.categoryId,
          amount: item.amount,
          ...(item.currency && { currency: item.currency }),
          notes: item.notes,
        });
      }
      return lunchMoneyJson({ data: { synced: candidates.length } });
    } catch (error) {
      return handleBudgetWriteError(error);
    }
  });
