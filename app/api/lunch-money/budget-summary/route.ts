import { LunchMoneyError } from "@lunch-money/lunch-money-js-v2";
import { z } from "zod";
import { monthlyBudgetOccurrence } from "@/lib/lunchmoney/monthly-budget";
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
  categoryId: positiveId,
  amount: z
    .number()
    .min(0)
    .max(1_000_000_000)
    .refine((amount) => Number(amount.toFixed(4)) === amount),
});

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
      const occurrence = monthlyBudgetOccurrence(
        summary.categories.find(
          ({ category_id }) => category_id === categoryId
        ),
        year,
        month
      );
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

      const budgetCurrency = occurrence.budgeted_currency;
      if (
        budgetCurrency &&
        budgetCurrency !== (await client.getMe()).primary_currency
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
  });
