import {
  accountKey,
  isLiabilityType,
  type NetWorth,
  type NormalizedAccount,
} from "@/lib/accounts/normalize";
import { monthKeyOf } from "@/lib/date-utils";
import type { BalanceHistoryAccount } from "./client";
import { getAccountGroup } from "@/lib/accounts/groups";
import {
  isInvestmentKind,
  INVESTMENT_GROUPS,
  type InvestmentGroupId,
} from "@/lib/accounts/investments";

export type AccountGroup =
  | "all"
  | "cash"
  | "checking"
  | "savings"
  | "other-cash"
  | "investments"
  | "debt"
  | "other"
  | InvestmentGroupId;

/** A month's net worth, in the same shape as today's — see `computeNetWorth`. */
export type NetWorthPoint = NetWorth & {
  /** YYYY-MM. */
  month: string;
};

export type AccountHistorySeries = {
  key: string;
  name: string;
  points: { month: string; balance: number }[];
};

export type AccountMonthBreakdown = {
  key: string;
  name: string;
  balance: number;
  change: number | null;
};

export type NetWorthPerformancePoint = {
  month: string;
  total: number;
  change: number | null;
  changePercent: number | null;
  previousMonth: string | null;
  breakdown: AccountMonthBreakdown[];
};

export type NetWorthPerformance = {
  points: NetWorthPerformancePoint[];
  domain: [number, number];
};

/** A padded chart domain that never invents negative values for positive data. */
export function paddedChartDomain(values: number[]): [number, number] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = Math.max((max - min) * 0.12, Math.abs(max) * 0.015, 1);

  return [min >= 0 ? Math.max(0, min - padding) : min - padding, max + padding];
}

/** Account balances and month-over-month movement for a compact tooltip. */
export function accountBreakdownForMonth(
  series: AccountHistorySeries[],
  month: string,
  previousMonth: string | null,
  limit = 7
): AccountMonthBreakdown[] {
  const rows = series
    .flatMap((account) => {
      const balance = account.points.find(
        (point) => point.month === month
      )?.balance;
      if (balance === undefined) return [];

      const previous = previousMonth
        ? account.points.find((point) => point.month === previousMonth)?.balance
        : undefined;
      const change = previous === undefined ? null : balance - previous;

      return balance === 0 && (change === null || change === 0)
        ? []
        : [{ key: account.key, name: account.name, balance, change }];
    })
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));

  if (rows.length <= limit) return rows;

  const other = rows.slice(limit).reduce(
    (total, row) => ({
      balance: total.balance + row.balance,
      change: total.change + (row.change ?? 0),
    }),
    { balance: 0, change: 0 }
  );

  return [
    ...rows.slice(0, limit),
    {
      key: "other-accounts",
      name: `Other accounts (${rows.length - limit})`,
      ...other,
    },
  ];
}

function balancesForMonths(
  balances: BalanceHistoryAccount["balances"],
  months: string[]
): { month: string; balance: number }[] {
  const byMonth = new Map(
    balances.map((balance) => [balance.month, balance.to_base])
  );
  const recorded = [...byMonth.keys()].sort();
  const first = recorded[0];
  const last = recorded.at(-1);
  let carried = 0;

  return months.flatMap((month) => {
    if (!first || !last || month < first || month > last) return [];
    carried = byMonth.get(month) ?? carried;
    return [{ month, balance: carried }];
  });
}

/**
 * Which side of the ledger a history entry belongs on.
 *
 * The history response identifies an account but not its type, so manual and
 * Plaid sources are looked up in the accounts list. Crypto is always an asset.
 * A deleted account carries its own archived type — that's the only record of
 * it left, and dropping it would leave a hole in every month it was open.
 */
function isLiabilitySource(
  source: BalanceHistoryAccount["source"],
  byId: Map<string, boolean>
): boolean {
  switch (source.type) {
    case "manual":
      return byId.get(accountKey("manual", source.manual_account_id)) ?? false;
    case "plaid":
      return byId.get(accountKey("plaid", source.plaid_account_id)) ?? false;
    case "deleted":
      return source.account_type ? isLiabilityType(source.account_type) : false;
    default:
      return false;
  }
}

/**
 * Month-end net worth for every month LM has balance history for, ascending.
 *
 * Balances are summed in `to_base` — the user's primary currency — the same
 * basis `computeNetWorth` uses for today's figure.
 *
 * Two rules about missing months, because LM omits months an account has no
 * data for. A gap _inside_ an account's range carries the last known balance
 * forward: the account existed, it just wasn't snapshotted, and treating it as
 * zero would draw a cliff that never happened. A month _outside_ that range is
 * genuinely absent — the account didn't exist yet, or stopped being tracked —
 * so it contributes nothing.
 *
 * Closed accounts are not filtered out the way `computeNetWorth` filters them
 * from today's total: their balance was real in the months it was recorded,
 * and dropping it would rewrite history every time an account is closed.
 */
export function computeNetWorthHistory(
  history: BalanceHistoryAccount[],
  accounts: NormalizedAccount[]
): NetWorthPoint[] {
  const byId = new Map(accounts.map((a) => [a.id, a.isLiability]));

  const months = Array.from(
    new Set(history.flatMap((a) => a.balances.map((b) => b.month)))
  ).sort();

  const assets = new Map<string, number>();
  const liabilities = new Map<string, number>();

  for (const account of history) {
    const side = isLiabilitySource(account.source, byId) ? liabilities : assets;
    for (const point of balancesForMonths(account.balances, months)) {
      side.set(point.month, (side.get(point.month) ?? 0) + point.balance);
    }
  }

  return months.map((month) => {
    const totalAssets = assets.get(month) ?? 0;
    const totalLiabilities = liabilities.get(month) ?? 0;
    return {
      month,
      totalAssets,
      totalLiabilities,
      netWorth: totalAssets - totalLiabilities,
    };
  });
}

/**
 * The `count` months ending at `endMonth`, for the hero's trailing window.
 *
 * Months after `endMonth` are dropped rather than the window being centred, so
 * stepping back to March shows the year up to March — not a chart that already
 * knows what happens next.
 */
export function trailingMonths(
  points: NetWorthPoint[],
  endMonth: string,
  count: number
): NetWorthPoint[] {
  return points.filter((p) => p.month <= endMonth).slice(-count);
}

function matchesGroup(
  account: Parameters<typeof getAccountGroup>[0],
  group: AccountGroup
): boolean {
  if (group === "debt") return account.isLiability;
  if (account.isLiability) return false;
  if (group === "investments")
    return isInvestmentKind(account.type, account.subtype);
  if (group === "cash") return account.type.toLowerCase() === "cash";
  return (
    getAccountGroup(account) === (group === "other" ? "other-assets" : group)
  );
}

/** Keeps the history sources that belong to one high-level account group. */
export function historyForAccountGroup(
  history: BalanceHistoryAccount[],
  accounts: NormalizedAccount[],
  group: AccountGroup
): BalanceHistoryAccount[] {
  if (group === "all") return history;

  const included = new Set(
    accounts
      .filter((account) => matchesGroup(account, group))
      .map((account) => account.id)
  );

  return history.filter(({ source }) => {
    if (source.type === "manual") {
      return included.has(accountKey("manual", source.manual_account_id));
    }
    if (source.type === "plaid") {
      return included.has(accountKey("plaid", source.plaid_account_id));
    }
    if (source.type === "crypto_manual" || source.type === "crypto_synced") {
      return group === "investments" || group === "crypto";
    }
    return matchesGroup(
      {
        name: sourceName(source),
        type: source.account_type ?? "other asset",
        subtype: source.subtype,
        isLiability: isLiabilityType(source.account_type ?? "other asset"),
      },
      group
    );
  });
}

function sourceKey(source: BalanceHistoryAccount["source"]): string {
  switch (source.type) {
    case "manual":
      return accountKey("manual", source.manual_account_id);
    case "plaid":
      return accountKey("plaid", source.plaid_account_id);
    case "crypto_manual":
      return `crypto-manual-${source.crypto_manual_id}`;
    case "crypto_synced":
      return `crypto-synced-${source.crypto_synced_id}-${source.symbol}`;
    case "deleted":
      return `deleted-${source.deleted_account_id}`;
  }
}

function sourceName(source: BalanceHistoryAccount["source"]): string {
  switch (source.type) {
    case "deleted":
      return source.display_name ?? source.name ?? "Account";
    case "crypto_manual":
    case "crypto_synced":
      return source.symbol?.toUpperCase() ?? "Account";
    default:
      return "Account";
  }
}

/** Monthly balance lines for each account in a selected account group. */
export function computeAccountHistorySeries(
  history: BalanceHistoryAccount[],
  accounts: NormalizedAccount[],
  group: Exclude<AccountGroup, "all">
): AccountHistorySeries[] {
  return accountSeries(
    historyForAccountGroup(history, accounts, group),
    accounts
  );
}

function accountSeries(
  filtered: BalanceHistoryAccount[],
  accounts: NormalizedAccount[]
) {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const months = Array.from(
    new Set(
      filtered.flatMap((account) => account.balances.map((item) => item.month))
    )
  ).sort();

  return filtered
    .map(({ source, balances }) => {
      const key = sourceKey(source);

      return {
        key,
        name: accountById.get(key)?.name ?? sourceName(source),
        points: balancesForMonths(balances, months),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function valueForGroup(point: NetWorthPoint, group: AccountGroup): number {
  return group === "debt" ? point.totalLiabilities : point.netWorth;
}

/** Everything the interactive chart needs for one account group and range. */
export function computeNetWorthPerformance(
  history: BalanceHistoryAccount[],
  accounts: NormalizedAccount[],
  group: AccountGroup,
  range: number | "all" | "ytd",
  today = new Date()
): NetWorthPerformance {
  const filtered = historyForAccountGroup(history, accounts, group);
  return performanceForSources(filtered, accounts, group, range, today);
}

export type PortfolioPoint = NetWorthPerformancePoint & {
  balances: Partial<Record<InvestmentGroupId, number>>;
};

export type PortfolioChart = {
  points: PortfolioPoint[];
  domain: [number, number];
  types: (typeof INVESTMENT_GROUPS)[number][];
  canStack: boolean;
};

/** Sum each account before the account tooltip limits its list to seven rows. */
export function computePortfolioHistory(
  history: BalanceHistoryAccount[],
  portfolio: NormalizedAccount[],
  months: number
): PortfolioChart {
  const typesByAccount = new Map<string, InvestmentGroupId>();
  for (const account of portfolio) {
    if (
      !account.balanceValid ||
      account.status === "closed" ||
      account.status === "not found"
    )
      continue;
    const group = getAccountGroup(account);
    const type = INVESTMENT_GROUPS.find((t) => t.id === group);
    if (type) typesByAccount.set(account.id, type.id);
  }
  const sources = history.filter((h) =>
    typesByAccount.has(sourceKey(h.source))
  );
  const series = accountSeries(sources, portfolio);
  const monthly = new Map<string, Pick<PortfolioPoint, "balances" | "total">>();
  for (const account of series) {
    const type = typesByAccount.get(account.key)!;
    for (const { month, balance } of account.points) {
      let point = monthly.get(month);
      if (!point) {
        point = { total: 0, balances: {} };
        monthly.set(month, point);
      }
      point.total += balance;
      point.balances[type] = (point.balances[type] ?? 0) + balance;
    }
  }
  const dates = [...monthly.keys()].sort();
  const offset = months ? Math.max(0, dates.length - months) : 0;
  const included = new Set<InvestmentGroupId>();
  let canStack = true;
  const points = dates.slice(offset).map((month, index) => {
    const { balances, total } = monthly.get(month)!;
    for (const { id } of INVESTMENT_GROUPS) {
      const value = balances[id];
      if (value === undefined) continue;
      included.add(id);
      if (value < 0) canStack = false;
    }
    const previousMonth = dates[offset + index - 1] ?? null;
    const prior = previousMonth ? monthly.get(previousMonth)!.total : null;
    const change = prior === null ? null : total - prior;
    const changePercent =
      change !== null && prior ? (change / Math.abs(prior)) * 100 : null;
    return {
      month,
      total,
      balances,
      previousMonth,
      change,
      changePercent,
      breakdown: accountBreakdownForMonth(series, month, previousMonth),
    };
  });
  return {
    points,
    types: INVESTMENT_GROUPS.filter((t) => included.has(t.id)),
    canStack: canStack && included.size > 1,
    domain: points.length
      ? paddedChartDomain(points.map((p) => p.total))
      : [0, 1],
  };
}

function performanceForSources(
  history: BalanceHistoryAccount[],
  accounts: NormalizedAccount[],
  group: AccountGroup,
  range: number | "all" | "ytd",
  today: Date
): NetWorthPerformance {
  const combined = computeNetWorthHistory(history, accounts);
  let firstVisible = 0;
  let end = combined.length;
  if (range === "ytd") {
    // December's closing balance is the opening balance for the year.
    const opening = monthKeyOf(today.getFullYear() - 1, 12);
    const current = monthKeyOf(today.getFullYear(), today.getMonth() + 1);
    while (firstVisible < end && combined[firstVisible].month < opening)
      firstVisible++;
    while (end > firstVisible && combined[end - 1].month > current) end--;
  } else if (typeof range === "number" && range > 0) {
    // A one-month change needs two monthly snapshots.
    firstVisible = Math.max(0, end - Math.max(2, range));
  }
  const visible = combined.slice(firstVisible, end);
  const series = group === "all" ? [] : accountSeries(history, accounts);

  const points = visible.map((point, index) => {
    const previous = combined[firstVisible + index - 1];
    const total = valueForGroup(point, group);
    const prior = previous ? valueForGroup(previous, group) : null;
    const change = prior === null ? null : total - prior;

    return {
      month: point.month,
      total,
      change,
      changePercent:
        change !== null && prior ? (change / Math.abs(prior)) * 100 : null,
      previousMonth: previous?.month ?? null,
      breakdown: accountBreakdownForMonth(
        series,
        point.month,
        previous?.month ?? null
      ),
    };
  });

  return {
    points,
    domain: points.length
      ? paddedChartDomain(points.map((point) => point.total))
      : [0, 1],
  };
}
