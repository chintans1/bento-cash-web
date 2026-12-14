import { describe, it, expect } from "vitest";
import {
  formatCompactCurrency,
  formatCompactNumber,
  formatCurrency,
  formatShortDate,
} from "../format";

// ── formatCurrency ────────────────────────────────────────────────────────────

describe("formatCurrency", () => {
  it("keeps fractional cents visible in precise amounts", () => {
    expect(formatCurrency(0.0001, "USD", "precise")).toBe("$0.0001");
    expect(formatCurrency(12, "USD", "precise")).toBe("$12.00");
  });

  it("formats a valid ISO currency code", () => {
    const result = formatCurrency(100, "USD");
    expect(result).toBe("$100");
  });

  it("accepts lowercase currency codes", () => {
    const result = formatCurrency(100, "usd");
    expect(result).toBe("$100");
  });

  it("shows 2 decimal places when exact=true", () => {
    expect(formatCurrency(100, "EUR", true)).toBe("€100.00");
  });

  it("falls back to '100 FAKE' format for unsupported currency codes", () => {
    const result = formatCurrency(100, "FAKE");
    expect(result).toBe("100 FAKE");
  });

  it("fallback respects exact flag", () => {
    expect(formatCurrency(100.5, "FAKE", true)).toBe("100.50 FAKE");
    expect(formatCurrency(100.5, "FAKE", false)).toBe("101 FAKE");
  });
});

// ── formatCompactCurrency & formatCompactNumber ──────────────────────────────

describe("formatCompactCurrency", () => {
  it("formats thousands and millions compactly", () => {
    expect(formatCompactCurrency(1_500, "usd")).toBe("$1.5K");
    expect(formatCompactCurrency(16_000, "USD")).toBe("$16K");
    expect(formatCompactCurrency(1_250_000, "usd")).toBe("$1.3M");
  });

  it("falls back cleanly for unsupported currencies", () => {
    expect(formatCompactCurrency(1_500, "FAKE")).toBe("1500 FAKE");
  });
});

describe("formatCompactNumber", () => {
  it("formats compact axis numbers", () => {
    expect(formatCompactNumber(500)).toBe("500");
    expect(formatCompactNumber(12_500)).toBe("12.5K");
    expect(formatCompactNumber(1_200_000, 1)).toBe("1.2M");
  });
});

// ── formatShortDate ───────────────────────────────────────────────────────────

describe("formatShortDate", () => {
  it("formats a date as 'Mon D'", () => {
    expect(formatShortDate("2026-01-01")).toBe("Jan 1");
    expect(formatShortDate("2026-12-31")).toBe("Dec 31");
  });

  it("does not zero-pad the day", () => {
    expect(formatShortDate("2026-04-03")).toBe("Apr 3");
  });

  it("avoids timezone off-by-one (Jan 1 stays Jan 1)", () => {
    // Uses T12:00:00 local time so no timezone can shift it to Dec 31
    expect(formatShortDate("2026-01-01")).toBe("Jan 1");
  });
});
