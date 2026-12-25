import { paycheckNet, type SalaryPlan } from "@/lib/budget/schema";
import {
  inferSalaryCategories,
  paychecksInMonth,
  calculatePaycheck,
} from "@/lib/budget/payroll";
import { classifyCashFlowTransaction } from "./analytics";
import { UNCATEGORIZED_ID, type CategoryInfo } from "./categories";
import type { Transaction } from "./client";
import { isReportableTransaction } from "./report-comparisons";

export type Mode = "Separate" | "Include" | "Hide";
export type Flow = {
  name: string;
  amount: number;
  color: string;
  group?: string;
  kind?: "pay" | "surplus" | "gap" | "refund" | "oneOff";
};
const cents = (n: number) => Math.round(n * 100);
const palette = [
  "var(--chart-3)",
  "#9980da",
  "#e27486",
  "#509ccc",
  "#b19a48",
  "#519f97",
  "#b476ae",
];

export function prepareYear(
  months: Transaction[][],
  through: string,
  categories: Map<number, CategoryInfo>,
  plan: SalaryPlan,
  tags: { id: number; name: string }[]
) {
  const payroll =
    plan.paycheckCategoryId ??
    inferSalaryCategories(categories).paycheckCategoryId;
  const special = new Set(
    tags
      .filter((t) => /^one[ -]?(off|time)$/i.test(t.name.trim()))
      .map((t) => t.id)
  );
  const checks = new Map<
    string,
    { net: number; invested: number; count: number }
  >();
  const samples: number[] = [];
  const year = Number(through.slice(0, 4));
  for (const check of plan.paychecks ?? []) {
    if (check.date > through || check.date.slice(0, 4) !== through.slice(0, 4))
      continue;
    const key = check.date.slice(0, 7);
    const sum = checks.get(key) ?? { net: 0, invested: 0, count: 0 };
    sum.count++;
    if (paycheckNet(check) > 0) samples.push(cents(check.investments));
    sum.net += cents(paycheckNet(check));
    sum.invested += cents(check.investments);
    checks.set(key, sum);
  }
  // Estimate employee contributions only. A median reduces the impact of bonuses.
  samples.sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  const perCheck = samples.length
    ? Math.round(
        (samples[mid] + samples[Math.floor((samples.length - 1) / 2)]) / 2
      )
    : plan.annualSalary > 0
      ? calculatePaycheck(plan, year).deductions.reduce(
          (n, line) =>
            line.type.endsWith("-investment") ? n + cents(line.perCheck) : n,
          0
        )
      : 0;
  let missing = 0;
  const sources = new Map<string, number>();
  const purchases: {
    tx: Transaction;
    name: string;
    special: boolean;
    amount: number;
    index: number;
  }[] = [];
  const conflicts: string[] = [];
  let invested = 0,
    income = 0,
    stubOnly = 0;
  const monthly = months.map((rows, index) => {
    const key = through.slice(0, 5) + String(index + 1).padStart(2, "0");
    const paydays = new Set<string>();
    let deposits = 0,
      received = 0;
    function receive(name: string, amount: number) {
      sources.set(name, (sources.get(name) ?? 0) + amount);
      received += amount;
    }
    for (const tx of rows) {
      if (
        !isReportableTransaction(tx) ||
        tx.date > through ||
        !tx.date.startsWith(key)
      )
        continue;
      const kind = classifyCashFlowTransaction(tx, categories);
      if (!kind) continue;
      const id = tx.category_id ?? UNCATEGORIZED_ID;
      const amount = cents(tx.to_base);
      if (kind === "income") {
        if (id === payroll) {
          paydays.add(tx.date);
          deposits -= amount;
        }
        receive(
          id === payroll
            ? "Paychecks"
            : tx.payee?.trim() || categories.get(id)?.name || "Other income",
          -amount
        );
      } else
        purchases.push({
          tx,
          name: categories.get(id)?.name || "Uncategorized",
          amount,
          index,
          special: tx.tag_ids?.some((id) => special.has(id)) ?? false,
        });
    }
    const check = checks.get(key);
    if (check) {
      // Deductions bypass the bank even when only some stubs are recorded.
      invested += check.invested;
      if (!received && check.net) {
        receive("Paychecks", check.net);
        stubOnly += check.net;
      } else if (deposits !== check.net) conflicts.push(key);
    }
    // A payday can be split between banks. Reconciled deposits need no estimate.
    const scheduled =
      plan.annualSalary > 0 ? paychecksInMonth(plan, year, index + 1) : 0;
    const uncovered =
      deposits > (check?.net ?? 0)
        ? Math.max(
            0,
            Math.min(paydays.size, scheduled || paydays.size) -
              (check?.count ?? 0)
          )
        : 0;
    missing += uncovered;
    income += received;
    return { key, received };
  });
  return {
    estimate: {
      amount: missing * perCheck,
      missing,
      perCheck,
      samples: samples.length,
    },
    sources,
    income,
    invested,
    monthly,
    conflicts,
    stubOnly,
    purchases: purchases.sort(
      (a, b) => Math.abs(b.amount) - Math.abs(a.amount)
    ),
  };
}

export function summarizeYear(
  data: ReturnType<typeof prepareYear>,
  mode: Mode,
  overrides: Set<number>,
  groups?: Map<number, string>
) {
  const totals = new Map<number, { name: string; amount: number }>();
  const monthly = data.monthly.map((m) => ({ ...m, spent: 0 }));
  let oneOff = 0,
    count = 0,
    spent = 0;
  for (const { tx, name, amount, index, special } of data.purchases) {
    const marked = special !== overrides.has(tx.id);
    if (marked) {
      oneOff += amount;
      count++;
      if (mode === "Hide") continue;
    }
    spent += amount;
    monthly[index].spent += amount;
    if (marked && mode === "Separate") continue;
    const id = tx.category_id ?? UNCATEGORIZED_ID;
    const entry = totals.get(id) ?? { name, amount: 0 };
    entry.amount += amount;
    totals.set(id, entry);
  }
  const balance = data.income - spent;
  const left: Flow[] = [],
    right: Flow[] = [];
  function add(
    side: Flow[],
    name: string,
    amount: number,
    color: string,
    kind?: Flow["kind"]
  ) {
    if (amount > 0) side.push({ name, amount, color, kind });
  }
  const sorted = (map: Map<string, number>) =>
    Array.from(map).sort((a, b) => b[1] - a[1]);
  for (const [name, n] of sorted(data.sources))
    add(
      left,
      name,
      n,
      "var(--color-cyan-600)",
      name === "Paychecks" ? "pay" : undefined
    );
  add(right, "Cash surplus", balance, "#39a479", "surplus");
  add(left, "Cash shortfall", -balance, "#db6570", "gap");
  function expense(name: string, n: number, color: string) {
    if (n < 0) add(left, name + " · net refund", -n, "#699f90", "refund");
    else add(right, name, n, color, "oneOff");
  }
  if (mode === "Separate") expense("One-offs", oneOff, "#d56842");
  const colors = new Map<string, string>();
  for (const [id, { name, amount }] of Array.from(totals).sort(
    (a, b) => b[1].amount - a[1].amount
  )) {
    const group = groups && (groups.get(id) ?? "Ungrouped");
    const key = group ?? name;
    if (amount <= 0) {
      expense(name, amount, "");
      continue;
    }
    if (!colors.has(key))
      colors.set(key, palette[colors.size % palette.length]);
    right.push({ name, amount, group, color: colors.get(key)! });
  }
  return { left, right, spent, balance, oneOff, count, monthly };
}

export function combineGroups(rows: Flow[]) {
  const groups = new Map<string, Flow>();
  const result: Flow[] = [];
  for (const r of rows) {
    if (!r.group || r.group === "Ungrouped") {
      result.push(r);
      continue;
    }
    const group = groups.get(r.group);
    if (group) group.amount += r.amount;
    else {
      const row = { ...r, name: r.group };
      groups.set(r.group, row);
      result.push(row);
    }
  }
  return result.sort(
    (a, b) => Number(!!b.kind) - Number(!!a.kind) || b.amount - a.amount
  );
}
