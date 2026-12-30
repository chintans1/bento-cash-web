import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildMintImportPreview } from "@/lib/lunchmoney/mint-import";
import { ImportPages } from "../import-pages";
import { MintImportReview } from "../mint-import-review";

describe("Import review pages", () => {
  it("shows a single page without navigation and labels the final partial page", () => {
    const page = (offset: number, total: number) =>
      renderToStaticMarkup(
        <ImportPages offset={offset} total={total} onChange={() => {}} />
      );
    expect(page(0, 20)).toBe("");
    expect(page(20, 21)).toContain("21–21 of 21");
    expect(page(20, 21)).toMatch(/<button[^>]*disabled[^>]*>Next/);
  });

  it("summarizes all months but renders only the first 20 rows", () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({
      month: new Date(Date.UTC(2023, i, 1)).toISOString().slice(0, 7),
      assets: 100,
      debts: 0,
      net: 100,
    }));
    const preview = buildMintImportPreview(
      rows,
      [],
      [],
      [],
      "keep_lunch_money"
    );
    const html = renderToStaticMarkup(
      <MintImportReview
        preview={preview}
        currency="usd"
        policy="keep_lunch_money"
        onPolicyChange={() => {}}
      />
    );
    expect(html).toContain("1–20 of 25");
    expect(
      html.match(/<tbody[\s\S]*?<\/tbody>/)?.[0].match(/<tr\b/g)
    ).toHaveLength(20);
  });
});
