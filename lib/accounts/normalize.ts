import type { ManualAccount, PlaidAccount } from "@/lib/lunchmoney/client";
import type { AccountType } from "@lunch-money/lunch-money-js-v2";

// TODO: should vehicle, real estate be considered liabilities?
const LIABILITY_TYPES = new Set(["credit", "loan", "other liability"]);

/** Whether an LM account type counts against net worth. */
export function isLiabilityType(type: string): boolean {
  return LIABILITY_TYPES.has(type);
}

/**
 * The key a normalized account is identified by. Anything joining LM data back
 * to an account — balance history, most of all — builds its lookup key here,
 * so the format has one definition rather than one per caller.
 */
export function accountKey(source: "manual" | "plaid", id: number): string {
  return `${source}-${id}`;
}

const ALL_CAPS_SUBTYPES = new Set([
  "ira",
  "tfsa",
  "hsa",
  "401k",
  "403b",
  "457b",
  "529",
  "etf",
]);

export type NormalizedAccount = {
  id: string;
  rawId: number;
  name: string;
  institution: string | null;
  type: AccountType;
  subtype: string | null; // TODO: I can make this strongly typed
  balance: number;
  creditLimit: number | null;
  currency: string;
  toBase: number;
  balanceValid: boolean;
  isLiability: boolean;
  lastUpdated: string | null;
  source: "plaid" | "manual";
  status: string;
  allowTransactionModifications: boolean;
  details?:
    | { source: "manual"; account: ManualAccount }
    | { source: "plaid"; account: PlaidAccount };
};

export function normalizeManual(a: ManualAccount): NormalizedAccount {
  return {
    id: accountKey("manual", a.id),
    rawId: a.id,
    name: a.display_name ?? a.name,
    institution: a.institution_name,
    type: a.type,
    subtype: a.subtype,
    balance: parseFloat(a.balance),
    creditLimit: null,
    currency: a.currency,
    toBase: a.to_base,
    balanceValid: true,
    isLiability: isLiabilityType(a.type),
    lastUpdated: a.balance_as_of,
    source: "manual",
    status: a.status,
    allowTransactionModifications: true,
    details: { source: "manual", account: a },
  };
}

export function normalizePlaid(a: PlaidAccount): NormalizedAccount {
  const revoked = a.status === "revoked";
  return {
    id: accountKey("plaid", a.id),
    rawId: a.id,
    name: a.display_name ?? a.name,
    institution: a.institution_name,
    type: a.type as AccountType,
    subtype: a.subtype ?? null,
    balance: parseFloat(a.balance),
    creditLimit:
      a.type === "credit" &&
      a.limit !== null &&
      Number.isFinite(a.limit) &&
      a.limit > 0
        ? a.limit
        : null,
    currency: a.currency,
    toBase: a.to_base,
    balanceValid: !revoked,
    isLiability: isLiabilityType(a.type),
    lastUpdated: a.balance_last_update,
    source: "plaid",
    status: a.status,
    allowTransactionModifications: a.allow_transaction_modifications,
    details: { source: "plaid", account: a },
  };
}

/** Current card usage in the account's own currency. A credit balance does not increase the stated limit. */
export function creditUsage(account: NormalizedAccount): {
  used: number;
  available: number;
  percentUsed: number;
} | null {
  if (
    account.creditLimit === null ||
    !account.balanceValid ||
    !Number.isFinite(account.balance)
  ) {
    return null;
  }

  const used = Math.max(0, account.balance);
  return {
    used,
    available: Math.max(0, account.creditLimit - used),
    percentUsed: (used / account.creditLimit) * 100,
  };
}

export function formatSubtype(subtype: string): string {
  const lower = subtype.toLowerCase();
  if (lower === "roth ira") return "Roth IRA";
  if (lower === "roth 401k") return "Roth 401(k)";
  if (lower === "sep ira" || lower === "simple ira") return lower.toUpperCase();
  if (ALL_CAPS_SUBTYPES.has(lower)) {
    return subtype.toUpperCase();
  }

  return subtype.charAt(0).toUpperCase() + subtype.slice(1);
}

/** Formats a timestamp as "today", "yesterday", "Nd ago", "Jan 1", or "Jan 1, 2025" when from another year. */
export function formatUpdated(
  dateStr: string | null,
  now: Date = new Date()
): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";

  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000);

  if (diffDays >= 0 && diffDays === 0) {
    return "today";
  } else if (diffDays === 1) {
    return "yesterday";
  } else if (diffDays > 1 && diffDays < 7) {
    return `${diffDays}d ago`;
  }

  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString(
    "en-US",
    sameYear
      ? { month: "short", day: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" }
  );
}

export function normalizeAccounts(
  manual: ManualAccount[],
  plaid: PlaidAccount[]
): NormalizedAccount[] {
  return [...manual.map(normalizeManual), ...plaid.map(normalizePlaid)];
}

export function groupByInstitution(
  accounts: NormalizedAccount[]
): [string, NormalizedAccount[]][] {
  const map = new Map<string, NormalizedAccount[]>();

  for (const a of accounts) {
    const key = a.institution ?? "Other";
    const group = map.get(key) ?? [];
    group.push(a);
    map.set(key, group);
  }

  // Return a grouping by institution, ordered alphabetically on name
  return Array.from(map.entries()).map(
    ([institution, accs]) =>
      [
        institution,
        accs.slice().sort((a, b) => a.name.localeCompare(b.name)),
      ] as [string, NormalizedAccount[]]
  );
}

/** Totals balances in the primary currency, skipping accounts with no valid balance. */
export function sumBalances(accounts: NormalizedAccount[]): number {
  return accounts.reduce(
    (total, a) => total + (a.balanceValid ? a.toBase : 0),
    0
  );
}

export type NetWorth = {
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
};

/** Sums open accounts into assets, liabilities and net worth (all in the primary currency). */
export function computeNetWorth(accounts: NormalizedAccount[]): NetWorth {
  const open = accounts.filter((a) => a.status !== "closed");
  const totalAssets = sumBalances(open.filter((a) => !a.isLiability));
  const totalLiabilities = sumBalances(open.filter((a) => a.isLiability));

  return {
    totalAssets,
    totalLiabilities,
    netWorth: totalAssets - totalLiabilities,
  };
}
