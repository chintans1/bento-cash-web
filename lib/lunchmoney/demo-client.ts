import { paymentHistory } from "./recurring-history";
import type {
  User,
  Category,
  ManualAccount,
  PlaidAccount,
  RecurringItem,
  AlignedSummaryResponse,
  Transaction,
  Tag,
} from "@lunch-money/lunch-money-js-v2";
import type {
  LMClient,
  BalanceHistoryAccount,
  CategoriesResponse,
  TransactionPatch,
  TransactionsResponse,
  SplitParts,
  GroupInput,
} from "./client";
import { ACCOUNT_ACTIVITY_PAGE_SIZE } from "./client";
import { recurringOnlyBudgetCandidates } from "./monthly-budget";
import {
  splitCategoryError,
  splitError,
  groupError,
} from "./transaction-structure";

// ── Fixture builders ─────────────────────────────────────────────────────────

/**
 * Demo objects are assembled from complete defaults plus a checked partial,
 * rather than cast into shape with `as unknown as T`.
 *
 * The casts switched the type checker off in the one place the app fabricates
 * LM-shaped data, so a field that didn't exist compiled without complaint —
 * the old DEMO_USER carried `user_id` and `user_name`, which `User` has never
 * had, and demo transactions were missing `to_base` entirely. A builder keeps
 * the fixtures as short as the casts did while checking what they supply
 * against the real schema.
 */
const TS = "2025-01-01T00:00:00.000Z";

function demoCategory(seed: Pick<Category, "id" | "name">): Category {
  return {
    description: null,
    is_income: seed.name === "Paycheck",
    exclude_from_budget: false,
    exclude_from_totals: false,
    created_at: TS,
    updated_at: TS,
    group_id: null,
    is_group: false,
    archived: false,
    archived_at: null,
    order: null,
    collapsed: false,
    ...seed,
  };
}

function demoAccount(
  seed: Pick<
    ManualAccount,
    | "id"
    | "name"
    | "display_name"
    | "institution_name"
    | "type"
    | "subtype"
    | "balance"
    | "to_base"
  >
): ManualAccount {
  return {
    currency: "usd",
    balance_as_of: "2025-01-20",
    status: "active",
    closed_on: null,
    external_id: null,
    exclude_from_transactions: false,
    created_by_name: "Alex Demo",
    created_at: TS,
    updated_at: TS,
    ...seed,
  };
}

function demoPlaidAccount(
  seed: Pick<
    PlaidAccount,
    | "id"
    | "name"
    | "display_name"
    | "type"
    | "subtype"
    | "mask"
    | "institution_name"
    | "balance"
    | "to_base"
  >
): PlaidAccount {
  return {
    plaid_item_id: "demo-plaid-item",
    date_linked: "2025-01-01",
    linked_by_name: "Alex Demo",
    status: "active",
    allow_transaction_modifications: true,
    limit: 15000,
    currency: "usd",
    balance_last_update: TS,
    import_start_date: "2025-01-01",
    last_import: TS,
    last_fetch: TS,
    plaid_last_successful_update: TS,
    ...seed,
  };
}

function demoRecurring(seed: {
  id: number;
  payee: string;
  amount: string;
  day: number;
  status?: RecurringItem["status"];
}): RecurringItem {
  return {
    id: seed.id,
    description: null,
    status: seed.status ?? "reviewed",
    transaction_criteria: {
      start_date: null,
      end_date: null,
      granularity: "month",
      quantity: 1,
      anchor_date: `2025-01-${String(seed.day).padStart(2, "0")}`,
      payee: seed.payee,
      amount: seed.amount,
      to_base: parseFloat(seed.amount),
      currency: "usd",
      plaid_account_id: null,
      manual_account_id: null,
    },
    overrides: {},
    matches: null,
    created_by: 99999,
    created_at: TS,
    updated_at: TS,
    source: "manual",
  };
}

function demoTag(
  seed: Pick<Tag, "id" | "name" | "text_color" | "background_color">
): Tag {
  return {
    description: null,
    archived: false,
    archived_at: null,
    created_at: TS,
    updated_at: TS,
    ...seed,
  };
}

function demoTransaction(
  seed: Pick<
    Transaction,
    "id" | "date" | "payee" | "amount" | "category_id" | "notes"
  > & {
    recurring_id?: number | null;
    status?: Transaction["status"];
    is_pending?: boolean;
    manual_account_id?: number | null;
    plaid_account_id?: number | null;
    tag_ids?: number[];
    source?: Transaction["source"];
  }
): Transaction {
  return {
    currency: "usd",
    // Every analytics figure sums `to_base`, so a demo transaction without one
    // would contribute nothing at all to the numbers it is meant to populate.
    to_base: parseFloat(seed.amount),
    recurring_id: null,
    original_name: null,
    plaid_account_id: null,
    manual_account_id: null,
    external_id: null,
    tag_ids: [],
    status: "reviewed",
    is_pending: false,
    created_at: `${seed.date}T12:00:00.000Z`,
    updated_at: `${seed.date}T12:00:00.000Z`,
    split_parent_id: null,
    is_group_parent: false,
    group_parent_id: null,
    source: "manual",
    ...seed,
  };
}

// ── Static demo data ─────────────────────────────────────────────────────────

const DEMO_USER: User = {
  id: 99999,
  account_id: 99999,
  name: "Alex Demo",
  email: "demo@bentocash.app",
  primary_currency: "usd",
  api_key_label: "Demo Mode",
  budget_name: "Demo Budget",
};

const DEMO_CATEGORIES: Category[] = [
  ...[
    { id: 1, name: "Food & Dining" },
    { id: 2, name: "Shopping" },
    { id: 3, name: "Transportation" },
    { id: 4, name: "Entertainment" },
    { id: 5, name: "Health & Fitness" },
  ].map(demoCategory),
  {
    ...demoCategory({ id: 11, name: "Home" }),
    is_group: true,
    children: [
      {
        ...demoCategory({ id: 9, name: "Rent" }),
        group_id: 11,
        is_group: false,
        collapsed: false,
      },
      {
        ...demoCategory({ id: 6, name: "Utilities" }),
        group_id: 11,
        is_group: false,
        collapsed: false,
      },
    ],
  },
  ...[
    { id: 7, name: "Travel" },
    { id: 8, name: "Personal Care" },
    { id: 10, name: "Paycheck" },
  ].map(demoCategory),
];

const DEMO_ACCOUNTS: ManualAccount[] = [
  {
    id: 1001,
    name: "Total Checking",
    display_name: "Chase Total Checking",
    institution_name: "Chase",
    type: "cash" as const,
    subtype: "checking",
    balance: "8347.62",
    to_base: 8347.62,
  },
  {
    id: 1002,
    name: "High-Yield Savings",
    display_name: "Ally High-Yield Savings",
    institution_name: "Ally",
    type: "cash" as const,
    subtype: "savings",
    balance: "15200.00",
    to_base: 15200.0,
  },
  {
    id: 1003,
    name: "Sapphire Preferred",
    display_name: "Chase Sapphire Preferred",
    institution_name: "Chase",
    type: "credit" as const,
    subtype: "credit card",
    balance: "2341.50",
    to_base: 2341.5,
  },
  {
    id: 1004,
    name: "401k",
    display_name: "Vanguard 401k",
    institution_name: "Vanguard",
    type: "investment" as const,
    subtype: "401k",
    balance: "30250.00",
    to_base: 30250,
  },
  {
    id: 1005,
    name: "Roth IRA",
    display_name: "Fidelity Roth IRA",
    institution_name: "Fidelity",
    type: "investment" as const,
    subtype: "roth ira",
    balance: "12000.00",
    to_base: 12000,
  },
  {
    id: 1006,
    name: "Brokerage",
    display_name: "Individual brokerage",
    institution_name: "Fidelity",
    type: "investment" as const,
    subtype: "brokerage",
    balance: "6000.00",
    to_base: 6000,
  },
].map(demoAccount);

const DEMO_PLAID_ACCOUNTS: PlaidAccount[] = [
  {
    id: 1101,
    name: "Gold Card",
    display_name: "Amex Gold",
    type: "credit",
    subtype: "credit card",
    mask: "1008",
    institution_name: "American Express",
    balance: "1284.62",
    to_base: 1284.62,
  },
].map(demoPlaidAccount);

const DEMO_RECURRING: RecurringItem[] = [
  { id: 2001, payee: "Landlord", amount: "2100.00", day: 1 },
  { id: 2002, payee: "Netflix", amount: "15.99", day: 7 },
  { id: 2003, payee: "Spotify", amount: "9.99", day: 7 },
  { id: 2004, payee: "Con Edison", amount: "145.00", day: 10 },
  { id: 2005, payee: "Planet Fitness", amount: "24.99", day: 9 },
  {
    id: 2006,
    payee: "AT&T",
    amount: "89.00",
    day: 28,
    status: "suggested" as const,
  },
].map(demoRecurring);

const DEMO_TAGS: Tag[] = [
  {
    id: 3001,
    name: "Groceries",
    text_color: "#166534",
    background_color: "#dcfce7",
  },
  {
    id: 3002,
    name: "Work",
    text_color: "#1e40af",
    background_color: "#dbeafe",
  },
  {
    id: 3003,
    name: "Vacation",
    text_color: "#9a3412",
    background_color: "#ffedd5",
  },
  {
    id: 3004,
    name: "Subscription",
    text_color: "#6b21a8",
    background_color: "#f3e8ff",
  },
].map(demoTag);

const DEMO_TAG_IDS_BY_PAYEE = new Map<string, number[]>([
  ["Whole Foods", [3001]],
  ["Trader Joe's", [3001]],
  ["Freelance Design", [3002]],
  ["Delta Airlines", [3003]],
  ["Netflix", [3004]],
  ["Spotify", [3004]],
]);

const DEMO_CATEGORY_BUDGETS = new Map([
  [1, 600],
  [2, 350],
  [3, 200],
  [4, 85],
  [5, 280],
  [6, 200],
  [9, 2100],
]);

// Deterministic per-(year, month, index) so navigation is consistent.
function seededRandom(year: number, month: number, index: number): number {
  const x = Math.sin(year * 374761 + month * 1234567 + index * 97531) * 1e9;
  return x - Math.floor(x); // [0, 1)
}

function randAmount(
  min: number,
  max: number,
  year: number,
  month: number,
  index: number
): string {
  return (min + seededRandom(year, month, index) * (max - min)).toFixed(2);
}

type TxTemplate = {
  payee: string;
  min: number;
  max: number;
  category_id: number | null;
  day: number;
  notes: string | null;
  recurring_id?: number;
};

const TX_TEMPLATES: TxTemplate[] = [
  // Housing
  {
    payee: "Landlord",
    min: 2100,
    max: 2100,
    category_id: 9,
    day: 1,
    notes: "Monthly rent",
    recurring_id: 2001,
  },
  // Income — salary fixed, freelance varies
  {
    payee: "ACME Corp",
    min: -2850,
    max: -2850,
    category_id: 10,
    day: 1,
    notes: "Paycheck",
  },
  {
    payee: "ACME Corp",
    min: -2850,
    max: -2850,
    category_id: 10,
    day: 15,
    notes: "Paycheck",
  },
  {
    payee: "Freelance Design",
    min: -200,
    max: -1400,
    category_id: null,
    day: 20,
    notes: null,
  },
  // Food & Dining
  {
    payee: "Whole Foods",
    min: 70,
    max: 175,
    category_id: 1,
    day: 3,
    notes: null,
  },
  { payee: "Chipotle", min: 9, max: 22, category_id: 1, day: 5, notes: null },
  { payee: "Starbucks", min: 5, max: 14, category_id: 1, day: 7, notes: null },
  {
    payee: "Trader Joe's",
    min: 50,
    max: 140,
    category_id: 1,
    day: 9,
    notes: null,
  },
  {
    payee: "Nobu Restaurant",
    min: 80,
    max: 240,
    category_id: 1,
    day: 12,
    notes: "Date night",
  },
  { payee: "Starbucks", min: 5, max: 13, category_id: 1, day: 16, notes: null },
  {
    payee: "Whole Foods",
    min: 60,
    max: 150,
    category_id: 1,
    day: 18,
    notes: null,
  },
  { payee: "Chipotle", min: 10, max: 25, category_id: 1, day: 21, notes: null },
  { payee: "Starbucks", min: 6, max: 16, category_id: 1, day: 24, notes: null },
  { payee: "Chipotle", min: 8, max: 20, category_id: 1, day: 26, notes: null },
  {
    payee: "Whole Foods",
    min: 80,
    max: 160,
    category_id: 1,
    day: 28,
    notes: null,
  },
  // Shopping
  { payee: "Amazon", min: 30, max: 220, category_id: 2, day: 4, notes: null },
  { payee: "Target", min: 25, max: 130, category_id: 2, day: 8, notes: null },
  {
    payee: "IKEA",
    min: 40,
    max: 320,
    category_id: 2,
    day: 11,
    notes: "New bookshelf",
  },
  { payee: "H&M", min: 30, max: 110, category_id: 2, day: 14, notes: null },
  { payee: "Amazon", min: 50, max: 280, category_id: 2, day: 19, notes: null },
  { payee: "Target", min: 35, max: 120, category_id: 2, day: 23, notes: null },
  { payee: "Zara", min: 50, max: 200, category_id: 2, day: 27, notes: null },
  // Transportation
  { payee: "Uber", min: 12, max: 55, category_id: 3, day: 6, notes: null },
  { payee: "Lyft", min: 10, max: 40, category_id: 3, day: 13, notes: null },
  { payee: "Uber", min: 18, max: 60, category_id: 3, day: 22, notes: null },
  // Entertainment — subscriptions fixed, Apple varies
  {
    payee: "Netflix",
    min: 15.99,
    max: 15.99,
    category_id: 4,
    day: 7,
    notes: null,
    recurring_id: 2002,
  },
  {
    payee: "Spotify",
    min: 9.99,
    max: 9.99,
    category_id: 4,
    day: 7,
    notes: null,
    recurring_id: 2003,
  },
  {
    payee: "Apple",
    min: 9.99,
    max: 29.99,
    category_id: 4,
    day: 20,
    notes: null,
  },
  // Health & Fitness
  {
    payee: "CVS Pharmacy",
    min: 15,
    max: 90,
    category_id: 5,
    day: 8,
    notes: null,
  },
  {
    payee: "Planet Fitness",
    min: 24.99,
    max: 24.99,
    category_id: 5,
    day: 9,
    notes: null,
    recurring_id: 2005,
  },
  {
    payee: "Equinox",
    min: 150,
    max: 220,
    category_id: 5,
    day: 25,
    notes: null,
  },
  // Utilities
  {
    payee: "Con Edison",
    min: 85,
    max: 210,
    category_id: 6,
    day: 10,
    notes: null,
    recurring_id: 2004,
  },
  {
    payee: "AT&T",
    min: 89,
    max: 89,
    category_id: 6,
    day: 28,
    notes: null,
    recurring_id: 2006,
  },
  // Travel — sporadic; some months nothing, some months a flight
  {
    payee: "Delta Airlines",
    min: 0,
    max: 650,
    category_id: 7,
    day: 15,
    notes: "Round trip NYC–Miami",
  },
  // Personal Care
  {
    payee: "Walgreens",
    min: 12,
    max: 75,
    category_id: 8,
    day: 17,
    notes: null,
  },
  { payee: "Sephora", min: 25, max: 140, category_id: 8, day: 26, notes: null },
];

const DEMO_HISTORY_MONTHS = 24;

/**
 * Two years of month-end balances for the demo accounts, walked backwards from
 * the balances above: each account drifts by a fixed monthly trend plus a
 * seeded wobble, so the net worth curve rises the way a real one does without
 * being a straight line. Generated relative to today, so the demo always has
 * history right up to the current month.
 */
function demoBalanceHistory(): BalanceHistoryAccount[] {
  // Monthly drift as a fraction of the account's current balance. Savings and
  // the 401k grow, the card balance stays roughly flat.
  const TREND: Record<number, number> = {
    1001: 0.004,
    1002: 0.012,
    1003: 0.0,
    1004: 0.018,
    1005: 0.009,
    1006: 0.003,
    1101: 0,
  };

  const now = new Date();
  const months: string[] = [];
  for (let back = DEMO_HISTORY_MONTHS - 1; back >= 0; back--) {
    const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
    months.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    );
  }

  return [...DEMO_ACCOUNTS, ...DEMO_PLAID_ACCOUNTS].map<BalanceHistoryAccount>(
    (account) => ({
      source:
        "plaid_item_id" in account
          ? { type: "plaid", plaid_account_id: account.id }
          : { type: "manual", manual_account_id: account.id },
      balances: months.map((month, i) => {
        const back = months.length - 1 - i;
        const trend = (1 + TREND[account.id]) ** -back;
        const wobble = 0.97 + seededRandom(account.id, i, 3) * 0.06;
        const balance = account.to_base * trend * (back === 0 ? 1 : wobble);
        return {
          // The newest month is the API's ephemeral "current" snapshot: today's
          // balance, with no stored entry — and so no id — behind it.
          ...(back === 0
            ? { type: "current" as const }
            : { type: "historical" as const, id: account.id * 100 + i }),
          month,
          balance: balance.toFixed(4),
          currency: "usd",
          to_base: Number(balance.toFixed(2)),
          crypto_balance: null,
        };
      }),
    })
  );
}

// ── Factory ──────────────────────────────────────────────────────────────────

export function createDemoClient(): LMClient {
  const monthlyBudgetOverrides = new Map<string, number>();
  const transactionOverrides = new Map<number, TransactionPatch>();
  const knownTransactions = new Map<number, Transaction>();
  const structured = new Map<number, Transaction>();
  const deletedIds = new Set<number>();
  let nextStructureId = 9_000_000_000;

  function currentTransaction(id: number): Transaction {
    if (deletedIds.has(id)) throw new Error(`Unknown demo transaction: ${id}`);
    const transaction = structured.get(id) ?? knownTransactions.get(id);
    if (!transaction) throw new Error(`Unknown demo transaction: ${id}`);
    const current = { ...transaction, ...transactionOverrides.get(id) };
    return current.children
      ? {
          ...current,
          children: current.children.map((child) => ({
            ...child,
            ...transactionOverrides.get(child.id),
          })),
        }
      : current;
  }

  function splitDemo(
    id: number,
    children: SplitParts,
    recurringIds: (number | null)[] = children.map(() => null)
  ): Transaction {
    const parent = currentTransaction(id);
    const error =
      splitError(parent, children) ??
      splitCategoryError(children, recurringIds, parent.category_id);
    if (error) throw new Error(error);
    const parts = children.map((child) => {
      const amount = String(child.amount);
      const transaction: Transaction = {
        ...parent,
        id: nextStructureId++,
        date: child.date ?? parent.date,
        amount,
        to_base: Number(amount),
        payee: child.payee ?? parent.payee,
        category_id:
          child.category_id === undefined
            ? parent.category_id
            : child.category_id,
        tag_ids: child.tag_ids ?? parent.tag_ids,
        notes: child.notes === undefined ? parent.notes : child.notes,
        split_parent_id: id,
        is_split_parent: false,
        children: undefined,
        source: "split",
      };
      structured.set(transaction.id, transaction);
      return transaction;
    });
    const result = { ...parent, is_split_parent: true, children: parts };
    structured.set(id, result);
    return result;
  }

  function unsplitDemo(id: number) {
    const parent = currentTransaction(id);
    if (!parent.is_split_parent || !parent.children)
      throw new Error("Not a split transaction");
    parent.children.forEach((child) => structured.delete(child.id));
    structured.set(id, {
      ...parent,
      is_split_parent: false,
      children: undefined,
    });
  }

  function saveTransaction(id: number, patch: TransactionPatch): Transaction {
    if (deletedIds.has(id)) throw new Error(`Unknown demo transaction: ${id}`);
    const transaction = structured.get(id) ?? knownTransactions.get(id);
    if (!transaction) throw new Error(`Unknown demo transaction: ${id}`);

    if (
      transaction.split_parent_id != null &&
      ("category_id" in patch ? patch.category_id : transaction.category_id) ==
        null &&
      ("recurring_id" in patch
        ? patch.recurring_id
        : transaction.recurring_id) == null
    )
      throw new Error(
        "Choose a category or recurring item for this split part."
      );

    const override = {
      ...transactionOverrides.get(id),
      ...patch,
    };
    transactionOverrides.set(id, override);

    return {
      ...transaction,
      ...override,
      ...(override.amount !== undefined && {
        to_base: Number(override.amount),
      }),
    };
  }

  function transactionsForMonth(
    year: number,
    month: number,
    includeGrouped = false
  ) {
    const maxDay = new Date(year, month, 0).getDate();
    const generated = TX_TEMPLATES.flatMap((tmpl, i) => {
      const amount = randAmount(tmpl.min, tmpl.max, year, month, i);
      // Skip $0 transactions (used for sporadic items like travel)
      if (parseFloat(amount) === 0) return [];
      const day = Math.min(tmpl.day, maxDay);
      const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const usesPlaid = tmpl.category_id !== 9 && parseFloat(amount) > 0;
      return [
        demoTransaction({
          id: year * 100_000 + month * 1_000 + i,
          date,
          payee: tmpl.payee,
          amount,
          category_id: tmpl.category_id,
          notes: tmpl.notes,
          recurring_id: tmpl.recurring_id,
          manual_account_id: usesPlaid ? null : 1001,
          plaid_account_id: usesPlaid ? 1101 : null,
          source: usesPlaid ? "plaid" : "manual",
          tag_ids: DEMO_TAG_IDS_BY_PAYEE.get(tmpl.payee) ?? [],
          status:
            i === 9
              ? "delete_pending"
              : i % 5 === 0 || i === 2
                ? "unreviewed"
                : "reviewed",
          is_pending: i === 4,
        }),
      ];
    });
    generated.forEach((transaction) =>
      knownTransactions.set(transaction.id, transaction)
    );

    const generatedIds = new Set(
      generated.map((transaction) => transaction.id)
    );
    const movedIn = [...transactionOverrides.keys()].flatMap((id) => {
      const original = knownTransactions.get(id);
      return original && !generatedIds.has(id) ? [original] : [];
    });
    const transactions = [
      ...generated,
      ...movedIn,
      ...[...structured.values()].filter((tx) => !generatedIds.has(tx.id)),
    ]
      .map((transaction) => {
        const current = structured.get(transaction.id) ?? transaction;
        const patch = transactionOverrides.get(transaction.id);
        return patch
          ? {
              ...current,
              ...patch,
              ...(patch.amount !== undefined && {
                to_base: Number(patch.amount),
              }),
            }
          : current;
      })
      .filter(
        (transaction) =>
          !deletedIds.has(transaction.id) &&
          !transaction.is_split_parent &&
          (includeGrouped || transaction.group_parent_id == null)
      )
      .filter((transaction) =>
        transaction.date.startsWith(
          `${year}-${String(month).padStart(2, "0")}-`
        )
      );
    transactions.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return {
      transactions,
      has_more: false,
    };
  }

  function budgetSummaryForMonth(
    year: number,
    month: number
  ): AlignedSummaryResponse {
    const now = new Date();
    const isCurrent =
      now.getFullYear() === year && now.getMonth() + 1 === month;
    const through = isCurrent ? now.getDate() : 31;
    const monthKey = `${year}-${String(month).padStart(2, "0")}`;
    const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const categories = new Map(
      DEMO_CATEGORIES.flatMap((category) => [
        category,
        ...(category.children ?? []),
      ])
        .filter(
          (category) =>
            !category.exclude_from_budget && !category.exclude_from_totals
        )
        .map(({ id, is_income }) => [
          id,
          {
            isIncome: is_income,
            totals: {
              budgeted:
                monthlyBudgetOverrides.get(`${monthKey}:${id}`) ??
                DEMO_CATEGORY_BUDGETS.get(id) ??
                null,
              other_activity: 0,
              recurring_activity: 0,
              recurring_expected: 0,
              recurring_remaining: 0,
            },
          },
        ])
    );
    const recurring = new Map(
      DEMO_RECURRING.filter((item) => item.status === "reviewed").map(
        (item) => [item.id, item.transaction_criteria.to_base]
      )
    );
    const matched = new Set<number>();
    for (const transaction of transactionsForMonth(year, month).transactions) {
      const { category_id: id, recurring_id: recurringId } = transaction;
      if (id == null || transaction.status === "delete_pending") continue;
      const category = categories.get(id);
      if (!category || (category.isIncome && transaction.to_base >= 0))
        continue;
      const { isIncome, totals } = category;
      const activity = isIncome ? -transaction.to_base : transaction.to_base;
      const posted =
        !transaction.is_pending && Number(transaction.date.slice(8)) <= through;
      const expected =
        recurringId == null || matched.has(recurringId)
          ? undefined
          : recurring.get(recurringId);
      if (expected !== undefined && recurringId != null) {
        matched.add(recurringId);
        totals.recurring_expected += Math.abs(expected);
        if (posted) totals.recurring_activity += activity;
        else totals.recurring_remaining += Math.abs(expected);
      } else if (posted) {
        totals.other_activity += activity;
      }
    }
    return {
      aligned: true,
      categories: [...categories].map(([category_id, { totals }]) => ({
        category_id,
        totals,
        occurrences: [
          {
            in_range: true,
            start_date: `${monthKey}-01`,
            end_date: `${monthKey}-${endDay}`,
            other_activity: totals.other_activity,
            recurring_activity: totals.recurring_activity,
            budgeted: totals.budgeted,
            budgeted_amount: totals.budgeted?.toString() ?? null,
            budgeted_currency: totals.budgeted === null ? null : "usd",
            notes: null,
          },
        ],
      })),
    };
  }

  return {
    getMe: () => Promise.resolve(DEMO_USER),

    getTransactionsForMonth: (year, month) =>
      Promise.resolve<TransactionsResponse>(transactionsForMonth(year, month)),

    async getRecurringHistory(id, end) {
      const [year, month] = end.split("-").map(Number);
      const transactions: Transaction[] = [];
      for (let back = 0; back <= 12; back++) {
        const date = new Date(year, month - 1 - back, 1);
        transactions.push(
          ...transactionsForMonth(date.getFullYear(), date.getMonth() + 1, true)
            .transactions
        );
      }
      return paymentHistory(transactions, id, end);
    },
    async getAccountActivity({ source, accountId, offset }) {
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const accountField =
        source === "manual" ? "manual_account_id" : "plaid_account_id";
      const matches = Array.from({ length: 12 }, (_, back) => {
        const date = new Date(now.getFullYear(), now.getMonth() - back, 1);
        return transactionsForMonth(
          date.getFullYear(),
          date.getMonth() + 1,
          true
        ).transactions;
      })
        .flat()
        .filter(
          (transaction) =>
            transaction[accountField] === accountId && transaction.date <= today
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
      const end = offset + ACCOUNT_ACTIVITY_PAGE_SIZE;
      return {
        transactions: matches.slice(offset, end),
        has_more: end < matches.length,
      };
    },

    getCategories: () =>
      Promise.resolve<CategoriesResponse>({ categories: DEMO_CATEGORIES }),

    getTags: () => Promise.resolve(DEMO_TAGS),

    getManualAccounts: () => Promise.resolve(DEMO_ACCOUNTS),
    getPlaidAccounts: () => Promise.resolve(DEMO_PLAID_ACCOUNTS),

    getAccounts: () =>
      Promise.resolve({ manual: DEMO_ACCOUNTS, plaid: DEMO_PLAID_ACCOUNTS }),

    getRecurringItems: async (period) => {
      const now = new Date();
      const { year, month } = period ?? {
        year: now.getFullYear(),
        month: now.getMonth() + 1,
      };
      const monthKey = `${year}-${String(month).padStart(2, "0")}`;
      return DEMO_RECURRING.map((item) =>
        item.status === "suggested"
          ? item
          : {
              ...item,
              matches: {
                expected_occurrence_dates: [
                  `${monthKey}-${item.transaction_criteria.anchor_date.slice(8)}`,
                ],
              },
            }
      );
    },

    getBalanceHistory: () => Promise.resolve(demoBalanceHistory()),

    getBudgetSummary: async (year, month) => budgetSummaryForMonth(year, month),
    updateMonthlyBudget: async ({ year, month, categoryId, amount }) => {
      const monthKey = `${year}-${String(month).padStart(2, "0")}`;
      monthlyBudgetOverrides.set(`${monthKey}:${categoryId}`, amount);
    },
    syncRecurringBudgets: async ({ year, month }) => {
      const monthKey = `${year}-${String(month).padStart(2, "0")}`;
      const categoryById = new Map(
        DEMO_CATEGORIES.flatMap((category) => [
          category,
          ...(category.children ?? []),
        ]).map((category) => [category.id, category])
      );
      const candidates = recurringOnlyBudgetCandidates(
        budgetSummaryForMonth(year, month),
        categoryById,
        year,
        month,
        DEMO_USER.primary_currency
      );
      for (const item of candidates) {
        monthlyBudgetOverrides.set(
          `${monthKey}:${item.categoryId}`,
          item.amount
        );
      }
      return { synced: candidates.length };
    },

    createManualAccount: () =>
      Promise.reject(
        new Error("Balance imports are unavailable in demo mode.")
      ),
    createTransactions: () =>
      Promise.reject(
        new Error("Transaction imports are unavailable in demo mode.")
      ),
    upsertBalanceHistory: () =>
      Promise.reject(
        new Error("Balance imports are unavailable in demo mode.")
      ),
    updateManualAccount: () => Promise.resolve(),
    updateTransaction: async (id, patch) => saveTransaction(id, patch),
    deleteTransaction: async (id) => {
      currentTransaction(id);
      deletedIds.add(id);
      transactionOverrides.delete(id);
    },
    updateSplitChildRecurring: async (id, recurringId) =>
      saveTransaction(id, { recurring_id: recurringId }),
    updateTransactions: async (transactions) =>
      transactions.map(({ id, ...patch }) => saveTransaction(id, patch)),
    getTransaction: async (id) => {
      const transaction = currentTransaction(id);
      const original = knownTransactions.get(id);
      if (original?.source !== "plaid" || original.payee !== "AT&T")
        return transaction;

      return {
        ...transaction,
        // Lunch Money's SDK leaves the Plaid metadata fields untyped.
        plaid_metadata: {
          merchant_name: "AT&T",
          website: "att.com",
          payment_channel: "online",
          authorized_date: `${original.date.slice(0, 7)}-27`,
          date: original.date,
          pending: false,
          personal_finance_category: {
            primary: "RENT_AND_UTILITIES",
            detailed: "RENT_AND_UTILITIES_INTERNET_AND_CABLE",
          },
        } as unknown as Transaction["plaid_metadata"],
      };
    },
    splitTransaction: async (id, children, recurringIds) =>
      splitDemo(id, children, recurringIds),
    replaceSplit: async (id, children, recurringIds) => {
      const parent = currentTransaction(id);
      const error =
        splitError(parent, children) ??
        splitCategoryError(
          children,
          recurringIds ?? children.map(() => null),
          parent.category_id
        );
      if (error) throw new Error(error);
      unsplitDemo(id);
      return splitDemo(id, children, recurringIds);
    },
    unsplitTransaction: async (id) => unsplitDemo(id),
    groupTransactions: async (input: GroupInput) => {
      const error = groupError(input);
      if (error) throw new Error(error);
      const children = input.ids.map(currentTransaction);
      const amount = children.reduce((sum, child) => sum + child.to_base, 0);
      const group = demoTransaction({
        id: nextStructureId++,
        date: input.date,
        payee: input.payee,
        amount: amount.toFixed(2),
        category_id: input.category_id ?? null,
        notes: input.notes ?? null,
        status: input.status ?? "reviewed",
      });
      const result = {
        ...group,
        is_group_parent: true,
        children,
        tag_ids: input.tag_ids ?? [],
      };
      children.forEach((child) =>
        structured.set(child.id, { ...child, group_parent_id: result.id })
      );
      structured.set(result.id, result);
      return result;
    },
    ungroupTransaction: async (id) => {
      const group = currentTransaction(id);
      if (!group.is_group_parent || !group.children)
        throw new Error("Not a group");
      group.children.forEach((child) =>
        structured.set(child.id, { ...child, group_parent_id: null })
      );
      structured.delete(id);
    },
  };
}
