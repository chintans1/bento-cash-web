import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UpcomingBillsCard } from "../upcoming-bills-card";

describe("UpcomingBillsCard with no bills", () => {
  function render(loading: boolean, error: boolean) {
    return renderToStaticMarkup(
      <UpcomingBillsCard
        bills={[]}
        loading={loading}
        error={error}
        primaryCurrency="usd"
      />
    );
  }

  it("leaves no empty card after a successful load", () => {
    expect(render(false, false)).toBe("");
  });

  it("shows loading progress until the schedule is known", () => {
    expect(render(true, false)).toContain("Loading upcoming bills");
  });

  it("keeps failures visible", () => {
    expect(render(false, true)).toContain("Couldn’t load upcoming bills");
  });
});
