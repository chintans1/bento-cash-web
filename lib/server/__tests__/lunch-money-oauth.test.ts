import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLunchMoneyProfile,
  lunchMoneyOAuthIssuer,
  lunchMoneyApiBaseUrl,
} from "../lunch-money-oauth";

const profile = {
  id: 17,
  account_id: 42,
  email: "owner@example.com",
  name: "Owner",
  budget_name: "Home",
};

beforeEach(() => {
  vi.stubEnv("LUNCH_MONEY_OAUTH_ISSUER", "https://auth.example.test/");
  vi.stubEnv("LUNCH_MONEY_API_BASE_URL", undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Lunch Money OAuth profile", () => {
  it("supports independent OAuth and API overrides", () => {
    vi.stubEnv("LUNCH_MONEY_API_BASE_URL", "https://api.example.test/v2/");
    expect(lunchMoneyOAuthIssuer()).toBe("https://auth.example.test");
    expect(lunchMoneyApiBaseUrl()).toBe("https://api.example.test/v2");
  });

  it("reads and validates the selected budget from /v2/me", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(profile), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    expect(await getLunchMoneyProfile("access-token")).toEqual(profile);
    expect(fetchMock).toHaveBeenCalledWith("https://api.lunchmoney.dev/v2/me", {
      headers: { Authorization: "Bearer access-token" },
      cache: "no-store",
    });
  });

  it.each([
    { id: "17" },
    { account_id: "42" },
    { account_id: 0 },
    { budget_name: "   " },
  ])("rejects an invalid identity field: %j", async (change) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ...profile, ...change }), {
          status: 200,
        })
      )
    );

    await expect(getLunchMoneyProfile("access-token")).rejects.toThrow();
  });
});
