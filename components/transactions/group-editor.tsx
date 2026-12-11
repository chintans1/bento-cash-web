"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import type { Transaction, GroupInput } from "@/lib/lunchmoney/client";
import { groupTransactions } from "@/lib/lunchmoney/client";
import { groupError } from "@/lib/lunchmoney/transaction-structure";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { CategoryPicker, type CategoryOption } from "./category-picker";
import { GroupMemberList } from "./group-member-list";

export function GroupEditor({
  transactions,
  categories,
  onClose,
  onCommitted,
}: {
  transactions: Transaction[];
  categories: CategoryOption[];
  onClose: () => void;
  onCommitted: () => Promise<void>;
}) {
  const id = useId();
  const first = transactions[0];
  const [payee, setPayee] = useState(first?.payee ?? "");
  const [date, setDate] = useState(first?.date ?? "");
  const [categoryId, setCategoryId] = useState<number | null>(() =>
    transactions.every((tx) => tx.category_id === first?.category_id)
      ? (first?.category_id ?? null)
      : null
  );
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [open, setOpen] = useState(true);

  const input: GroupInput = {
    ids: transactions.map((tx) => tx.id),
    payee: payee.trim(),
    date,
    category_id: categoryId,
    notes: notes.trim() || null,
    status: transactions.every((tx) => tx.status === "reviewed")
      ? "reviewed"
      : "unreviewed",
  };
  const validation = groupError(input);
  const changed =
    payee !== (first?.payee ?? "") ||
    date !== (first?.date ?? "") ||
    categoryId !==
      (transactions.every((tx) => tx.category_id === first?.category_id)
        ? (first?.category_id ?? null)
        : null) ||
    notes !== "";

  function requestClose() {
    if (busy) return;
    if (changed) setConfirmDiscard(true);
    else setOpen(false);
  }

  async function save() {
    if (validation || busy) return;
    setBusy(true);
    setError(null);
    try {
      await groupTransactions(input);
      await onCommitted().catch(() => undefined);
      setOpen(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not group transactions"
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && requestClose()}
      onOpenChangeComplete={(next) => !next && onClose()}
    >
      <SheetContent
        showCloseButton={false}
        className="overflow-hidden bg-card text-card-foreground data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
      >
        <div className="flex h-full flex-col" aria-busy={busy}>
          <header className="flex items-start gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Transaction group
              </p>
              <SheetTitle className="font-heading text-xl font-bold">
                Group transactions
              </SheetTitle>
              <SheetDescription className="mt-1 text-sm text-muted-foreground">
                {transactions.length} transactions
              </SheetDescription>
            </div>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="Close group editor"
              disabled={busy}
              onClick={requestClose}
            >
              <X />
            </Button>
          </header>
          <div
            inert={busy}
            className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6"
          >
            <div className="space-y-4">
              <Field>
                <FieldLabel htmlFor={`${id}-payee`}>Group payee</FieldLabel>
                <Input
                  id={`${id}-payee`}
                  aria-label="Group payee"
                  value={payee}
                  onChange={(e) => setPayee(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-date`}>Group date</FieldLabel>
                <Input
                  id={`${id}-date`}
                  aria-label="Group date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </Field>
              <Field>
                <FieldTitle>Category</FieldTitle>
                <CategoryPicker
                  categoryId={categoryId}
                  categoryName={
                    categories.find((item) => item.id === categoryId)?.name ??
                    "Uncategorized"
                  }
                  options={categories}
                  appearance="field"
                  onChange={setCategoryId}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
                <Textarea
                  id={`${id}-notes`}
                  aria-label="Group notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </Field>
            </div>
            <section>
              <h3 className="mb-2 text-sm font-semibold">
                Transactions in this group
              </h3>
              <GroupMemberList transactions={transactions} />
            </section>
          </div>
          <footer className="border-t border-border bg-card px-5 py-4 sm:px-6">
            {error && (
              <p role="alert" className="mb-3 text-sm text-negative">
                {error}
              </p>
            )}
            {confirmDiscard ? (
              <div className="space-y-2">
                <p className="text-sm">Discard this group draft?</p>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setConfirmDiscard(false)}
                  >
                    Keep editing
                  </Button>
                  <Button variant="destructive" onClick={() => setOpen(false)}>
                    Discard draft
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end">
                <Button
                  disabled={!!validation || busy}
                  onClick={() => void save()}
                >
                  {busy
                    ? "Grouping…"
                    : `Group ${transactions.length} transactions`}
                </Button>
              </div>
            )}
          </footer>
        </div>
      </SheetContent>
    </Sheet>
  );
}
