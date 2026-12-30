import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { formatCurrency } from "@/lib/format";
import {
  paycheckNet,
  paycheckSchema,
  type RecordedPaycheck,
  type SalaryPlan,
} from "@/lib/budget";
import {
  blankCheck,
  PaycheckFields,
  paycheckValidationError,
} from "./paycheck-fields";

export function RecordPaycheckSheet({
  currency,
  onSave,
  onClose,
  finalFocus,
  plan,
  referenceDate,
}: {
  currency: string;
  onSave: (check: RecordedPaycheck) => Promise<void>;
  onClose: () => void;
  finalFocus: () => HTMLButtonElement | null;
  plan: SalaryPlan;
  referenceDate: string;
}) {
  const [open, setOpen] = useState(true);
  const [draft, setDraft] = useState(blankCheck);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  async function save() {
    if (savingRef.current) return;
    const result = paycheckSchema.safeParse(draft);
    if (!result.success) {
      setError(paycheckValidationError(result.error.issues, draft));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      await onSave(result.data);
      setOpen(false);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Couldn’t save this paycheck."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!savingRef.current) setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        finalFocus={finalFocus}
        className="bg-card text-card-foreground data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="shrink-0 border-b border-border px-panel py-panel pr-14">
          <SheetTitle>Record paycheck</SheetTitle>
          <SheetDescription>
            Use this pay period’s amounts. Leave any fields that don’t apply
            blank.
          </SheetDescription>
        </SheetHeader>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset
            disabled={saving}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-panel"
          >
            <PaycheckFields
              check={draft}
              onChange={(check) => {
                setDraft(check);
                setError(undefined);
              }}
              plan={plan}
              referenceDate={referenceDate}
              disabled={saving}
            />
          </fieldset>
          {error && (
            <p role="alert" className="px-panel py-2 text-sm text-negative">
              {error}
            </p>
          )}
          <SheetFooter className="shrink-0 flex-row flex-wrap items-center justify-between gap-3 border-t border-border px-panel py-panel-row">
            <p
              className="text-sm text-muted-foreground"
              aria-live="polite"
              aria-atomic="true"
            >
              Take-home pay{" "}
              <strong className="ml-1 text-foreground tabular-nums">
                {formatCurrency(paycheckNet(draft), currency, true)}
              </strong>
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save paycheck"}
              </Button>
            </div>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
