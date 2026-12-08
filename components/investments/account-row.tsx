"use client";

import { useState } from "react";
import { Pencil, X, Check } from "lucide-react";
import type { AccountType } from "@lunch-money/lunch-money-js-v2";
import {
  type NormalizedAccount,
  formatSubtype,
  formatUpdated,
} from "@/lib/accounts/normalize";
import { updateManualAccount } from "@/lib/lunchmoney/client";
import { formatCurrency } from "@/lib/format";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_TYPES,
  INVESTMENT_SUBTYPE_OPTIONS,
  OTHER_SUBTYPE_OPTIONS,
} from "@/lib/accounts/investments";

export function AccountRow({
  account,
  primaryCurrency,
  onSaved,
}: {
  account: NormalizedAccount;
  primaryCurrency: string;
  onSaved: (id: string, type: AccountType, subtype: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editType, setEditType] = useState(account.type);
  const [editSubtype, setEditSubtype] = useState(account.subtype ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showNative =
    account.currency.toLowerCase() !== primaryCurrency.toLowerCase();
  const isInactive = account.status !== "active";

  function startEdit() {
    setEditType(account.type);
    setEditSubtype(account.subtype ?? "");
    setError(null);
    setEditing(true);
  }

  async function saveEdit() {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      await updateManualAccount(account.rawId, {
        type: editType,
        subtype: editSubtype || undefined,
      });
      onSaved(account.id, editType, editSubtype);
      setEditing(false);
    } catch {
      setError(
        "Could not save account classification. Your changes are still here; try again."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="border-b border-border/50 py-3 last:border-0">
      {editing ? (
        <div className="flex flex-col gap-3">
          <span className="min-w-0 text-sm font-medium wrap-anywhere">
            {account.name}
          </span>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Type</label>
              <Select
                value={editType}
                onValueChange={(v) => setEditType(v as AccountType)}
              >
                <SelectTrigger
                  aria-label="Account type"
                  disabled={saving}
                  size="sm"
                  className="h-10 w-36"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Subtype</label>
              <Select
                value={editSubtype}
                onValueChange={(v) => setEditSubtype(v ?? "")}
              >
                <SelectTrigger
                  aria-label="Account subtype"
                  disabled={saving}
                  size="sm"
                  className="h-10 w-40"
                >
                  <SelectValue placeholder="— none —" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">— none —</SelectItem>
                  <SelectSeparator />
                  <SelectGroup>
                    <SelectLabel>Investment</SelectLabel>
                    {INVESTMENT_SUBTYPE_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s}>
                        {formatSubtype(s)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectSeparator />
                  <SelectGroup>
                    <SelectLabel>Other</SelectLabel>
                    {OTHER_SUBTYPE_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s}>
                        {formatSubtype(s)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="sm" onClick={saveEdit} disabled={saving}>
                <Check className="h-3 w-3" />
                {saving ? "Saving…" : "Save"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditing(false)}
                disabled={saving}
              >
                <X className="h-3 w-3" />
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                title={account.name}
                className={cn(
                  "min-w-0 truncate text-sm font-medium",
                  isInactive && "text-muted-foreground"
                )}
              >
                {account.name}
              </span>
              {account.subtype && (
                <Badge variant="secondary">
                  {formatSubtype(account.subtype)}
                </Badge>
              )}
              {isInactive && (
                <Badge variant="secondary">{account.status}</Badge>
              )}
              {account.source === "manual" && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={startEdit}
                  title="Edit type / subtype"
                  aria-label={`Edit classification for ${account.name}`}
                  className="text-muted-foreground/60 hover:text-foreground"
                >
                  <Pencil className="h-3 w-3" />
                </Button>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground capitalize">
              {account.type}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-0.5">
            {account.balanceValid ? (
              <>
                <span className="font-mono text-sm font-medium tabular-nums">
                  {showNative
                    ? formatCurrency(account.balance, account.currency, true)
                    : formatCurrency(account.toBase, primaryCurrency, true)}
                </span>
                {showNative && (
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    ≈ {formatCurrency(account.toBase, primaryCurrency, true)}
                  </span>
                )}
              </>
            ) : (
              <span className="text-sm text-muted-foreground">—</span>
            )}
            <span className="text-xs text-muted-foreground">
              {formatUpdated(account.lastUpdated)}
            </span>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-negative">
          {error}
        </p>
      )}
    </li>
  );
}
