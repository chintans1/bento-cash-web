// Standard US employee elective deferrals, in dollars. No assumed catch-up.
// https://www.irs.gov/pub/irs-tege/cola-table.pdf
// https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-contributions
// https://www.irs.gov/irb/2026-48_irb
const limits: Record<number, number> = {
  2000: 10500,
  2001: 10500,
  2002: 11000,
  2003: 12000,
  2004: 13000,
  2005: 14000,
  2006: 15000,
  2007: 15500,
  2008: 15500,
  2009: 16500,
  2010: 16500,
  2011: 16500,
  2012: 17000,
  2013: 17500,
  2014: 17500,
  2015: 18000,
  2016: 18000,
  2017: 18000,
  2018: 18500,
  2019: 19000,
  2020: 19500,
  2021: 19500,
  2022: 20500,
  2023: 22500,
  2024: 23000,
  2025: 23500,
  2026: 24500,
  2027: 25500,
};

export function is401k(label: string) {
  return (
    /\b401[\s-]*\(?\s*k\b/i.test(label) &&
    !(
      /\b(match(?:ing)?|employer|loan|simple|rollover)\b/i.test(label) ||
      (/\bafter[ -]?tax\b/i.test(label) && !/\broth\b/i.test(label))
    )
  );
}

// Amounts in cents. Share the remaining allowance across traditional and Roth
// lines, rounding running totals so the last partial check lands on the limit.
export function limitDeferrals(
  year: number,
  amounts: number[],
  priorChecks = 0
) {
  const limit = limits[year] * 100;
  const total = amounts.reduce((a, b) => a + b, 0);
  if (!limit || !total || total * (priorChecks + 1) <= limit) return null;
  const available = Math.max(0, limit - total * priorChecks);
  let running = 0,
    assigned = 0;
  const allowed = amounts.map((n) => {
    running += n;
    const next = Math.round(available * (running / total));
    const share = next - assigned;
    assigned = next;
    return share;
  });
  return { limit, allowed, excess: total - available };
}
