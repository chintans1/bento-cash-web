import type { RecurringItem } from "@/lib/lunchmoney/client";
import { recurringItemName } from "@/lib/lunchmoney/transaction-structure";

export const expenseGroups = ["Subscriptions", "Housing", "Other"] as const;
export type ExpenseGroup = (typeof expenseGroups)[number];

const housing =
  /\b(rent|rental payment|landlord|housing|mortgage|hoa|condo fees?|property tax|home insurance|renters? insurance)\b/i;
const subscription =
  /\b(subscriptions?|memberships?|streaming|netflix|spotify|icloud|google one|google storage|apple (music|tv|one)|disney plus|disney(?=\+)|youtube premium|amazon prime|hulu|audible|chatgpt|new york times|planet fitness)\b/i;

export function inferGroup(
  item: RecurringItem,
  category = "",
  parent = ""
): ExpenseGroup {
  const payee = recurringItemName(item);
  for (const name of [category, payee, parent]) {
    if (housing.test(name) && !/\b(car|vehicle|equipment) rent\b/i.test(name))
      return "Housing";
    if (subscription.test(name)) return "Subscriptions";
  }
  return "Other";
}

export function readGroups(raw: string): Record<number, ExpenseGroup> {
  try {
    const entries = JSON.parse(raw);
    if (!entries || typeof entries !== "object" || Array.isArray(entries))
      return {};
    const groups: Record<number, ExpenseGroup> = {};
    for (const [key, value] of Object.entries(entries)) {
      const group = expenseGroups.find((g) => g === value);
      if (group && /^\d+$/.test(key)) groups[Number(key)] = group;
    }
    return groups;
  } catch {
    return {};
  }
}
