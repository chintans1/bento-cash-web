import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReportBreakdown } from "../report-breakdown";

const row = {
  key: "rent",
  name: "Rent",
  amount: 300,
  previous: 250,
  categoryId: 7,
  months: new Map([
    ["2026-10", 250],
    ["2026-11", 300],
  ]),
};
describe("Report breakdown", () => {
  it("keeps long merchant lists searchable with bounded pages and change sorting", () => {
    const html = renderToStaticMarkup(
      <ReportBreakdown
        rows={Array.from({ length: 12 }, (_, i) => ({
          ...row,
          key: String(i),
          name: "Merchant " + i,
        }))}
        currency="usd"
        periodStart="2026-11"
        total={3600}
        kind="merchant"
      />
    );
    expect(html).toContain("Search merchants");
    expect(html).toContain("Biggest change");
    expect(html).toContain("1–8 of 12");
    expect(html).toContain("Merchant 7");
    expect(html).not.toContain("Merchant 8");
  });
  it("links both comparison periods to the correct category and month", () => {
    const html = renderToStaticMarkup(
      <ReportBreakdown
        rows={[row]}
        currency="eur"
        periodStart="2026-11"
        total={600}
        kind="category"
      />
    );
    expect(html).toContain("November 2026");
    expect(html).toContain("October 2026");
    expect(html).toContain("50.0%");
    expect(html).toContain("+€50.00");
    expect(html).toContain(
      "direction=spending&amp;category=7&amp;month=2026-11"
    );
    expect(html).toContain(
      "direction=spending&amp;category=7&amp;month=2026-10"
    );
    expect(html).toContain("Previous period");
  });
  it("preserves income filters and avoids undefined shares for prior-only activity", () => {
    const html = renderToStaticMarkup(
      <ReportBreakdown
        rows={[
          {
            ...row,
            categoryId: undefined,
            payee: "A & B",
            amount: 0,
            months: new Map([["2026-10", 250]]),
          },
        ]}
        currency="usd"
        periodStart="2026-11"
        total={0}
        kind="source"
      />
    );
    expect(html).toContain(
      "direction=income&amp;payee=A+%26+B&amp;month=2026-10"
    );
    expect(html).not.toMatch(/NaN|Infinity/);
  });
});
