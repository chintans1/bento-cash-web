import {
  defaults,
  eligibleIncome,
  allocation,
  type ReviewSettings,
} from "./review-settings";
import { is401k, limitDeferrals } from "@/lib/budget/deferrals";
import { transactionAccountKey } from "./transaction-state";
import {
  checksPerYear,
  deductionPerCheck,
  round,
  paycheckNet,
  type SalaryPlan,
} from "@/lib/budget/schema";
import {
  checksBeforeMonth,
  inferSalaryCategories,
  paychecksInMonth,
  projectPayroll,
} from "@/lib/budget/payroll";
import { categoryColor } from "./category-colors";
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
  manualMatch?: boolean;
  withheld?: {
    tax: number;
    benefits: number;
    investments: number;
    match: number;
  };
  transactions?: Transaction[];
  kind?:
    | "pay"
    | "match"
    | "surplus"
    | "gap"
    | "refund"
    | "oneOff"
    | "transfer"
    | "paidTax"
    | "tax"
    | "benefit";
};
const cents = (n: number) => Math.round(n * 100);
const TAX_COLOR = "var(--investment-other)";
const BENEFIT_COLOR = "var(--cat-5)";

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round(
    (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2
  );
}

function mergeFlows(a: Flow[], b: Flow[]) {
  const byName = new Map<string, Flow>();
  for (const row of [...a, ...b]) {
    if (row.amount <= 0) continue;
    const existing = byName.get(row.name);
    if (existing) existing.amount += row.amount;
    else byName.set(row.name, { ...row });
  }
  return Array.from(byName.values()).sort((x, y) => y.amount - x.amount);
}

function taxFlows(
  amounts: {
    federal: number;
    stateAndLocal: number;
    socialSecurity: number;
    medicare: number;
  },
  color = TAX_COLOR
): Flow[] {
  const rows: Flow[] = [
    { name: "Federal income tax", amount: amounts.federal, color, kind: "tax" },
    {
      name: "State & local tax",
      amount: amounts.stateAndLocal,
      color,
      kind: "tax",
    },
    {
      name: "Social Security",
      amount: amounts.socialSecurity,
      color,
      kind: "tax",
    },
    { name: "Medicare", amount: amounts.medicare, color, kind: "tax" },
  ];
  return rows
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

function collect(
  index: Map<string, Transaction[]>,
  name: string,
  tx: Transaction
) {
  const rows = index.get(name);
  if (rows) rows.push(tx);
  else index.set(name, [tx]);
}

export function prepareYear(
  months: Transaction[][],
  through: string,
  categories: Map<number, CategoryInfo>,
  plan: SalaryPlan,
  tags: { id: number; name: string }[],
  cashAccounts: ReadonlySet<string> = new Set(),
  currency = "USD",
  settings: ReviewSettings = defaults,
  investmentAccounts: ReadonlySet<string> = new Set()
) {
  const linked = new Map<number, number>();
  const profiles = new Map<number, ReviewSettings["sources"][number]>();
  let explicitPlan: number | undefined;
  for (const source of settings.sources) {
    const ids = source.ids.filter((id) => eligibleIncome(categories.get(id)));
    if (!ids.length) continue;
    for (const id of ids) linked.set(id, ids[0]);
    profiles.set(ids[0], source);
    if (source.basis === "plan") explicitPlan = ids[0];
  }
  const inferred =
    plan.paycheckCategoryId ??
    inferSalaryCategories(categories).paycheckCategoryId;
  const automatic =
    inferred && eligibleIncome(categories.get(inferred)) ? inferred : null;
  const payCategory = explicitPlan ?? automatic;
  if (
    explicitPlan === undefined &&
    ((automatic !== null && linked.has(automatic)) ||
      settings.sources.some((s) => s.basis === "plan"))
  ) {
    plan = {
      ...plan,
      paychecks: [],
      annualSalary: 0,
      employerMatchPerPaycheck: 0,
    };
  }
  const special = new Set(
    tags
      .filter((t) => /^one[ -]?(off|time)$/i.test(t.name.trim()))
      .map((t) => t.id)
  );
  const destinations = new Map<number, string>();
  for (const tag of tags) {
    const name = /^investment:\s*(.+)$/i.exec(tag.name.trim())?.[1]?.trim();
    if (name) destinations.set(tag.id, name);
  }
  const transferRows = new Map<string, Transaction[]>();
  const transfers = new Map<string, number>();
  const checks = new Map<
    string,
    {
      net: number;
      invested: number;
      federal: number;
      stateAndLocal: number;
      socialSecurity: number;
      medicare: number;
      benefits: number;
      count: number;
    }
  >();
  const samples: number[] = [];
  const taxSamples: {
    federal: number;
    stateAndLocal: number;
    socialSecurity: number;
    medicare: number;
  }[] = [];
  const benefitSamples: number[] = [];
  const year = Number(through.slice(0, 4));
  for (const check of plan.paychecks ?? []) {
    if (check.date > through || check.date.slice(0, 4) !== through.slice(0, 4))
      continue;
    const key = check.date.slice(0, 7);
    const sum = checks.get(key) ?? {
      net: 0,
      invested: 0,
      federal: 0,
      stateAndLocal: 0,
      socialSecurity: 0,
      medicare: 0,
      benefits: 0,
      count: 0,
    };
    const inv = cents(check.investments);
    const fed = cents(check.federal);
    const state = cents(check.stateAndLocal);
    const ss = cents(check.socialSecurity);
    const med = cents(check.medicare);
    const ben = Math.max(0, cents(check.pretax) + cents(check.posttax) - inv);
    sum.count++;
    if (paycheckNet(check) > 0) {
      samples.push(inv);
      taxSamples.push({
        federal: fed,
        stateAndLocal: state,
        socialSecurity: ss,
        medicare: med,
      });
      benefitSamples.push(ben);
    }
    sum.net += cents(paycheckNet(check));
    sum.invested += inv;
    sum.federal += fed;
    sum.stateAndLocal += state;
    sum.socialSecurity += ss;
    sum.medicare += med;
    sum.benefits += ben;
    checks.set(key, sum);
  }
  // Estimate employee contributions only. A median reduces the impact of bonuses.
  const weights = new Map<string, number>();
  const benefitWeights = new Map<string, number>();
  if (plan.annualSalary > 0) {
    const gross = round(plan.annualSalary / checksPerYear[plan.schedule]);
    for (const line of plan.deductions) {
      const perCheck = deductionPerCheck(line, gross);
      if (line.type.endsWith("-investment") && perCheck > 0)
        weights.set(
          line.label,
          (weights.get(line.label) ?? 0) + cents(perCheck)
        );
      else if (
        (line.type === "benefit" || line.type === "pretax-benefit") &&
        perCheck > 0
      )
        benefitWeights.set(
          line.label,
          (benefitWeights.get(line.label) ?? 0) + cents(perCheck)
        );
    }
  }
  const perCheck = samples.length
    ? median(samples)
    : Array.from(weights.values()).reduce((a, b) => a + b, 0);
  let missing = 0;
  let recordedChecks = 0;
  const recordedTax = {
    federal: 0,
    stateAndLocal: 0,
    socialSecurity: 0,
    medicare: 0,
  };
  let recordedBenefitsTotal = 0;
  const planTaxes = new Map<string, number>();
  const planBenefits = new Map<string, number>();
  // Null is reserved for pay stubs without a configured payroll category.
  const sources = new Map<
    number | null,
    Flow & { transactions: Transaction[] }
  >();
  const purchases: {
    tx: Transaction;
    name: string;
    bucket: "spending" | "tax" | "saving";
    special: boolean;
    amount: number;
    index: number;
  }[] = [];
  const conflicts: string[] = [];
  let invested = 0,
    income = 0,
    stubOnly = 0;
  // Investment accounts can mirror contributions already represented by payroll.
  // Keep unrelated income (including dividends) and unmatched amounts intact.
  const mirrors = new Map<
    number,
    { total: number; rows: { tx: Transaction; index: number }[] }
  >();
  const monthly = months.map((rows, index) => {
    const key = through.slice(0, 5) + String(index + 1).padStart(2, "0");
    let transferred = 0;
    const paydays = new Set<string>();
    let deposits = 0,
      received = 0;
    function receive(id: number | null, amount: number, tx?: Transaction) {
      let source = sources.get(id);
      if (!source) {
        const profile = id === null ? undefined : profiles.get(id);
        const payroll =
          id === payCategory && (!profile || profile.basis === "plan");
        const withheld =
          profile?.basis === "net"
            ? {
                tax: cents(profile.tax),
                benefits: cents(profile.benefits),
                investments: cents(profile.investments),
                match: cents(profile.match),
              }
            : undefined;
        const name = id === null ? undefined : categories.get(id)?.name;
        source = {
          withheld,
          name:
            profile?.name || name || (payroll ? "Paychecks" : "Uncategorized"),
          amount: 0,
          kind: payroll ? "pay" : undefined,
          color: "var(--sidebar-primary)",
          transactions: [],
        };
        sources.set(id, source);
      }
      source.amount += amount;
      if (tx) source.transactions.push(tx);
      received += amount;
    }
    for (const tx of rows) {
      if (
        !isReportableTransaction(tx) ||
        tx.date > through ||
        !tx.date.startsWith(key)
      )
        continue;
      // Count only the cash debit, including transfers excluded from spending.
      if (destinations.size && Number.isFinite(tx.to_base) && tx.to_base > 0) {
        const target = tx.tag_ids?.filter((id) => destinations.has(id));
        const account = transactionAccountKey(tx);
        if (cashAccounts.has(account) && target?.length === 1) {
          const name = destinations.get(target[0])!;
          const debit = cents(tx.to_base);
          collect(transferRows, name, tx);
          transferred += debit;
          transfers.set(name, (transfers.get(name) ?? 0) + debit);
          continue;
        }
      }
      const kind = classifyCashFlowTransaction(tx, categories);
      if (!kind) continue;
      const id = tx.category_id ?? UNCATEGORIZED_ID;
      const amount = cents(tx.to_base);
      if (kind === "income") {
        const sourceId = linked.get(id) ?? id;
        const profile = profiles.get(sourceId);
        if (
          investmentAccounts.size &&
          (sourceId === payCategory || profile?.basis === "net") &&
          investmentAccounts.has(transactionAccountKey(tx))
        ) {
          const mirror = mirrors.get(sourceId) ?? { total: 0, rows: [] };
          mirror.total -= amount;
          mirror.rows.push({ tx, index });
          mirrors.set(sourceId, mirror);
          continue;
        }
        if (sourceId === payCategory) {
          paydays.add(tx.date);
          deposits -= amount;
        }
        receive(sourceId, -amount, tx);
      } else
        purchases.push({
          tx,
          name: categories.get(id)?.name || "Uncategorized",
          amount,
          index,
          bucket:
            settings.allocations[id] ??
            allocation(categories.get(id)?.name ?? ""),
          special: tx.tag_ids?.some((id) => special.has(id)) ?? false,
        });
    }
    const check = checks.get(key);
    if (check) {
      // Deductions bypass the bank even when only some stubs are recorded.
      invested += check.invested;
      recordedTax.federal += check.federal;
      recordedTax.stateAndLocal += check.stateAndLocal;
      recordedTax.socialSecurity += check.socialSecurity;
      recordedTax.medicare += check.medicare;
      recordedBenefitsTotal += check.benefits;
      recordedChecks += check.count;
      if ((!received || (payCategory !== null && !deposits)) && check.net) {
        receive(payCategory, check.net);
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
    if (uncovered > 0 && plan.annualSalary > 0) {
      const priorChecks =
        checksBeforeMonth(plan, year, index + 1) + (check?.count ?? 0);
      const projectedMonth = projectPayroll(plan, year, uncovered, priorChecks);
      for (const line of projectedMonth.deductions) {
        const lineCents = cents(line.monthly);
        if (lineCents <= 0) continue;
        if (line.taxKind) {
          planTaxes.set(
            line.label,
            (planTaxes.get(line.label) ?? 0) + lineCents
          );
        } else if (line.type === "benefit" || line.type === "pretax-benefit") {
          planBenefits.set(
            line.label,
            (planBenefits.get(line.label) ?? 0) + lineCents
          );
        }
      }
    }
    missing += uncovered;
    income += received;
    return { key, received, transferred };
  });
  // Stubs record a combined amount. Cap the inferred 401(k) share only,
  // never reducing the total below what the user actually recorded.
  const projected = missing * perCheck;
  const payroll = splitPayroll(invested + projected, weights);
  const deferrals = payroll.filter((row) => is401k(row.name));
  const capped =
    currency.toUpperCase() === "USD"
      ? limitDeferrals(
          year,
          deferrals.map((row) => row.amount)
        )
      : null;
  if (capped) {
    capped.allowed.forEach((amount, i) => {
      deferrals[i].amount = amount;
    });
    if (capped.excess > projected)
      payroll.push({
        name: "Unallocated payroll",
        amount: capped.excess - projected,
        color: "var(--investment-other)",
      });
  }
  for (const [id, { total, rows }] of mirrors) {
    const source = sources.get(id);
    const profile = profiles.get(id);
    const contribution =
      source?.withheld?.investments ??
      (id === payCategory
        ? invested + Math.max(0, projected - (capped?.excess ?? 0))
        : 0);
    if (source && contribution === total) continue;
    const fallback = source ?? {
      name: profile?.name ?? categories.get(id)?.name ?? "Paychecks",
      amount: 0,
      color: "var(--sidebar-primary)",
      transactions: [] as Transaction[],
      kind: id === payCategory ? ("pay" as const) : undefined,
    };
    for (const { tx, index } of rows) {
      fallback.transactions.push(tx);
      monthly[index].received -= cents(tx.to_base);
    }
    fallback.amount += total;
    income += total;
    sources.set(id, fallback);
  }
  const recordedTaxes = taxFlows(recordedTax);
  const estimatedTaxes: Flow[] =
    missing > 0
      ? taxSamples.length > 0
        ? taxFlows({
            federal: missing * median(taxSamples.map((s) => s.federal)),
            stateAndLocal:
              missing * median(taxSamples.map((s) => s.stateAndLocal)),
            socialSecurity:
              missing * median(taxSamples.map((s) => s.socialSecurity)),
            medicare: missing * median(taxSamples.map((s) => s.medicare)),
          })
        : Array.from(planTaxes, ([name, amount]) => ({
            name,
            amount,
            color: TAX_COLOR,
            kind: "tax" as const,
          }))
            .filter((row) => row.amount > 0)
            .sort((a, b) => b.amount - a.amount)
      : [];
  const taxes = mergeFlows(recordedTaxes, estimatedTaxes);

  const recordedBenefits = splitPayroll(
    recordedBenefitsTotal,
    benefitWeights,
    "Payroll benefits",
    BENEFIT_COLOR,
    "benefit"
  );
  const estimatedBenefits: Flow[] =
    missing > 0
      ? benefitSamples.length > 0
        ? splitPayroll(
            missing * median(benefitSamples),
            benefitWeights,
            "Payroll benefits",
            BENEFIT_COLOR,
            "benefit"
          )
        : Array.from(planBenefits, ([name, amount]) => ({
            name,
            amount,
            color: BENEFIT_COLOR,
            kind: "benefit" as const,
          }))
            .filter((row) => row.amount > 0)
            .sort((a, b) => b.amount - a.amount)
      : [];
  const benefits = mergeFlows(recordedBenefits, estimatedBenefits);

  const matchPerCheck = cents(plan.employerMatchPerPaycheck ?? 0);
  const coveredChecks = recordedChecks + missing;
  const employerMatch = {
    amount: matchPerCheck * coveredChecks,
    perCheck: matchPerCheck,
    checks: coveredChecks,
  };
  const sumAmounts = (rows: Flow[]) => rows.reduce((n, r) => n + r.amount, 0);

  return {
    automatic,
    settings,
    payroll: payroll.filter((row) => row.amount > 0),
    deferralLimit: capped?.limit,
    estimate: {
      amount: Math.max(0, projected - (capped?.excess ?? 0)),
      missing,
      perCheck,
      samples: samples.length,
    },
    gross: {
      recordedTaxes,
      taxes,
      recordedBenefits,
      benefits,
      employerMatch,
      estimatedTaxTotal: sumAmounts(estimatedTaxes),
      estimatedBenefitTotal: sumAmounts(estimatedBenefits),
    },
    weights,
    transfers,
    transferRows,
    transferred: monthly.reduce((sum, m) => sum + m.transferred, 0),
    sources: Array.from(sources.values()).sort((a, b) => b.amount - a.amount),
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
  const totals = new Map<
    number,
    {
      name: string;
      amount: number;
      transactions: Transaction[];
      bucket: (typeof data.purchases)[number]["bucket"];
    }
  >();
  const oneOffRows: Transaction[] = [];
  const monthly = data.monthly.map((m) => ({ ...m, spent: 0, spending: 0 }));
  let oneOff = 0,
    count = 0,
    spent = 0;
  for (const { tx, name, amount, index, special, bucket } of data.purchases) {
    const marked = bucket === "spending" && special !== overrides.has(tx.id);
    if (marked) {
      oneOff += amount;
      count++;
      if (mode === "Hide") continue;
    }
    spent += amount;
    monthly[index].spent += amount;
    if (bucket === "spending") monthly[index].spending += amount;
    if (marked && mode === "Separate") {
      oneOffRows.push(tx);
      continue;
    }
    const id = tx.category_id ?? UNCATEGORIZED_ID;
    const entry = totals.get(id) ?? {
      name,
      amount: 0,
      transactions: [],
      bucket,
    };
    entry.transactions.push(tx);
    entry.amount += amount;
    totals.set(id, entry);
  }
  const balance = data.income - spent - data.transferred;
  const left: Flow[] = data.sources.filter((source) => source.amount > 0),
    right: Flow[] = [];
  function add(
    side: Flow[],
    name: string,
    amount: number,
    color: string,
    kind?: Flow["kind"],
    transactions?: Transaction[]
  ) {
    if (amount > 0) side.push({ name, amount, color, kind, transactions });
  }
  add(right, "Cash surplus", balance, "var(--positive)", "surplus");
  add(left, "Cash shortfall", -balance, "var(--negative)", "gap");
  for (const [name, n] of Array.from(data.transfers).sort(
    (a, b) => b[1] - a[1]
  ))
    add(
      right,
      name,
      n,
      "var(--investment-brokerage)",
      "transfer",
      data.transferRows.get(name)
    );
  function refund(name: string, n: number, rows: Transaction[]) {
    add(left, name + " (net refund)", -n, "var(--positive)", "refund", rows);
  }
  if (mode === "Separate") {
    if (oneOff < 0) refund("One-offs", oneOff, oneOffRows);
    else
      add(right, "One-offs", oneOff, "var(--series-1)", "oneOff", oneOffRows);
  }
  let paidTax = 0,
    savedTransfers = 0;
  for (const [id, { name, amount, transactions, bucket }] of Array.from(
    totals
  ).sort((a, b) => b[1].amount - a[1].amount)) {
    if (bucket === "tax") paidTax += amount;
    if (bucket === "saving") savedTransfers += amount;
    const group = groups && (groups.get(id) ?? "Ungrouped");
    if (amount < 0) refund(name, amount, transactions);
    if (amount > 0)
      right.push({
        name,
        amount,
        group,
        kind:
          bucket === "tax"
            ? "paidTax"
            : bucket === "saving"
              ? "transfer"
              : undefined,
        transactions,
        color: categoryColor(name),
      });
  }
  return {
    left,
    right,
    paidTax,
    savedTransfers,
    spent,
    balance,
    oneOff,
    count,
    monthly,
  };
}

export function combineGroups(rows: Flow[]) {
  type Branch = Flow & { items: Flow[] };
  const groups = new Map<string, Branch>();
  const result: Branch[] = [];
  for (const r of rows) {
    if (!r.group || r.group === "Ungrouped") {
      result.push({ ...r, items: [r] });
      continue;
    }
    const group = groups.get(r.group);
    if (group) {
      group.amount += r.amount;
      group.items.push(r);
    } else {
      const row = { ...r, name: r.group, items: [r] };
      groups.set(r.group, row);
      result.push(row);
    }
  }
  return result.sort(
    (a, b) => Number(!!b.kind) - Number(!!a.kind) || b.amount - a.amount
  );
}

// Round cumulative shares so the labeled deductions sum to the exact stub total.
export function splitPayroll(
  amount: number,
  weights: Map<string, number>,
  fallbackName = "Payroll investments",
  color = "var(--investment-deferred)",
  kind?: Flow["kind"]
): Flow[] {
  if (!amount) return [];
  const total = Array.from(weights.values()).reduce((a, b) => a + b, 0);
  if (!total)
    return [
      {
        name: fallbackName,
        amount,
        color,
        kind,
      },
    ];
  let cumulative = 0,
    assigned = 0;
  const result: Flow[] = [];
  for (const [name, n] of weights) {
    cumulative += n;
    const next = Math.round(amount * (cumulative / total));
    if (next > assigned)
      result.push({
        name,
        amount: next - assigned,
        color,
        kind,
      });
    assigned = next;
  }
  return result;
}

// Annual amounts belong only to the source whose net deposits they supplement.
export function additionalPayroll(left: Flow[]) {
  const taxes: Flow[] = [],
    benefits: Flow[] = [],
    investments: Flow[] = [],
    matches: Flow[] = [];
  let added = 0;
  const sources = left.map((row) => {
    if (!row.withheld) return row;
    const { tax, benefits: cost, investments: saved, match } = row.withheld;
    if (tax)
      taxes.push({
        name: row.name + " withholding",
        amount: tax,
        color: TAX_COLOR,
        kind: "tax",
      });
    if (cost)
      benefits.push({
        name: row.name + " benefits",
        amount: cost,
        color: BENEFIT_COLOR,
        kind: "benefit",
      });
    if (saved)
      investments.push({
        name: row.name + " investments",
        amount: saved,
        color: "var(--investment-deferred)",
      });
    if (match)
      matches.push({
        manualMatch: true,
        name: row.name + " match",
        amount: match,
        color: "var(--investment-tax-free)",
        kind: "match",
      });
    added += tax + cost + saved + match;
    return { ...row, amount: row.amount + tax + cost + saved };
  });
  return {
    sources: [...sources, ...matches],
    taxes,
    benefits,
    investments: [...investments, ...matches],
    added,
  };
}
