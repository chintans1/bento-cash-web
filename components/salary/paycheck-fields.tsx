import { Input } from "@/components/ui/input";
import type { RecordedPaycheck } from "@/lib/salary-cash-flow";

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
}: {
  check: RecordedPaycheck;
  onChange: (check: RecordedPaycheck) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-xs font-medium">
        <span>Check date</span>
        <Input
          type="text"
          placeholder="YYYY-MM-DD"
          maxLength={10}
          value={check.date}
          onChange={(event) => onChange({ ...check, date: event.target.value })}
        />
      </label>
      {fields.map(([key, label]) => (
        <label key={key} className="space-y-1 text-xs font-medium">
          <span>{label}</span>
          <Input
            type="number"
            min={0}
            step="0.01"
            placeholder="0.00"
            value={check[key] || ""}
            onChange={(event) =>
              onChange({ ...check, [key]: Number(event.target.value) })
            }
          />
        </label>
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
