import { describe, it, expect } from "vitest";
import { allocationDrift, readTargets } from "../allocation";

describe("allocation targets", () => {
  it("accepts fractional percentages totaling exactly 100%", () => {
    const targets = { hsa: 333, crypto: 667 };
    expect(readTargets(JSON.stringify(targets))).toEqual(targets);
  });
  it("rejects unknown groups, invalid precision and invalid totals", () => {
    for (const value of [
      "",
      "null",
      "[]",
      '{"other":1000}',
      '{"hsa":999}',
      '{"hsa":1001,"crypto":-1}',
      '{"hsa":0.5,"crypto":999.5}',
    ])
      expect(readTargets(value)).toBeNull();
  });
  it("compares displayed shares in percentage points", () => {
    expect(allocationDrift(20.04, 200)).toBe("On target");
    expect(allocationDrift(0, 125)).toBe("12.5 pp below");
    expect(allocationDrift(45, 400)).toBe("5.0 pp above");
  });
});
