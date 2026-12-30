import { renderToStaticMarkup } from "react-dom/server";
import { it, expect, vi } from "vitest";
import { SpendingSuggestions } from "../spending-suggestions";
import { useSpendingHistory } from "../spending-history";

vi.mock("@/hooks/use-app-data", () => ({
  useAppData: () => ({
    catGroups: [
      {
        groupId: 10,
        groupName: "Home",
        items: [
          { id: 1, name: "Rent" },
          { id: 2, name: "Utilities" },
        ],
      },
    ],
  }),
}));
vi.mock("../spending-history", () => ({ useSpendingHistory: vi.fn() }));

function render(posted: number) {
  return renderToStaticMarkup(
    <SpendingSuggestions
      history={{ categoryMap: new Map(), paycheckCategoryId: null }}
      monthKey="2026-11"
      id={10}
      posted={posted}
      money={(n) => "$" + n}
      currency="USD"
      apply={() => {}}
      disabled={false}
      selectedAmount={posted}
    />
  );
}

it("includes child categories and offers each distinct amount once", () => {
  const history = vi.mocked(useSpendingHistory);
  history
    .mockReturnValueOnce(
      ["Oct", "Sep", "Aug"].map((label, i) => ({
        label,
        totals: new Map([
          [1, 100],
          [2, 20 * i],
          [3, 900],
        ]),
        variable: new Map(),
      }))
    )
    .mockReturnValueOnce(undefined);
  const html = render(100);
  expect(html).toContain("Use $120 from 3-month average");
  expect(html).toContain("Use $100 from Oct spending, current amount");
  expect(html.match(/<button/g)).toHaveLength(2);
  expect(history).toHaveBeenLastCalledWith("2026-11", undefined, 3, 3);
});

it("still offers the posted amount if history is unavailable", () => {
  vi.mocked(useSpendingHistory).mockReturnValueOnce(null);
  const html = render(50);
  expect(html).toContain("Recent spending unavailable.");
  expect(html).toContain("Use $50 from Posted spending");
  expect(html).not.toContain("6-month spending history");
});
