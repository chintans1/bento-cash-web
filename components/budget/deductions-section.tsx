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
  tax: "Tax withholding (uncategorized)",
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
        Use an amount per paycheck or a percentage of gross pay.
      </p>
      {deductions.map((line, index) =>
        usWithholding && isReplacedByAutomaticWithholding(line.type) ? null : (
          <div
            key={rowIds[index]}
            className="grid grid-cols-5 gap-2 rounded-2xl bg-muted p-3 @page-sidebar/main:grid-cols-8"
          >
            <Input
              className="col-span-4 @page-sidebar/main:col-span-2"
              aria-label={`Deduction ${index + 1} name`}
              placeholder="e.g. 401(k)"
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
                className="col-span-5 w-full min-w-0 @page-sidebar/main:col-span-3"
              >
                <SelectValue>{() => DEDUCTION_TYPES[line.type]}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {Object.entries(DEDUCTION_TYPES)
                  .filter(
                    ([type]) =>
                      (type !== "tax" || line.type === "tax") &&
                      (!usWithholding || type !== "federal-tax")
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
              max={line.unit === "percent" ? "100" : undefined}
              step="0.01"
              className="col-span-2 @page-sidebar/main:col-span-1"
              aria-label={`Deduction ${index + 1} amount`}
              value={line.amount || ""}
              placeholder="0"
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
                className="col-span-3 w-full min-w-0 @page-sidebar/main:col-span-1"
              >
                <SelectValue>
                  {() => (line.unit === "fixed" ? "Fixed" : "% gross")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectItem value="fixed">Fixed amount</SelectItem>
                <SelectItem value="percent">% of gross</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove deduction ${index + 1}`}
              className="col-start-5 row-start-1 justify-self-end @page-sidebar/main:col-start-auto @page-sidebar/main:row-start-auto"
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
