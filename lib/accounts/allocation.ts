import { INVESTMENT_GROUPS } from "./investments";

export const ALLOCATION_KEY = "investment_targets";

// Store tenths of a percentage point so the total is exact.
export type Targets = Record<string, number>;

export function readTargets(value: string): Targets | null {
  try {
    const targets = JSON.parse(value);
    if (!targets || typeof targets !== "object" || Array.isArray(targets))
      return null;
    let sum = 0;
    for (const [id, amount] of Object.entries(targets)) {
      if (
        !INVESTMENT_GROUPS.some((group) => group.id === id) ||
        typeof amount !== "number" ||
        !Number.isInteger(amount) ||
        amount < 0 ||
        amount > 1000
      )
        return null;
      sum += amount;
    }
    return sum === 1000 ? targets : null;
  } catch {
    return null;
  }
}

export function allocationDrift(percent: number, target: number) {
  const difference = Math.round(percent * 10) - target;
  return difference === 0
    ? "On target"
    : `${(Math.abs(difference) / 10).toFixed(1)} pp ${difference > 0 ? "above" : "below"}`;
}
