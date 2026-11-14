import { z } from "zod";
import { LunchMoneyError } from "@lunch-money/lunch-money-js-v2";
import type { TransactionPatch } from "@/lib/lunchmoney/client";
import { SUPPORTED_CURRENCIES } from "@/lib/lunchmoney/currencies";
import { isCurrencyUpdateAllowed } from "@/lib/lunchmoney/transaction-state";
import {
  connectionQuery,
  InvalidLunchMoneyRequest,
  lunchMoneyJson,
  lunchMoneyRoute,
  recordBody,
} from "@/lib/server/lunch-money-route";

const updateSchema = connectionQuery.extend({
  patch: recordBody.and(
    z.object({
      currency: z.enum(SUPPORTED_CURRENCIES).optional(),
      date: z.iso.date().optional(),
    })
  ),
});

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const transactionId = z.coerce.number().int().positive().safeParse(id);
  if (!transactionId.success)
    return Response.json({ error: "Invalid request" }, { status: 400 });
  return lunchMoneyRoute(request, connectionQuery, (client) =>
    client.getTransaction(transactionId.data)
  );
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const transactionId = z.coerce.number().int().positive().safeParse(id);
  if (!transactionId.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  return lunchMoneyRoute(request, updateSchema, async (client, { patch }) => {
    const change = patch as TransactionPatch;
    try {
      const current = await client.getTransaction(transactionId.data);
      if (!isCurrencyUpdateAllowed(current, change)) {
        throw new InvalidLunchMoneyRequest(
          "Currency can only be changed on manual transactions."
        );
      }
      if (
        current.split_parent_id != null &&
        ("category_id" in change ? change.category_id : current.category_id) ==
          null &&
        ("recurring_id" in change
          ? change.recurring_id
          : current.recurring_id) == null
      )
        throw new InvalidLunchMoneyRequest(
          "Choose a category or recurring item for this split part."
        );
      return await client.updateTransaction(transactionId.data, change);
    } catch (error) {
      if (!(error instanceof LunchMoneyError) || error.status !== 400) {
        throw error;
      }
      const body = error.data;
      if (body && typeof body === "object" && !Array.isArray(body)) {
        return lunchMoneyJson(body, 400);
      }
      return lunchMoneyJson(
        { message: error.message, errors: error.errors },
        400
      );
    }
  });
}

export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  const transactionId = z.coerce.number().int().positive().safeParse(id);
  if (!transactionId.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  return lunchMoneyRoute(request, connectionQuery, async (client) => {
    const current = await client.getTransaction(transactionId.data);
    if (
      current.is_split_parent ||
      current.split_parent_id != null ||
      current.is_group_parent ||
      current.group_parent_id != null
    ) {
      throw new InvalidLunchMoneyRequest(
        "Open the split or group editor to manage this transaction."
      );
    }
    await client.deleteTransaction(transactionId.data);
  });
}
