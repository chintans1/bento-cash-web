"use client";

import { useState } from "react";
import { INVESTMENT_GROUPS } from "@/lib/accounts/investments";
import type { Targets } from "@/lib/accounts/allocation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AllocationTargets({
  targets,
  onSave,
  onCancel,
}: {
  targets: Targets | null;
  onSave: (value: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      INVESTMENT_GROUPS.map(({ id }) => [
        id,
        targets?.[id] ? String(targets[id] / 10) : "",
      ])
    )
  );
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const values: Targets = {};
  let total = 0;
  for (const [id, raw] of Object.entries(draft)) {
    const amount = Math.round(Number(raw) * 10);
    values[id] = amount;
    total += amount;
  }

  async function save(value: string) {
    setSaving(true);
    if (await onSave(value)) onCancel();
    else {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (total === 1000 && !saving) void save(JSON.stringify(values));
      }}
    >
      <fieldset disabled={saving} className="space-y-2 text-xs">
        <legend className="mb-2 font-medium">Target by account type</legend>
        {INVESTMENT_GROUPS.map(({ id, label, color }) => (
          <label key={id} className="flex items-center gap-2">
            <span
              className="size-2 shrink-0 rounded-full bg-(--allocation)"
              style={{ "--allocation": color } as React.CSSProperties}
            />
            <span className="flex-1">{label}</span>
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              placeholder="0"
              inputMode="decimal"
              className="h-8 w-20 text-right tabular-nums"
              value={draft[id]}
              onChange={(event) =>
                setDraft({ ...draft, [id]: event.target.value })
              }
            />
            %
          </label>
        ))}
        <p
          aria-live="polite"
          className="border-t pt-3 text-right font-medium tabular-nums"
        >
          Total {(total / 10).toFixed(1)}% of 100%
        </p>
        {failed && (
          <p role="alert" className="text-negative">
            Couldn’t save targets. Try again.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-1">
          {targets && (
            <Button
              type="button"
              className="mr-auto"
              size="xs"
              variant="ghost"
              onClick={() => void save("")}
            >
              Clear targets
            </Button>
          )}
          <Button type="button" size="xs" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" size="xs" disabled={saving || total !== 1000}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
