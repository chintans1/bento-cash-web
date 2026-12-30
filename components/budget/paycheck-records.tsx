import { useId, useState, useRef, useMemo, useCallback } from "react";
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
} from "@/lib/budget";

const pageSize = 5;
const emptyRecords: RecordedPaycheck[] = [];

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
  const records = plan.paychecks ?? emptyRecords;
  const sorted = useMemo(
    () =>
      records
        .map((check, index) => ({ check, index }))
        .sort(
          (a, b) =>
            b.check.date.localeCompare(a.check.date) || b.index - a.index
        ),
    [records]
  );
  const [page, setPage] = useState(0);
  const lastPage = Math.max(0, Math.ceil(records.length / pageSize) - 1);
  const currentPage = Math.min(lastPage, page);
  const [removing, setRemoving] = useState<number>();
  const currentHeading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const focusOnMount = useCallback(
    (node: HTMLElement | null) => node?.focus(),
    []
  );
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
    currentHeading.current?.focus();
  }

  return (
    <section
      aria-labelledby={titleId}
      className="space-y-3 border-t border-border pt-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id={titleId}
          ref={currentHeading}
          tabIndex={-1}
          className="font-medium"
        >
          Paycheck history
        </h3>
        {!editor && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={
              records.length >= MAX_RECORDED_PAYCHECKS || removing !== undefined
            }
            onClick={() => {
              setEditor({ index: records.length, check: blankCheck });
              onEditingChange(true);
            }}
          >
            <Plus aria-hidden="true" /> Add paycheck
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {records.length >= MAX_RECORDED_PAYCHECKS
          ? `You’ve reached the limit of ${MAX_RECORDED_PAYCHECKS} paychecks. Remove an older entry to add another.`
          : "Optional. Record one entry per pay stub, even when the pay is split across accounts."}
      </p>
      {editor && (
        <div className="space-y-3 rounded-2xl bg-muted p-3">
          <h4
            className="text-sm font-semibold"
            tabIndex={-1}
            ref={focusOnMount}
          >
            {editor.index === records.length ? "New paycheck" : "Edit paycheck"}
          </h4>
          <PaycheckFields
            key={editor.index}
            check={editor.check}
            onChange={(check) => {
              setError("");
              setEditor({ ...editor, check });
            }}
            referenceDate={referenceDate}
            plan={editor.index === records.length ? plan : undefined}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              Take-home pay{" "}
              <strong className="tabular-nums">
                {money(paycheckNet(editor.check))}
              </strong>
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={closeEditor}>
                Cancel entry
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const result = paycheckSchema.safeParse(editor.check);
                  if (!result.success) {
                    setError(
                      paycheckValidationError(result.error.issues, editor.check)
                    );
                    return;
                  }
                  const next = [...records];
                  next[editor.index] = result.data;
                  let before = 0;
                  for (const { check, index } of sorted) {
                    if (check.date < result.data.date) break;
                    if (
                      index !== editor.index &&
                      (check.date > result.data.date || index > editor.index)
                    )
                      before++;
                  }
                  setPage(Math.floor(before / pageSize));
                  onChange(next);
                  closeEditor();
                }}
              >
                {editor.index === records.length
                  ? "Add to plan"
                  : "Apply changes"}
              </Button>
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-negative">
              {error}
            </p>
          )}
        </div>
      )}
      {records.length > 0 && (
        <ul className="divide-y divide-border">
          {sorted
            .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
            .map(({ check, index }) => (
              <li
                key={index}
                className="flex flex-wrap items-center justify-between gap-2 py-1"
              >
                <span className="text-sm tabular-nums">
                  {formatShortDate(check.date)}, {check.date.slice(0, 4)}
                  <span className="block text-xs text-muted-foreground">
                    {money(paycheckNet(check))} take-home
                  </span>
                </span>
                {removing === index ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      ref={focusOnMount}
                      size="sm"
                      onClick={() => {
                        setRemoving(undefined);
                        currentHeading.current?.focus();
                      }}
                    >
                      Keep
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        onChange(records.filter((_, row) => row !== index));
                        setRemoving(undefined);
                        setPage(currentPage);
                        currentHeading.current?.focus();
                      }}
                    >
                      Remove paycheck
                    </Button>
                  </div>
                ) : (
                  <span className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-lg"
                      aria-label={`Edit paycheck from ${check.date}, ${money(paycheckNet(check))}`}
                      disabled={!!editor || removing !== undefined}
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
                      aria-label={`Remove paycheck from ${check.date}, ${money(paycheckNet(check))}`}
                      disabled={!!editor || removing !== undefined}
                      onClick={() => setRemoving(index)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </span>
                )}
              </li>
            ))}
        </ul>
      )}
      {lastPage > 0 && (
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!!editor || removing !== undefined || currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Newer
          </Button>
          <span className="text-xs text-muted-foreground" role="status">
            Page {currentPage + 1} of {lastPage + 1}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={
              !!editor || removing !== undefined || currentPage === lastPage
            }
            onClick={() => setPage(currentPage + 1)}
          >
            Older
          </Button>
        </div>
      )}
    </section>
  );
}
