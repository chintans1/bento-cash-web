"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { useAppData } from "@/hooks/use-app-data";
import { ACCOUNT_TYPES, SUBTYPES_BY_TYPE } from "@/lib/accounts/investments";
import {
  formatSubtype,
  type NormalizedAccount,
} from "@/lib/accounts/normalize";
import { updateManualAccount } from "@/lib/lunchmoney/client";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const types = ACCOUNT_TYPES.map((value) => ({
  value,
  label: formatSubtype(value),
}));

export function AccountTypeEditor({ account }: { account: NormalizedAccount }) {
  const { patchAccount } = useAppData();
  const [editing, setEditing] = useState(false);
  const [type, setType] = useState(account.type);
  const [subtype, setSubtype] = useState(account.subtype ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  if (account.source !== "manual") return null;
  if (!editing)
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setType(account.type);
          setSubtype(account.subtype ?? "");
          setError(false);
          setEditing(true);
        }}
      >
        <Pencil />
        Edit type
      </Button>
    );

  const choices = SUBTYPES_BY_TYPE[type] ?? [];
  const subtypes = [
    ...new Set([
      "",
      ...choices,
      "other",
      ...(type === account.type && account.subtype ? [account.subtype] : []),
    ]),
  ].map((value) => ({ value, label: value ? formatSubtype(value) : "None" }));
  async function save() {
    if (saving) return;
    setSaving(true);
    setError(false);
    try {
      await updateManualAccount(account.rawId, {
        type,
        subtype: subtype || null,
      });
      patchAccount(account.id, type, subtype);
      setEditing(false);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="basis-full space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Select
          items={types}
          value={type}
          disabled={saving}
          onValueChange={(v) => {
            if (v && v !== type) {
              setType(v);
              setSubtype("");
            }
          }}
        >
          <SelectTrigger aria-label="Account type" size="sm" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {types.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={subtypes}
          value={subtype}
          disabled={saving}
          onValueChange={(v) => setSubtype(v ?? "")}
        >
          <SelectTrigger
            aria-label="Account subtype"
            size="sm"
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {subtypes.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {error && (
        <p role="alert" className="text-xs text-negative">
          Couldn’t save account type. Try again.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={() => setEditing(false)}
        >
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={
            saving ||
            (type === account.type && subtype === (account.subtype ?? ""))
          }
          onClick={save}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
