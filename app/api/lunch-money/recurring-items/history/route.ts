import { LunchMoneyError } from "@lunch-money/lunch-money-js-v2";
import { z } from "zod";
import {
  connectionQuery,
  lunchMoneyJson,
  lunchMoneyRoute,
} from "@/lib/server/lunch-money-route";

const query = connectionQuery.extend({
  id: z.coerce.number().int().positive(),
  end: z.iso
    .date()
    .refine((date) => date >= "2000-01-01" && date <= "2100-12-31"),
});
export const GET = (request: Request) =>
  lunchMoneyRoute(request, query, async (client, { id, end }) => {
    const message = "Couldn’t load payment history.";
    try {
      return await client.getRecurringHistory(id, end, request.signal);
    } catch (error) {
      if (error instanceof LunchMoneyError && error.status === 401)
        throw new LunchMoneyError(message, 401);
      return lunchMoneyJson({ error: message }, 502);
    }
  });
