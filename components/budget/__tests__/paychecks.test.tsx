import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { EMPTY_SALARY_PLAN, paycheckSchema } from "@/lib/budget";
import { blankCheck, paycheckValidationError } from "../paycheck-fields";
import { PaycheckComparison } from "../paycheck-comparison";
import { PaycheckRecords } from "../paycheck-records";

const check = { ...blankCheck, date: "2026-06-15", gross: 500 };

it.each([
  [{ date: "" }, "Choose a pay date"],
  [{ gross: 0 }, "Enter your gross pay"],
  [{ pretax: 501 }, "more than gross pay"],
  [{ investments: 10 }, "Include your investment amount"],
])("identifies the issue with %o", (patch, message) => {
  const draft = { ...check, ...patch };
  const result = paycheckSchema.safeParse(draft);
  expect(paycheckValidationError(result.error!.issues, draft)).toContain(
    message
  );
});

it("shows the newest paychecks first without reordering the draft", () => {
  const paychecks = Array.from({ length: 6 }, (_, i) => ({
    ...check,
    date: "2026-06-0" + (i + 1),
  }));
  const html = renderToStaticMarkup(
    <PaycheckRecords
      plan={{ ...EMPTY_SALARY_PLAN, paychecks }}
      referenceDate={check.date}
      currency="USD"
      onChange={() => {}}
      onEditingChange={() => {}}
    />
  );
  expect(html.indexOf("Jun 6")).toBeLessThan(html.indexOf("Jun 5"));
  expect(html).not.toContain("Jun 1,");
  expect(html).toContain("Page 1 of 2");
  expect(paychecks[0].date).toBe("2026-06-01");
});

it("distinguishes higher withholding from lower take-home pay", () => {
  const html = renderToStaticMarkup(
    <PaycheckComparison
      check={{ ...check, federal: 40 }}
      currency="USD"
      comparison={{
        forecastNet: 470,
        netDifference: -10,
        lines: [
          { label: "Gross pay", planned: 500, posted: 500, difference: 0 },
          {
            label: "Federal income tax",
            planned: 30,
            posted: 40,
            difference: 10,
          },
          { label: "Other deductions", planned: 0, posted: 0, difference: 0 },
        ],
      }}
    />
  );
  expect(html).toContain("$10.00 below forecast");
  expect(html).toContain("Federal income tax $10.00 above forecast");
  expect(html).not.toContain("Other deductions");
});
