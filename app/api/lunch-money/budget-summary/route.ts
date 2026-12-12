import { LunchMoneyError } from "@lunch-money/lunch-money-js-v2";
import { z } from "zod";
import {
  moveAmounts,
  moveLimits,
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

const moveSchema = monthQuery.extend({
  fromId: positiveId,
  toId: positiveId,
  fromAmount: updateSchema.shape.amount,
  toAmount: updateSchema.shape.amount.nullable(),
  amount: updateSchema.shape.amount.refine((n) => n > 0),
});

export const PATCH = (request: Request) =>
  lunchMoneyRoute(request, moveSchema, async (client, input) => {
    const { year, month, fromId, toId } = input;
    const [summary, { categories }, user] = await Promise.all([
      client.getBudgetSummary(year, month),
      client.getCategories(),
      client.getMe(),
    ]);
    const parents = new Map<number, number>();
    for (const c of categories)
      for (const child of c.children ?? []) parents.set(child.id, c.id);
    const allowed = new Set(
      categories
        .flatMap((c) => [c, ...(c.children ?? [])])
        .filter(
          (c) =>
            !c.is_group &&
            !c.is_income &&
            !c.exclude_from_totals &&
            !c.exclude_from_budget
        )
        .map((c) => c.id)
    );
    const next = moveAmounts(
      input,
      moveLimits(summary, year, month, user.primary_currency, parents)
    );
    if (!next || !allowed.has(fromId) || !allowed.has(toId))
      return lunchMoneyJson(
        { error: "Plans changed or cannot be moved. Review both categories." },
        409
      );
    const write = (id: number, amount: number) => {
      const occurrence = monthlyBudgetOccurrence(
        summary.categories.find((c) => c.category_id === id),
        year,
        month
      )!;
      return client.upsertBudget({
        category_id: id,
        start_date: occurrence.start_date,
        amount,
        notes: occurrence.notes,
        ...(occurrence.budgeted_currency && {
          currency: occurrence.budgeted_currency,
        }),
      });
    };
    // The upstream only supports one category per write. On an ambiguous
    // failure re-read both before attempting to restore the original plan.
    try {
      await write(fromId, next.from);
      await write(toId, next.to);
    } catch {
      try {
        const latest = moveLimits(
          await client.getBudgetSummary(year, month),
          year,
          month,
          user.primary_currency,
          parents
        );
        if (latest.get(fromId)?.amount === next.from) {
          if (latest.get(toId)?.amount === next.to)
            return lunchMoneyJson({ data: null });
          if (latest.get(toId)?.amount === input.toAmount)
            await write(fromId, input.fromAmount);
        }
      } catch {
        /* Report uncertainty below without retrying either write. */
      }
      return lunchMoneyJson(
        {
          error:
            "Couldn’t confirm the move. Check both plans before trying again.",
        },
        502
      );
    }
    return lunchMoneyJson({ data: null });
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
