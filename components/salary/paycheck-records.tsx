import { useId, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  blankCheck,
  PaycheckFields,
  paycheckValidationError,
} from "./paycheck-fields";
import { formatCurrency, formatShortDate } from "@/lib/format";
import {
  MAX_RECORDED_PAYCHECKS,
  paycheckNet,
  paycheckSchema,
  type RecordedPaycheck,
  type SalaryPlan,
} from "@/lib/salary-cash-flow";

export function PaycheckRecords({
  plan,
  referenceDate,
  currency,
  onChange,
  onEditingChange,
}: {
  plan: SalaryPlan;
  referenceDate: string;
  currency: string;
  onChange: (records: RecordedPaycheck[]) => void;
  onEditingChange: (editing: boolean) => void;
}) {
  const records = plan.paychecks ?? [];
  const titleId = useId();
  const [editor, setEditor] = useState<{
    index: number;
    check: RecordedPaycheck;
  }>();
  const [error, setError] = useState("");
  const money = (value: number) => formatCurrency(value, currency, true);

  function closeEditor() {
    setEditor(undefined);
    setError("");
    onEditingChange(false);
  }

  return (
    <section
      aria-labelledby={titleId}
      className="space-y-3 border-t border-bento-hairline pt-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={titleId} className="font-medium">
          Paycheck history
        </h3>
        {!editor && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={records.length >= MAX_RECORDED_PAYCHECKS}
            onClick={() => {
              setEditor({ index: records.length, check: blankCheck });
              onEditingChange(true);
            }}
          >
            <Plus aria-hidden="true" /> Add paycheck
          </Button>
        )}
      </div>
      <p className="text-sm text-bento-subtle">
        Enter the current amounts from each pay stub. A check can include
        multiple bank deposits.
      </p>
      {editor && (
        <div className="space-y-3 rounded-2xl bg-bento-raised p-3">
          <PaycheckFields
            key={editor.index}
            check={editor.check}
            onChange={(check) => setEditor({ ...editor, check })}
            referenceDate={referenceDate}
            plan={editor.index === records.length ? plan : undefined}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              Calculated net pay{" "}
              <strong className="tabular-nums">
                {money(paycheckNet(editor.check))}
              </strong>
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={closeEditor}>
                Cancel paycheck
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const result = paycheckSchema.safeParse(editor.check);
                  if (!result.success) {
                    setError(paycheckValidationError(result.error.issues));
                    return;
                  }
                  const next = [...records];
                  next[editor.index] = result.data;
                  onChange(next);
                  closeEditor();
                }}
              >
                Apply paycheck
              </Button>
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-bento-negative">
              {error}
            </p>
          )}
        </div>
      )}
      {records.length > 0 && (
        <ul className="max-h-48 divide-y divide-bento-hairline overflow-y-auto">
          {records.map((check, index) => (
            <li
              key={index}
              className="flex flex-wrap items-center justify-between gap-2 py-1"
            >
              <span className="text-sm tabular-nums">
                {formatShortDate(check.date)} · {check.date.slice(0, 4)} ·{" "}
                {money(paycheckNet(check))} net
              </span>
              <span className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Edit paycheck ${index + 1}`}
                  disabled={!!editor}
                  onClick={() => {
                    setEditor({ index, check });
                    onEditingChange(true);
                  }}
                >
                  <Pencil aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Remove paycheck ${index + 1}`}
                  disabled={!!editor}
                  onClick={() =>
                    onChange(records.filter((_, row) => row !== index))
                  }
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
