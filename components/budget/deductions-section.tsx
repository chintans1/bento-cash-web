"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  isReplacedByAutomaticWithholding,
  type PayrollDeduction,
} from "@/lib/budget";

const DEDUCTION_TYPES = {
  tax: "Tax withholding",
  "federal-tax": "Federal income tax",
  "other-tax": "State or local tax",
  "pretax-benefit": "Benefit exempt from federal tax and FICA",
  benefit: "Benefits and other costs",
  "pretax-investment": "Pre-tax investment",
  "posttax-investment": "Post-tax investment",
} as const;

export function DeductionsSection({
  deductions,
  rowIds,
  usWithholding,
  onAdd,
  onUpdate,
  onRemove,
}: {
  deductions: PayrollDeduction[];
  rowIds: number[];
  usWithholding: boolean;
  onAdd: () => void;
  onUpdate: (index: number, patch: Partial<PayrollDeduction>) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <div className="space-y-3 border-y border-border py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">Payroll deductions</h3>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={deductions.length >= 20}
          onClick={onAdd}
        >
          <Plus aria-hidden="true" />
          Add deduction
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Enter each amount per paycheck or as a percentage of gross pay.
      </p>
      {deductions.map((line, index) =>
        usWithholding && isReplacedByAutomaticWithholding(line.type) ? null : (
          <div
            key={rowIds[index]}
            className="grid grid-cols-5 gap-2 rounded-2xl bg-muted p-3 sm:grid-cols-4"
          >
            <Input
              className="col-span-4 sm:col-span-2"
              required
              pattern=".*\S.*"
              title="Give this deduction a name."
              aria-label={`Deduction ${index + 1} name`}
              placeholder="Name, e.g. health insurance"
              maxLength={40}
              value={line.label}
              onChange={(event) =>
                onUpdate(index, { label: event.target.value })
              }
            />
            <Select
              value={line.type}
              onValueChange={(type) => type && onUpdate(index, { type })}
            >
              <SelectTrigger
                aria-label={`Deduction ${index + 1} type`}
                className="col-span-5 w-full min-w-0 sm:col-span-2"
              >
                <SelectValue className="min-w-0 truncate">
                  {() => (
                    <span className="truncate">
                      {DEDUCTION_TYPES[line.type]}
                    </span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {Object.entries(DEDUCTION_TYPES)
                  .filter(
                    ([type]) =>
                      !usWithholding ||
                      (type !== "tax" && type !== "federal-tax")
                  )
                  .map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              min="0"
              max={line.unit === "percent" ? 100 : 1_000_000_000}
              step="0.01"
              className="col-span-2"
              aria-label={`Deduction ${index + 1} amount`}
              value={line.amount || ""}
              placeholder="Amount"
              onChange={(event) =>
                onUpdate(index, { amount: Number(event.target.value) })
              }
            />
            <Select
              value={line.unit}
              onValueChange={(unit) => unit && onUpdate(index, { unit })}
            >
              <SelectTrigger
                aria-label={`Deduction ${index + 1} unit`}
                className="col-span-3 w-full min-w-0 sm:col-span-1"
              >
                <SelectValue>
                  {() => (line.unit === "fixed" ? "Per check" : "% of gross")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectItem value="fixed">Per check</SelectItem>
                <SelectItem value="percent">% of gross</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove deduction ${index + 1}`}
              className="col-start-5 row-start-1 justify-self-end sm:col-start-4 sm:row-start-2"
              onClick={() => onRemove(index)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        )
      )}
      {usWithholding &&
        deductions.some((line) =>
          isReplacedByAutomaticWithholding(line.type)
        ) && (
          <p className="text-xs text-muted-foreground">
            Manual withholding lines are paused. Add any state or local tax as a
            separate deduction.
          </p>
        )}
    </div>
  );
}
