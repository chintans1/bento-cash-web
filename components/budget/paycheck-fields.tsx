import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { formatShortDate } from "@/lib/format";
import {
  paycheckSuggestions,
  type RecordedPaycheck,
  type SalaryPlan,
} from "@/lib/budget";

const fields = [
  ["gross", "Gross pay"],
  ["pretax", "Total pre-tax deductions"],
  ["federal", "Federal income tax"],
  ["stateAndLocal", "State and local tax"],
  ["socialSecurity", "Social Security"],
  ["medicare", "Medicare"],
  ["posttax", "Total post-tax deductions"],
  ["investments", "Employee investments included in deductions"],
] as const;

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
  const suggestions =
    plan &&
    paycheckSuggestions(plan, check.date || referenceDate, !!check.date);
  const [source, setSource] = useState<string>();
  const defaultMonth = new Date(`${referenceDate}T12:00:00`);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field className="sm:col-span-2">
        <FieldTitle>Check date</FieldTitle>
        <DatePicker
          label="Check date"
          value={check.date}
          defaultMonth={defaultMonth}
          disabled={disabled}
          onChange={(date) => onChange({ ...check, date })}
        />
      </Field>
      {suggestions && (suggestions.previous || suggestions.estimate) && (
        <div className="space-y-2 border-b border-border pb-panel-row sm:col-span-2">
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
                Use {formatShortDate(suggestions.previous.date)} paycheck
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
                Use payroll estimate
              </Button>
            )}
          </div>
          <p role="status" className="text-xs text-muted-foreground">
            {source ??
              "Fill in amounts from a suggestion, then check them against your stub."}
          </p>
        </div>
      )}
      {fields.map(([key, label]) => (
        <Field key={key}>
          <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
          <Input
            id={`${id}-${key}`}
            type="number"
            min={0}
            step="0.01"
            placeholder="0.00"
            value={check[key] || ""}
            onChange={(event) =>
              onChange({ ...check, [key]: Number(event.target.value) })
            }
          />
        </Field>
      ))}
    </div>
  );
}

export function paycheckValidationError(
  issues: { path: PropertyKey[]; message: string }[]
) {
  return (
    issues.find(({ path }) => path.length === 0)?.message ??
    "Enter a valid check date, gross pay, and deduction amounts."
  );
}
