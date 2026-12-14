import { UNCATEGORIZED_ID, type CategoryInfo } from "./categories";
import type { Transaction } from "./client";
import {
  classifyCashFlowTransaction,
  filterIncomeTxs,
  filterSpendTransactions,
} from "./analytics";
import { monthKeyOf } from "../date-utils";
import type { ReportPeriod } from "./reports";

export function reportableTransactions(transactions: Transaction[]) {
  return transactions.filter(isReportableTransaction);
}

export function isReportableTransaction(tx: Transaction) {
  return (
    !tx.is_pending &&
    tx.status !== "delete_pending" &&
    !tx.is_split_parent &&
    tx.group_parent_id == null
  );
}

type Breakdown = {
  key: string;
  name: string;
  categoryId?: number;
  payee?: string;
  amount: number;
  previous: number;
  months: Map<string, number>;
};

function addBreakdownAmount(
  row: Breakdown,
  field: "amount" | "previous",
  date: string,
  amount: number
) {
  row[field] += amount;
  const month = date.slice(0, 7);
  row.months.set(month, (row.months.get(month) ?? 0) + amount);
}

export function compareSpending(
  current: Transaction[],
  previous: Transaction[],
  categories: Map<number, CategoryInfo>,
  group: "category" | "merchant"
) {
  const rows = new Map<string, Breakdown>();
  function add(transactions: Transaction[], field: "amount" | "previous") {
    for (const tx of filterSpendTransactions(
      reportableTransactions(transactions),
      categories
    )) {
      const categoryId = tx.category_id ?? UNCATEGORIZED_ID;
      const payee = tx.payee?.trim() ?? "";
      const name =
        group === "category"
          ? (categories.get(categoryId)?.name ?? "Uncategorized")
          : payee || "Unknown merchant";
      const key =
        group === "category" ? String(categoryId) : payee.toLowerCase();
      const row = rows.get(key) ?? {
        key,
        name,
        categoryId: group === "category" ? categoryId : undefined,
        payee: group === "merchant" ? payee : undefined,
        amount: 0,
        previous: 0,
        months: new Map<string, number>(),
      };
      addBreakdownAmount(row, field, tx.date, tx.to_base);
      rows.set(key, row);
    }
  }
  add(current, "amount");
  add(previous, "previous");
  return [...rows.values()].sort(
    (a, b) => b.amount - a.amount || b.previous - a.previous
  );
}

export function compareIncome(
  current: Transaction[],
  previous: Transaction[],
  categories: Map<number, CategoryInfo>
) {
  const rows = new Map<string, Breakdown & { payments: number }>();
  function add(transactions: Transaction[], field: "amount" | "previous") {
    for (const tx of filterIncomeTxs(
      reportableTransactions(transactions),
      categories
    )) {
      const payee = tx.payee?.trim() ?? "";
      const name = payee || "Unknown source";
      const key = payee.toLowerCase();
      const row = rows.get(key) ?? {
        key,
        name,
        payee,
        amount: 0,
        previous: 0,
        months: new Map<string, number>(),
        payments: 0,
      };
      addBreakdownAmount(row, field, tx.date, -tx.to_base);
      if (field === "amount") row.payments++;
      rows.set(key, row);
    }
  }
  add(current, "amount");
  add(previous, "previous");
  return [...rows.values()].sort(
    (a, b) => b.amount - a.amount || b.previous - a.previous
  );
}

export function spendingPace(
  current: Transaction[],
  prior: { period: ReportPeriod; transactions: Transaction[] }[],
  asOf: Date,
  categories: Map<number, CategoryInfo>
) {
  const through = asOf.getDate();
  const year = asOf.getFullYear();
  const month = asOf.getMonth() + 1;
  const monthDays = new Date(year, month, 0).getDate();
  const throughDate = `${monthKeyOf(year, month)}-${String(through).padStart(2, "0")}`;
  type Merchant = { payee: string; amount: number; previous: number };
  const single = prior.length === 1 ? prior[0].period : null;
  const previousThroughDate = single
    ? `${monthKeyOf(single.year, single.month)}-${String(Math.min(through, new Date(single.year, single.month, 0).getDate())).padStart(2, "0")}`
    : null;
  const categoryAmounts = new Map<
    number,
    { amount: number; previous: number; merchants: Map<string, Merchant> }
  >();

  function daily(
    transactions: Transaction[],
    lastDay: number,
    field: "amount" | "previous"
  ) {
    const totals = Array<number>(lastDay + 1).fill(0);
    let hasActivity = false;
    for (const tx of transactions) {
      if (!isReportableTransaction(tx)) continue;
      hasActivity = true;
      if (classifyCashFlowTransaction(tx, categories) !== "spending") continue;
      const day = Number(tx.date.slice(8, 10));
      if (day < 1 || day > lastDay || !Number.isInteger(day)) continue;
      totals[day] += tx.to_base;
      if (day > through) continue;

      const id = tx.category_id ?? UNCATEGORIZED_ID;
      const row = categoryAmounts.get(id) ?? {
        amount: 0,
        previous: 0,
        merchants: new Map<string, Merchant>(),
      };
      if (single) {
        const payee = tx.payee?.trim() ?? "";
        const key = payee.toLowerCase();
        const merchant = row.merchants.get(key) ?? {
          payee,
          amount: 0,
          previous: 0,
        };
        merchant[field] += tx.to_base;
        row.merchants.set(key, merchant);
      }
      row[field] += tx.to_base;
      categoryAmounts.set(id, row);
    }
    for (let day = 1; day <= lastDay; day++) totals[day] += totals[day - 1];
    return { totals, hasActivity };
  }

  const actual = daily(current, through, "amount").totals;
  const baselines = prior.flatMap(({ period, transactions }) => {
    const { totals, hasActivity } = daily(
      transactions,
      new Date(period.year, period.month, 0).getDate(),
      "previous"
    );
    return hasActivity ? [totals] : [];
  });
  const baselineCount = baselines.length;
  function averageAt(day: number) {
    return (
      baselines.reduce(
        (sum, values) => sum + values[Math.min(day, values.length - 1)],
        0
      ) / baselineCount
    );
  }
  const days = Array.from({ length: through }, (_, index) => {
    const day = index + 1;
    return {
      day,
      actual: actual[day],
      typical: baselineCount ? averageAt(day) : null,
    };
  });
  const typical = days.at(-1)?.typical ?? null;
  const change = typical === null ? 0 : actual[through] - typical;
  const direction = Math.abs(change) < 0.005 ? 0 : Math.sign(change);
  const drivers = baselineCount
    ? Array.from(categoryAmounts, ([categoryId, { amount, previous }]) => ({
        categoryId,
        name:
          categories.get(categoryId)?.name ??
          (categoryId === UNCATEGORIZED_ID
            ? "Uncategorized"
            : "Unknown category"),
        amount,
        previous: previous / baselineCount,
      }))
        .filter(({ amount, previous }) => {
          const delta = amount - previous;
          return (
            Math.abs(delta) >= 0.01 &&
            (!direction || Math.sign(delta) === direction)
          );
        })
        .sort(
          (a, b) =>
            Math.abs(b.amount - b.previous) - Math.abs(a.amount - a.previous)
        )
    : [];
  // Pick the largest contributor in the direction of each displayed change.
  const contributors = new Map<number, Merchant>();
  if (single) {
    for (const row of drivers.slice(0, 3)) {
      const direction = Math.sign(row.amount - row.previous);
      let largest = 0;
      for (const merchant of categoryAmounts
        .get(row.categoryId)!
        .merchants.values()) {
        const contribution = (merchant.amount - merchant.previous) * direction;
        if (contribution > largest && contribution >= 0.005) {
          contributors.set(row.categoryId, merchant);
          largest = contribution;
        }
      }
    }
  }
  return {
    previousThroughDate,
    contributors,
    days,
    throughDate,
    current: actual[through],
    typical,
    baselineCount,
    projected:
      typical === null || through === monthDays
        ? null
        : actual[through] + averageAt(monthDays) - typical,
    drivers,
  };
}
