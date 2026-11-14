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

const editableFields = new Map([
  ["date", "date"],
  ["payee", "payee"],
  ["amount", "amount"],
  ["currency", "currency"],
  ["category_id", "category"],
  ["manual_account_id", "account"],
  ["plaid_account_id", "account"],
  ["recurring_id", "recurring item"],
  ["status", "review status"],
  ["tag_ids", "tags"],
  ["notes", "notes"],
]);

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
    const current = await client.getTransaction(transactionId.data);
    const change = patch as TransactionPatch;
    if (!isCurrencyUpdateAllowed(current, change)) {
      throw new InvalidLunchMoneyRequest(
        "Currency can only be changed on manual transactions."
      );
    }
    if (
      current.split_parent_id != null &&
      ("category_id" in change ? change.category_id : current.category_id) ==
        null &&
      ("recurring_id" in change ? change.recurring_id : current.recurring_id) ==
        null
    )
      throw new InvalidLunchMoneyRequest(
        "Choose a category or recurring item for this split part."
      );
    try {
      return await client.updateTransaction(transactionId.data, change);
    } catch (error) {
      if (!(error instanceof LunchMoneyError) || error.status !== 400) {
        throw error;
      }
      const fields = new Set<string>();
      for (const detail of error.errors) {
        const match =
          typeof detail.instancePath === "string"
            ? /^\/(?:body\/)?([^/]+)(?:\/\d+)?$/.exec(detail.instancePath)
            : null;
        const label = match && editableFields.get(match[1]);
        if (label && Object.hasOwn(change, match[1])) fields.add(label);
      }
      return lunchMoneyJson(
        {
          error: fields.size
            ? `Lunch Money rejected the update to: ${[...fields].join(", ")}.`
            : "Lunch Money rejected this transaction update.",
        },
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
