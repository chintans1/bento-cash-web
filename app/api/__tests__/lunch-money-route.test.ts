import { beforeEach, describe, expect, it, vi } from "vitest";
import { LunchMoneyError } from "@lunch-money/lunch-money-js-v2";

const mocks = vi.hoisted(() => ({
  getRequestUser: vi.fn(),
  hasSameOrigin: vi.fn(),
  resolveLunchMoneyClient: vi.fn(),
  refreshOAuthConnection: vi.fn(),
  getFeatureSetting: vi.fn(),
}));

vi.mock("@/lib/server/session", () => ({
  getRequestUser: mocks.getRequestUser,
  hasSameOrigin: mocks.hasSameOrigin,
}));
vi.mock("@/lib/server/lunch-money-client", () => ({
  resolveLunchMoneyClient: mocks.resolveLunchMoneyClient,
  refreshOAuthConnection: mocks.refreshOAuthConnection,
  LunchMoneyReauthorizationRequired: class extends Error {},
}));

vi.mock("@/lib/server/feature-settings", () => ({
  getFeatureSetting: mocks.getFeatureSetting,
}));

import { DEMO_SALARY_PLAN, SALARY_PLAN_KEY } from "@/lib/budget/schema";
import { GET as getMe } from "@/app/api/lunch-money/me/route";
import {
  GET as getTransactions,
  POST as createTransactions,
} from "@/app/api/lunch-money/transactions/route";
import {
  DELETE as deleteTransaction,
  PATCH as updateTransaction,
} from "@/app/api/lunch-money/transactions/[id]/route";
import { PATCH as linkSplitRecurring } from "@/app/api/lunch-money/transactions/[id]/recurring/route";
import { POST as splitTransaction } from "@/app/api/lunch-money/transactions/[id]/split/route";
import { PATCH as updateTransactions } from "@/app/api/lunch-money/transactions/bulk/route";
import { GET as getCategories } from "@/app/api/lunch-money/categories/route";
import { GET as getTags } from "@/app/api/lunch-money/tags/route";
import {
  GET as getManualAccounts,
  POST as createManualAccount,
} from "@/app/api/lunch-money/accounts/manual/route";
import { GET as getPlaidAccounts } from "@/app/api/lunch-money/accounts/plaid/route";
import { GET as getAccountActivity } from "@/app/api/lunch-money/accounts/activity/route";
import { PATCH as updateManualAccount } from "@/app/api/lunch-money/accounts/manual/[id]/route";
import { createApiKeyClient } from "@/lib/lunchmoney/client";
import { GET as getRecurringHistory } from "@/app/api/lunch-money/recurring-items/history/route";
import { GET as getRecurringItems } from "@/app/api/lunch-money/recurring-items/route";
import {
  GET as getBalanceHistory,
  PUT as upsertBalanceHistory,
} from "@/app/api/lunch-money/balance-history/route";
import {
  GET as getBudgetSummary,
  POST as syncRecurringBudgets,
  PUT as saveBudget,
} from "@/app/api/lunch-money/budget-summary/route";

const client = {
  getMe: vi.fn(),
  getTransactionsForMonth: vi.fn(),
  getCategories: vi.fn(),
  getTags: vi.fn(),
  getManualAccounts: vi.fn(),
  getPlaidAccounts: vi.fn(),
  getAccountActivity: vi.fn(),
  getRecurringHistory: vi.fn(),
  getRecurringItems: vi.fn(),
  getBalanceHistory: vi.fn(),
  getBudgetSummary: vi.fn(),
  upsertBudget: vi.fn(),
  createManualAccount: vi.fn(),
  createTransactions: vi.fn(),
  upsertBalanceHistory: vi.fn(),
  updateManualAccount: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
  getTransaction: vi.fn(),
  splitTransaction: vi.fn(),
  replaceSplit: vi.fn(),
  updateSplitChildRecurring: vi.fn(),
  updateTransactions: vi.fn(),
};

function request(path: string, method = "GET", body?: object) {
  return new Request(`https://bento.example/api/lunch-money/${path}`, {
    method,
    headers: {
      origin: "https://bento.example",
      ...(body && { "content-type": "application/json" }),
    },
    ...(body && {
      body: JSON.stringify({ connectionId: "connection-1", ...body }),
    }),
  });
}

const query = "connectionId=connection-1";
const monthQuery = `${query}&year=2026&month=9`;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.hasSameOrigin.mockReturnValue(true);
  mocks.getRequestUser.mockResolvedValue({ id: "user-1" });
  mocks.resolveLunchMoneyClient.mockReturnValue({ status: "ready", client });
});

describe("authenticated Lunch Money routes", () => {
  const budgetUpdate = { year: 2026, month: 9, categoryId: 7, amount: 125.5 };
  const budgetPeriod = {
    in_range: true,
    start_date: "2026-09-01",
    end_date: "2026-09-30",
    budgeted_currency: "usd",
    notes: "Keep this note",
  };

  function mockBudgetPeriod(occurrences: object[]) {
    client.getCategories.mockResolvedValueOnce({ categories: [{ id: 7 }] });
    client.getBudgetSummary.mockResolvedValueOnce({
      aligned: true,
      categories: [{ category_id: 7, occurrences }],
    });
  }

  it("saves the amount only to the verified category and month and keeps its existing metadata", async () => {
    mockBudgetPeriod([budgetPeriod]);
    client.getMe.mockResolvedValueOnce({ primary_currency: "usd" });
    const response = await saveBudget(
      request("budget-summary", "PUT", budgetUpdate)
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.resolveLunchMoneyClient).toHaveBeenCalledWith(
      "user-1",
      "connection-1"
    );
    expect(client.upsertBudget).toHaveBeenCalledExactlyOnceWith({
      start_date: "2026-09-01",
      category_id: 7,
      amount: 125.5,
      currency: "usd",
      notes: "Keep this note",
    });
  });

  it("does not save when a category budget spans multiple periods or a different calendar range", async () => {
    mockBudgetPeriod([
      { ...budgetPeriod, end_date: "2026-09-15" },
      { ...budgetPeriod, start_date: "2026-09-16" },
    ]);
    const response = await saveBudget(
      request("budget-summary", "PUT", budgetUpdate)
    );
    expect(response.status).toBe(400);
    expect(client.upsertBudget).not.toHaveBeenCalled();
  });

  it("does not expose upstream failures from budget writes", async () => {
    mockBudgetPeriod([budgetPeriod]);
    client.getMe.mockResolvedValueOnce({ primary_currency: "usd" });
    client.upsertBudget.mockRejectedValueOnce(
      new Error("Provider debug payload")
    );
    const response = await saveBudget(
      request("budget-summary", "PUT", budgetUpdate)
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: "Couldn’t save this budget.",
    });
  });

  describe("syncing a payroll forecast", () => {
    const payrollUpdate = {
      ...budgetUpdate,
      kind: "payroll",
      amount: 5680,
      previousAmount: 5000,
    };
    beforeEach(() => {
      mocks.getFeatureSetting.mockResolvedValueOnce(
        JSON.stringify({ ...DEMO_SALARY_PLAN, paycheckCategoryId: 7 })
      );
      client.getCategories.mockResolvedValueOnce({
        categories: [{ id: 7, is_income: true }],
      });
      client.getMe.mockResolvedValueOnce({ primary_currency: "usd" });
      client.getBudgetSummary.mockResolvedValueOnce({
        aligned: true,
        categories: [
          {
            category_id: 7,
            occurrences: [{ ...budgetPeriod, budgeted: 5000 }],
          },
        ],
      });
    });

    it("writes only the validated take-home forecast for the selected month and income category", async () => {
      const response = await saveBudget(
        request("budget-summary", "PUT", payrollUpdate)
      );

      expect(response.status).toBe(200);
      expect(mocks.getFeatureSetting).toHaveBeenCalledWith(
        "user-1",
        "connection-1",
        SALARY_PLAN_KEY
      );
      expect(client.upsertBudget).toHaveBeenCalledExactlyOnceWith({
        start_date: "2026-09-01",
        category_id: 7,
        amount: 5680,
        currency: "usd",
        notes: "Keep this note",
      });
    });

    it.each([{ previousAmount: 5100 }, { amount: 5700 }])(
      "rejects a stale sync %j",
      async (change) => {
        const response = await saveBudget(
          request("budget-summary", "PUT", { ...payrollUpdate, ...change })
        );
        expect(response.status).toBe(409);
        expect(client.upsertBudget).not.toHaveBeenCalled();
      }
    );
  });

  it("syncs recurring-only expense categories into Lunch Money budgets in one request", async () => {
    client.getMe.mockResolvedValueOnce({ primary_currency: "usd" });
    client.getCategories.mockResolvedValueOnce({
      categories: [
        { id: 7 },
        { id: 100, is_group: true, children: [{ id: 8 }] },
        { id: 9 },
        { id: 10, is_income: true },
      ],
    });
    client.getBudgetSummary.mockResolvedValueOnce({
      aligned: true,
      categories: [
        {
          category_id: 7,
          totals: { budgeted: null, recurring_expected: 125.5 },
          occurrences: [{ ...budgetPeriod, budgeted: null }],
        },
        {
          category_id: 100,
          totals: { budgeted: null, recurring_expected: 49.99 },
          occurrences: [
            {
              ...budgetPeriod,
              budgeted: null,
              budgeted_currency: null,
              notes: null,
            },
          ],
        },
        {
          category_id: 8,
          totals: { budgeted: null, recurring_expected: 49.99 },
          occurrences: [
            {
              ...budgetPeriod,
              budgeted: null,
              budgeted_currency: null,
              notes: null,
            },
          ],
        },
        {
          category_id: 9,
          totals: { budgeted: 200, recurring_expected: 150 },
          occurrences: [{ ...budgetPeriod, budgeted: 200 }],
        },
        {
          category_id: 10,
          totals: { budgeted: null, recurring_expected: 5000 },
          occurrences: [{ ...budgetPeriod, budgeted: null }],
        },
      ],
    });

    const response = await syncRecurringBudgets(
      request("budget-summary", "POST", { year: 2026, month: 9 })
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({ data: { synced: 2 } });
    expect(client.upsertBudget).toHaveBeenCalledTimes(2);
    expect(client.upsertBudget).toHaveBeenNthCalledWith(1, {
      start_date: "2026-09-01",
      category_id: 7,
      amount: 125.5,
      currency: "usd",
      notes: "Keep this note",
    });
    expect(client.upsertBudget).toHaveBeenNthCalledWith(2, {
      start_date: "2026-09-01",
      category_id: 8,
      amount: 49.99,
      notes: null,
    });
  });

  it("rejects recurring budget sync when the budget period is unaligned", async () => {
    client.getMe.mockResolvedValueOnce({ primary_currency: "usd" });
    client.getCategories.mockResolvedValueOnce({ categories: [{ id: 7 }] });
    client.getBudgetSummary.mockResolvedValueOnce({
      aligned: false,
      categories: [],
    });

    const response = await syncRecurringBudgets(
      request("budget-summary", "POST", { year: 2026, month: 9 })
    );
    expect(response.status).toBe(400);
    expect(client.upsertBudget).not.toHaveBeenCalled();
  });

  it("maps rate limits during recurring budget sync cleanly", async () => {
    client.getMe.mockResolvedValueOnce({ primary_currency: "usd" });
    client.getCategories.mockResolvedValueOnce({ categories: [{ id: 7 }] });
    client.getBudgetSummary.mockResolvedValueOnce({
      aligned: true,
      categories: [
        {
          category_id: 7,
          totals: { budgeted: null, recurring_expected: 80 },
          occurrences: [{ ...budgetPeriod, budgeted: null }],
        },
      ],
    });
    client.upsertBudget.mockRejectedValueOnce(
      new LunchMoneyError("Too many requests", 429)
    );

    const response = await syncRecurringBudgets(
      request("budget-summary", "POST", { year: 2026, month: 9 })
    );
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: "Lunch Money is busy. Try again shortly.",
    });
  });
  it("rejects an incomplete recurring schedule month", async () => {
    const response = await getRecurringItems(
      request(`recurring-items?${query}&year=2026`)
    );
    expect(response.status).toBe(400);
    expect(client.getRecurringItems).not.toHaveBeenCalled();
  });

  it("rejects unscoped account activity filters", async () => {
    const response = await getAccountActivity(
      request(`accounts/activity?${query}&source=plaid&accountId=0&offset=0`)
    );
    expect(response.status).toBe(400);
    expect(client.getAccountActivity).not.toHaveBeenCalled();
  });

  it("checks connection ownership before fetching account activity", async () => {
    mocks.resolveLunchMoneyClient.mockReturnValue({ status: "not_found" });
    const response = await getAccountActivity(
      request(`accounts/activity?${query}&source=manual&accountId=7&offset=20`)
    );
    expect(response.status).toBe(404);
    expect(client.getAccountActivity).not.toHaveBeenCalled();
  });

  it("does not expose upstream account activity errors", async () => {
    client.getAccountActivity.mockRejectedValueOnce(
      new Error("Provider debug payload")
    );
    const response = await getAccountActivity(
      request(`accounts/activity?${query}&source=manual&accountId=7&offset=0`)
    );
    expect(response.status).toBe(502);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      error: "Could not load account transactions.",
    });
  });

  it("rejects cross-origin writes before checking the session", async () => {
    mocks.hasSameOrigin.mockReturnValue(false);
    const response = await createManualAccount(
      request("accounts/manual", "POST", { data: {} })
    );
    expect(response.status).toBe(403);
    expect(mocks.getRequestUser).not.toHaveBeenCalled();
  });

  it("requires a session and owned connection", async () => {
    mocks.getRequestUser.mockResolvedValueOnce(null);
    expect((await getMe(request(`me?${query}`))).status).toBe(401);
    mocks.resolveLunchMoneyClient.mockReturnValueOnce({ status: "not_found" });
    expect((await getMe(request(`me?${query}`))).status).toBe(404);
    expect(mocks.resolveLunchMoneyClient).toHaveBeenCalledWith(
      "user-1",
      "connection-1"
    );
  });

  it("asks for reauthorization when an OAuth grant is unusable", async () => {
    mocks.resolveLunchMoneyClient.mockReturnValue({
      status: "reauthorization_required",
    });
    const response = await getMe(request(`me?${query}`));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      code: "reauthorization_required",
    });
  });

  it.each([
    [401, 401],
    [500, 502],
  ])("classifies a %i after refreshing OAuth", async (upstream, status) => {
    mocks.resolveLunchMoneyClient.mockReturnValueOnce({
      status: "ready",
      client,
      authMethod: "oauth",
      ciphertext: "old",
    });
    client.getMe.mockRejectedValueOnce(new LunchMoneyError("expired", 401));
    mocks.refreshOAuthConnection.mockResolvedValueOnce({
      credential: { accessToken: "new" },
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ message: "private" }, { status: upstream })
        )
    );
    try {
      const response = await getMe(request(`me?${query}`));
      expect(response.status).toBe(status);
      const body = (await response.json()) as { code?: string; error: string };
      expect(body.code).toBe(
        status === 401 ? "reauthorization_required" : undefined
      );
      expect(body.error).not.toContain("private");
      expect(mocks.refreshOAuthConnection).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("validates endpoint inputs before opening a connection", async () => {
    expect(
      (
        await getTransactions(
          request(`transactions?${query}&year=2026&month=13`)
        )
      ).status
    ).toBe(400);
    expect(
      (
        await updateTransaction(
          request("transactions/nope", "PATCH", { patch: {} }),
          { params: Promise.resolve({ id: "nope" }) }
        )
      ).status
    ).toBe(400);
    expect(
      (
        await createManualAccount(
          request("accounts/manual", "POST", { data: "bad" })
        )
      ).status
    ).toBe(400);
    expect(mocks.resolveLunchMoneyClient).not.toHaveBeenCalled();
  });

  it("creates reviewed Apple Card rows only for an owned connection", async () => {
    const data = {
      transactions: [
        {
          date: "2026-09-03",
          amount: 12.34,
          payee: "Shop",
          currency: "usd",
          manual_account_id: 7,
          external_id: "apple-card:abc:1",
        },
      ],
      skip_balance_update: true,
    };
    client.createTransactions.mockResolvedValue({
      transactions: [],
      skipped_duplicates: [],
    });
    expect(
      (await createTransactions(request("transactions", "POST", { data })))
        .status
    ).toBe(200);
    expect(client.createTransactions).toHaveBeenCalledWith(data);

    expect(
      (
        await createTransactions(
          request("transactions", "POST", {
            data: { ...data, skip_balance_update: false },
          })
        )
      ).status
    ).toBe(400);
    expect(client.createTransactions).toHaveBeenCalledTimes(1);
  });

  it("links a split child to a recurring item through an owned connection", async () => {
    client.updateSplitChildRecurring.mockResolvedValue({
      id: 18,
      recurring_id: 7,
    });
    const context = { params: Promise.resolve({ id: "18" }) };
    const response = await linkSplitRecurring(
      request("transactions/18/recurring", "PATCH", { recurringId: 7 }),
      context
    );
    expect(response.status).toBe(200);
    expect(client.updateSplitChildRecurring).toHaveBeenCalledWith(18, 7);
    expect(
      (
        await linkSplitRecurring(
          request("transactions/18/recurring", "PATCH", { recurringId: "bad" }),
          context
        )
      ).status
    ).toBe(400);
  });

  it("scopes payment history to a validated recurring ID and date", async () => {
    const url = `recurring-items/history?${query}`;
    for (const invalid of [
      "id=0&end=2026-12-23",
      "id=2&end=2026-02-30",
      "end=2026-12-23",
    ]) {
      expect(
        (await getRecurringHistory(request(url + "&" + invalid))).status
      ).toBe(400);
    }
    expect(client.getRecurringHistory).not.toHaveBeenCalled();
    client.getRecurringHistory.mockResolvedValue({ payments: [], total: 0 });
    const response = await getRecurringHistory(
      request(url + "&id=7&end=2026-12-23")
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(client.getRecurringHistory).toHaveBeenCalledWith(
      7,
      "2026-12-23",
      expect.anything()
    );
    client.getRecurringHistory.mockRejectedValueOnce(
      new Error("private upstream message")
    );
    const failure = await getRecurringHistory(
      request(url + "&id=7&end=2026-12-23")
    );
    expect(failure.status).toBe(502);
    expect(await failure.text()).not.toContain("private upstream message");
  });

  it.each([
    ["me", getMe, `me?${query}`, "GET", undefined, "getMe", []],
    [
      "transactions",
      getTransactions,
      `transactions?${monthQuery}`,
      "GET",
      undefined,
      "getTransactionsForMonth",
      [2026, 9],
    ],
    [
      "categories",
      getCategories,
      `categories?${query}`,
      "GET",
      undefined,
      "getCategories",
      [],
    ],
    ["tags", getTags, `tags?${query}`, "GET", undefined, "getTags", []],
    [
      "manual accounts",
      getManualAccounts,
      `accounts/manual?${query}`,
      "GET",
      undefined,
      "getManualAccounts",
      [],
    ],
    [
      "Plaid accounts",
      getPlaidAccounts,
      `accounts/plaid?${query}`,
      "GET",
      undefined,
      "getPlaidAccounts",
      [],
    ],
    [
      "account activity",
      getAccountActivity,
      `accounts/activity?${query}&source=plaid&accountId=7&offset=20`,
      "GET",
      undefined,
      "getAccountActivity",
      [{ source: "plaid", accountId: 7, offset: 20 }],
    ],
    [
      "recurring",
      getRecurringItems,
      `recurring-items?${query}`,
      "GET",
      undefined,
      "getRecurringItems",
      [],
    ],
    [
      "recurring schedule for a month",
      getRecurringItems,
      `recurring-items?${query}&year=2026&month=11`,
      "GET",
      undefined,
      "getRecurringItems",
      [{ year: 2026, month: 11 }],
    ],
    [
      "history",
      getBalanceHistory,
      `balance-history?${query}`,
      "GET",
      undefined,
      "getBalanceHistory",
      [],
    ],
    [
      "budget",
      getBudgetSummary,
      `budget-summary?${monthQuery}`,
      "GET",
      undefined,
      "getBudgetSummary",
      [2026, 9],
    ],
    [
      "create account",
      createManualAccount,
      "accounts/manual",
      "POST",
      { data: { name: "Cash" } },
      "createManualAccount",
      [{ name: "Cash" }],
    ],
    [
      "update history",
      upsertBalanceHistory,
      "balance-history",
      "PUT",
      {
        accountType: "manual",
        accountId: 7,
        balances: [{ date: "2026-09-30", balance: "10" }],
      },
      "upsertBalanceHistory",
      ["manual", 7, [{ date: "2026-09-30", balance: "10" }]],
    ],
    [
      "bulk transactions",
      updateTransactions,
      "transactions/bulk",
      "PATCH",
      { transactions: [{ id: 9, payee: "Shop", date: "2026-09-04" }] },
      "updateTransactions",
      [[{ id: 9, payee: "Shop", date: "2026-09-04" }]],
    ],
  ] as const)(
    "routes %s",
    async (name, handler, path, method, body, clientMethod, args) => {
      const result = { name };
      client[clientMethod].mockResolvedValue(result);
      const response = await handler(request(path, method, body));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      await expect(response.json()).resolves.toEqual({ data: result });
      expect(client[clientMethod]).toHaveBeenCalledWith(...args);
    }
  );

  it("routes individual writes", async () => {
    client.getTransaction.mockResolvedValue({ id: 8, split_parent_id: null });
    client.updateTransaction.mockResolvedValue({ id: 8 });
    client.updateManualAccount.mockResolvedValue(undefined);
    const transaction = await updateTransaction(
      request("transactions/8", "PATCH", { patch: { payee: "Cafe" } }),
      { params: Promise.resolve({ id: "8" }) }
    );
    const account = await updateManualAccount(
      request("accounts/manual/7", "PATCH", { data: { balance: "12" } }),
      { params: Promise.resolve({ id: "7" }) }
    );
    expect(transaction.status).toBe(200);
    expect(account.status).toBe(200);
    expect(client.updateTransaction).toHaveBeenCalledWith(8, { payee: "Cafe" });
    expect(client.updateManualAccount).toHaveBeenCalledWith(7, {
      balance: "12",
    });
  });

  it("rejects an invalid calendar date before calling Lunch Money", async () => {
    const response = await updateTransaction(
      request("transactions/8", "PATCH", { patch: { date: "2026-02-30" } }),
      { params: Promise.resolve({ id: "8" }) }
    );

    expect(response.status).toBe(400);
    expect(client.getTransaction).not.toHaveBeenCalled();
    expect(client.updateTransaction).not.toHaveBeenCalled();
  });

  it("sends a date-only edit for a Plaid transaction as a v2 PUT", async () => {
    const fetchMock = vi.fn(async (outbound: Request) => {
      if (outbound.method === "GET") {
        return Response.json({
          id: 8,
          source: "plaid",
          plaid_account_id: 4,
          date: "2026-02-27",
        });
      }
      return Response.json({ id: 8, date: "2026-02-28" }, { status: 201 });
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      mocks.resolveLunchMoneyClient.mockReturnValueOnce({
        status: "ready",
        client: createApiKeyClient("test-token"),
      });
      const response = await updateTransaction(
        request("transactions/8", "PATCH", { patch: { date: "2026-02-28" } }),
        { params: Promise.resolve({ id: "8" }) }
      );

      expect(response.status).toBe(200);
      expect(fetchMock.mock.calls.map(([outbound]) => outbound.method)).toEqual(
        ["GET", "PUT"]
      );
      const [put] = fetchMock.mock.calls[1];
      expect(put.url).toBe("https://api.lunchmoney.dev/v2/transactions/8");
      await expect(put.json()).resolves.toEqual({ date: "2026-02-28" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(["read", "write"] as const)(
    "preserves Lunch Money's full 400 body from the upstream %s",
    async (step) => {
      const body = {
        message: "Request Validation Failure",
        errors: [
          {
            errMsg: "must be integer",
            instancePath: "/path/id",
            schemaPath: "#/properties/path/properties/id/type",
            keyword: "type",
            params: { type: "integer" },
          },
          { errMsg: "must be a valid date", instancePath: "/body/date" },
        ],
      };
      const failure = new LunchMoneyError(body.message, 400, body, body.errors);
      if (step === "read") {
        client.getTransaction.mockRejectedValueOnce(failure);
      } else {
        client.getTransaction.mockResolvedValueOnce({
          id: 8,
          split_parent_id: null,
        });
        client.updateTransaction.mockRejectedValueOnce(failure);
      }

      const response = await updateTransaction(
        request("transactions/8", "PATCH", {
          patch: { payee: "Cafe", date: "2026-02-28" },
        }),
        { params: Promise.resolve({ id: "8" }) }
      );

      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      await expect(response.json()).resolves.toEqual(body);
      expect(client.updateTransaction).toHaveBeenCalledTimes(
        step === "read" ? 0 : 1
      );
    }
  );

  it.each([
    { source: "manual", plaid_account_id: null, currency: "cad", status: 200 },
    { source: "plaid", plaid_account_id: 4, currency: "cad", status: 400 },
    { source: "manual", plaid_account_id: 4, currency: "cad", status: 400 },
    { source: "manual", plaid_account_id: null, currency: "xyz", status: 400 },
  ])(
    "validates currency edits for $source transactions ($plaid_account_id, $currency)",
    async ({ source, plaid_account_id, currency, status }) => {
      client.getTransaction.mockResolvedValue({
        id: 8,
        source,
        plaid_account_id,
        currency: "usd",
      });
      client.updateTransaction.mockResolvedValue({ id: 8, currency });

      const response = await updateTransaction(
        request("transactions/8", "PATCH", { patch: { currency } }),
        { params: Promise.resolve({ id: "8" }) }
      );

      expect(response.status).toBe(status);
      if (status === 200) {
        expect(client.updateTransaction).toHaveBeenCalledWith(8, { currency });
      } else {
        expect(client.updateTransaction).not.toHaveBeenCalled();
      }
    }
  );

  it("rejects an invalid date before saving any bulk edits", async () => {
    const response = await updateTransactions(
      request("transactions/bulk", "PATCH", {
        transactions: [
          { id: 8, date: "2026-02-23" },
          { id: 9, date: "2026-02-30" },
        ],
      })
    );
    expect(response.status).toBe(400);
    expect(client.updateTransactions).not.toHaveBeenCalled();
  });
  it("rejects a bulk currency edit for a Plaid transaction before writing", async () => {
    client.getTransaction.mockResolvedValue({
      id: 9,
      source: "plaid",
      plaid_account_id: 4,
      currency: "usd",
    });
    const response = await updateTransactions(
      request("transactions/bulk", "PATCH", {
        transactions: [
          { id: 8, payee: "Cafe" },
          { id: 9, currency: "cad" },
        ],
      })
    );
    expect(response.status).toBe(400);
    expect(client.updateTransactions).not.toHaveBeenCalled();
  });

  it("deletes an ordinary transaction through an owned connection", async () => {
    client.getTransaction.mockResolvedValue({ id: 8, split_parent_id: null });
    client.deleteTransaction.mockResolvedValue(undefined);

    const response = await deleteTransaction(
      request("transactions/8", "DELETE", {}),
      { params: Promise.resolve({ id: "8" }) }
    );

    expect(response.status).toBe(200);
    expect(client.deleteTransaction).toHaveBeenCalledWith(8);
  });

  it("keeps split transactions in the split editor", async () => {
    client.getTransaction.mockResolvedValue({ id: 8, is_split_parent: true });

    const response = await deleteTransaction(
      request("transactions/8", "DELETE", {}),
      { params: Promise.resolve({ id: "8" }) }
    );

    expect(response.status).toBe(400);
    expect(client.deleteTransaction).not.toHaveBeenCalled();
  });

  it("requires a category or recurring item on every new split part", async () => {
    client.getTransaction.mockResolvedValue({
      id: 8,
      amount: "10.00",
      is_split_parent: false,
    });
    client.splitTransaction.mockResolvedValue({ id: 8, is_split_parent: true });
    const context = { params: Promise.resolve({ id: "8" }) };
    const children = [
      { amount: "6.00", payee: "Rent", category_id: 2 },
      { amount: "4.00", payee: "Utilities", category_id: null },
    ];
    const invalid = await splitTransaction(
      request("transactions/8/split", "POST", { children }),
      context
    );
    expect(invalid.status).toBe(400);
    expect(client.splitTransaction).not.toHaveBeenCalled();

    const valid = await splitTransaction(
      request("transactions/8/split", "POST", {
        children,
        recurringIds: [null, 2004],
      }),
      context
    );
    expect(valid.status).toBe(200);
    expect(client.splitTransaction).toHaveBeenCalledWith(8, children);
  });

  it("prevents an ordinary split part from losing its last category", async () => {
    client.getTransaction.mockResolvedValue({
      id: 18,
      split_parent_id: 8,
      category_id: 2,
      recurring_id: null,
    });
    const response = await updateTransaction(
      request("transactions/18", "PATCH", { patch: { category_id: null } }),
      { params: Promise.resolve({ id: "18" }) }
    );
    expect(response.status).toBe(400);
    expect(client.updateTransaction).not.toHaveBeenCalled();
  });

  it("maps provider failures", async () => {
    client.getMe.mockRejectedValue(new Error("Lunch Money unavailable"));
    const response = await getMe(request(`me?${query}`));
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "Lunch Money unavailable",
    });
  });
});
