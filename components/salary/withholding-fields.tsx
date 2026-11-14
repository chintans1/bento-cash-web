import { useId } from "react";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FILING_STATUSES,
  US_PAYROLL_TAX_YEAR,
  type WithholdingInputs,
} from "@/lib/payroll-withholding";
import { DEFAULT_US_WITHHOLDING } from "@/lib/salary-cash-flow";

const adjustments = [
  { key: "credits", label: "Annual credits (Step 3)" },
  { key: "otherIncome", label: "Annual other income (Step 4a)" },
  { key: "deductions", label: "Annual deductions (Step 4b)" },
  { key: "extraPerCheck", label: "Extra per paycheck (Step 4c)" },
] as const;

export function WithholdingFields({
  value,
  onChange,
}: {
  value: WithholdingInputs | undefined;
  onChange: (value: WithholdingInputs | undefined) => void;
}) {
  const id = useId();
  return (
    <section
      className="space-y-3 border-t border-bento-hairline pt-panel"
      aria-labelledby={id}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={id} className="font-medium">
          Tax withholding
        </h3>
        <SegmentedControl
          label="Tax withholding method"
          value={value ? "estimate" : "manual"}
          options={[
            { value: "estimate", label: "Estimate U.S. tax" },
            { value: "manual", label: "Manual" },
          ]}
          onChange={(mode) =>
            onChange(
              mode === "estimate"
                ? (value ?? DEFAULT_US_WITHHOLDING)
                : undefined
            )
          }
        />
      </div>
      {value ? (
        <>
          <p className="text-sm text-pretty text-bento-subtle">
            Uses {US_PAYROLL_TAX_YEAR} rates for federal income tax, Social
            Security and Medicare. Add state or local withholding separately
            below.
          </p>
          <div className="grid items-end gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <label className="text-sm font-medium" htmlFor={`${id}-status`}>
                W-4 filing status
              </label>
              <Select
                value={value.status}
                onValueChange={(status) =>
                  status && onChange({ ...value, status })
                }
              >
                <SelectTrigger id={`${id}-status`} className="w-full">
                  <SelectValue>
                    {() => FILING_STATUSES[value.status]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {Object.entries(FILING_STATUSES).map(([key, label]) => (
                    <SelectItem key={key} value={key}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input
                className="size-4 accent-primary"
                type="checkbox"
                checked={value.multipleJobs}
                onChange={(event) =>
                  onChange({ ...value, multipleJobs: event.target.checked })
                }
              />
              W-4 Step 2 checkbox
            </label>
          </div>
          <details className="rounded-2xl bg-bento-raised px-3">
            <summary className="min-h-10 cursor-pointer py-2.5 text-sm font-medium">
              W-4 adjustments
            </summary>
            <div className="grid gap-3 pb-3 sm:grid-cols-2">
              {adjustments.map(({ key, label }) => (
                <label
                  key={key}
                  className="min-w-0 space-y-1.5 text-sm font-medium"
                >
                  <span>{label}</span>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={value[key] || ""}
                    placeholder="0"
                    onChange={(event) =>
                      onChange({ ...value, [key]: Number(event.target.value) })
                    }
                  />
                </label>
              ))}
            </div>
          </details>
        </>
      ) : (
        <p className="text-sm text-bento-subtle">
          Add withholding from your pay stub as a deduction.
        </p>
      )}
    </section>
  );
}
