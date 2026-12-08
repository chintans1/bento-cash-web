import { describe, expect, it } from "vitest";
import { cn } from "../utils";

describe("cn design-system overrides", () => {
  it("merges responsive grid overrides without removing other breakpoints", () => {
    expect(
      cn("grid-cols-transaction sm:grid-cols-transaction-sm", "sm:grid-cols-2")
    ).toBe("grid-cols-transaction sm:grid-cols-2");
    expect(cn("grid-cols-2", "grid-cols-settings")).toBe("grid-cols-settings");
    expect(cn("grid-cols-1", "grid-cols-page-sidebar")).toBe(
      "grid-cols-page-sidebar"
    );
  });

  it.each([
    ["rounded-inherit", "rounded-lg"],
    ["max-w-viewport-inset", "max-w-sm"],
    ["max-h-transaction-summary", "max-h-screen"],
    ["min-h-app-content", "min-h-screen"],
    ["ease-expand", "ease-linear"],
    ["tracking-eyebrow", "tracking-wide"],
    ["category-chip-outline", "shadow-none"],
  ])("lets %s be overridden by %s", (base, override) => {
    expect(cn(base, override)).toBe(override);
  });
});
