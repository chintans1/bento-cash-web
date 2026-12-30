import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { formatShortDate } from "@/lib/format";
import {
  paycheckSuggestions,
  paycheckNet,
  type RecordedPaycheck,
  type SalaryPlan,
} from "@/lib/budget";

const fields = {
  gross: "Gross pay",
  federal: "Federal tax",
  stateAndLocal: "State and local tax",
  socialSecurity: "Social Security",
  medicare: "Medicare",
  pretax: "Pre-tax deductions",
  posttax: "After-tax deductions",
  investments: "Your investments",
} as const;

export const blankCheck: RecordedPaycheck = {
  date: "",
  gross: 0,
  pretax: 0,
  federal: 0,
  stateAndLocal: 0,
  socialSecurity: 0,
  medicare: 0,
  posttax: 0,
  investments: 0,
};

export function PaycheckFields({
  check,
  onChange,
  referenceDate,
  plan,
  disabled,
}: {
  check: RecordedPaycheck;
  onChange: (check: RecordedPaycheck) => void;
  referenceDate: string;
  plan?: SalaryPlan;
  disabled?: boolean;
}) {
  const id = useId();
  const suggestions = useMemo(
    () =>
      plan &&
      paycheckSuggestions(plan, check.date || referenceDate, !!check.date),
    [plan, check.date, referenceDate]
  );
  const [source, setSource] = useState<string>();
  const defaultMonth = new Date(`${referenceDate}T12:00:00`);

  function amount(key: keyof typeof fields) {
    return (
      <Field className="justify-end">
        <FieldLabel htmlFor={`${id}-${key}`}>{fields[key]}</FieldLabel>
        <Input
          id={`${id}-${key}`}
          type="number"
          inputMode="decimal"
          min={key === "gross" ? 0.01 : 0}
          step="0.01"
          aria-required={key === "gross"}
          aria-describedby={
            key === "investments" ? `${id}-investment-note` : undefined
          }
          placeholder="0.00"
          value={check[key] || ""}
          onChange={(event) =>
            onChange({ ...check, [key]: Number(event.target.value) })
          }
        />
      </Field>
    );
  }

  return (
    <div className="@container/paycheck space-y-panel-row">
      <div className="grid gap-3 @xs/paycheck:grid-cols-2">
        <Field>
          <FieldTitle>Pay date</FieldTitle>
          <DatePicker
            label="Pay date"
            value={check.date}
            defaultMonth={defaultMonth}
            disabled={disabled}
            onChange={(date) => {
              setSource(undefined);
              onChange({ ...check, date });
            }}
          />
        </Field>
        {amount("gross")}
      </div>
      {suggestions && (suggestions.previous || suggestions.estimate) && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {suggestions.previous && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={disabled}
                onClick={() => {
                  if (!suggestions.previous) return;
                  onChange({ ...suggestions.previous, date: check.date });
                  setSource(
                    `Copied amounts from ${formatShortDate(suggestions.previous.date)}, ${suggestions.previous.date.slice(0, 4)}.`
                  );
                }}
              >
                Copy {formatShortDate(suggestions.previous.date)} paycheck
              </Button>
            )}
            {suggestions.estimate && (
              <Button
                type="button"
                size="sm"
                variant={suggestions.previous ? "ghost" : "secondary"}
                disabled={disabled}
                onClick={() => {
                  if (!suggestions.estimate) return;
                  onChange({ ...suggestions.estimate, date: check.date });
                  setSource(
                    suggestions.missingTaxBreakdown
                      ? "Applied the payroll estimate. Fill in any missing withholding from your stub."
                      : "Applied the payroll estimate. Check the amounts against your stub."
                  );
                }}
              >
                Use estimate
              </Button>
            )}
          </div>
          <p role="status" className="text-xs text-muted-foreground">
            {source ??
              "Prefilling replaces all amounts. Check them against your pay stub."}
          </p>
        </div>
      )}
      <fieldset className="grid min-w-0 grid-cols-2 gap-3 border-t border-border pt-2">
        <legend className="pr-2 text-sm font-semibold">Taxes withheld</legend>
        {amount("federal")}
        {amount("stateAndLocal")}
        {amount("socialSecurity")}
        {amount("medicare")}
      </fieldset>
      <fieldset className="min-w-0 space-y-3 border-t border-border pt-2">
        <legend className="pr-2 text-sm font-semibold">Other deductions</legend>
        <div className="grid grid-cols-2 gap-3">
          {amount("pretax")}
          {amount("posttax")}
        </div>
        {amount("investments")}
        <p
          id={`${id}-investment-note`}
          className="text-xs text-muted-foreground"
        >
          Enter only your share already included in the deductions above. Leave
          out employer contributions.
        </p>
      </fieldset>
    </div>
  );
}

export function paycheckValidationError(
  issues: { path: PropertyKey[]; message: string }[],
  check: RecordedPaycheck
) {
  const key = issues[0]?.path[0];
  if (key === "date") return "Choose a pay date.";
  if (key === "gross" && check.gross <= 0)
    return "Enter your gross pay before taxes and deductions.";
  if (typeof key === "string" && Object.hasOwn(fields, key))
    return `Check the amount for ${fields[key as keyof typeof fields].toLowerCase()}.`;
  if (paycheckNet(check) < 0)
    return "Taxes and deductions add up to more than gross pay. Check the amounts on your stub.";
  return "Include your investment amount in the pre-tax or after-tax deductions above.";
}
