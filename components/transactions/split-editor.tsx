"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Plus, Trash2, X } from "lucide-react";
import type {
  Transaction,
  RecurringItem,
  Tag,
  SplitParts,
} from "@/lib/lunchmoney/client";
import {
  getTransaction,
  replaceSplit,
  splitTransaction,
  updateTransaction,
  updateSplitChildRecurring,
  unsplitTransaction,
} from "@/lib/lunchmoney/client";
import {
  amountForEditing,
  splitBalance,
  SPLIT_TOTAL_ERROR,
  applySplitRecurringLinks,
  defaultSplitAmounts,
  equalSplitAmounts,
  remainingSplitAmount,
  reviewSplitChildren,
  recurringItemName,
  splitCategoryId,
  splitCategoryError,
  splitError,
  suggestRecurringItems,
} from "@/lib/lunchmoney/transaction-structure";
import { formatCurrency, formatShortDate } from "@/lib/format";
import {
  confirmedRecurringId,
  recurringMatch,
} from "@/lib/lunchmoney/recurring-match";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CategoryPicker, type CategoryOption } from "./category-picker";
import { TransactionAmountInput } from "./transaction-amount-input";
import { cn } from "@/lib/utils";
import { TagPicker } from "./tag-picker";

type SplitDraft = {
  key: string;
  amount: string;
  payee: string;
  date: string;
  category_id: number | null;
  tag_ids: number[];
  notes: string;
  recurringId: number | null;
};

function childDraft(
  parent: Transaction,
  amount: string,
  key: string
): SplitDraft {
  return {
    key,
    amount,
    payee: parent.payee,
    date: parent.date,
    category_id: parent.category_id,
    tag_ids: [...parent.tag_ids],
    notes: parent.notes ?? "",
    recurringId: null,
  };
}

function initialSplit(parent: Transaction): SplitDraft[] {
  if (parent.is_split_parent && parent.children?.length) {
    return parent.children.map((child) => ({
      key: String(child.id),
      amount: amountForEditing(child.amount),
      payee: child.payee,
      date: child.date,
      category_id: child.category_id,
      tag_ids: [...child.tag_ids],
      notes: child.notes ?? "",
      recurringId: child.recurring_id,
    }));
  }
  const [first, second] = defaultSplitAmounts(parent.amount) ?? ["", ""];
  return [
    childDraft(parent, first, "new-1"),
    childDraft(parent, second, "new-2"),
  ];
}

function splitParts(
  drafts: SplitDraft[],
  recurringItems: RecurringItem[]
): SplitParts {
  return drafts.map((draft) => ({
    amount: draft.amount,
    payee: draft.payee.trim(),
    date: draft.date,
    category_id: splitCategoryId(
      draft.category_id,
      draft.recurringId,
      recurringItems
    ),
    tag_ids: draft.tag_ids,
    notes: draft.notes.trim() || null,
  }));
}

export function SplitEditor({
  transaction,
  categories,
  tags,
  recurringItems,
  isDemo,
  onClose,
  onCommitted,
}: {
  transaction: Transaction;
  categories: CategoryOption[];
  tags: Tag[];
  recurringItems: RecurringItem[];
  isDemo: boolean;
  onClose: () => void;
  onCommitted: () => Promise<void>;
}) {
  const parentId = transaction.split_parent_id ?? transaction.id;
  const [parent, setParent] = useState<Transaction | null>(null);
  const [drafts, setDrafts] = useState<SplitDraft[]>([]);
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [originalDrafts, setOriginalDrafts] = useState<SplitDraft[]>([]);
  const [originalLinks, setOriginalLinks] = useState<(number | null)[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmUnsplit, setConfirmUnsplit] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [open, setOpen] = useState(true);
  const nextDraftKey = useRef(3);
  const addedKey = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTransaction(parentId)
      .then((result) => {
        if (cancelled) return;
        if (transaction.split_parent_id && !result.is_split_parent) {
          setError("This split has changed. Close and reopen it.");
          return;
        }
        if (result.is_split_parent && !result.children?.length) {
          setError(
            "The split details could not be loaded. Close and reopen it."
          );
          return;
        }
        const initial = initialSplit(result);
        setParent(result);
        setDrafts(initial);
        setSplitMode(result.is_split_parent ? "custom" : "equal");
        setOriginalDrafts(initial);
        setOriginalLinks(initial.map((draft) => draft.recurringId));
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load transaction"
          );
      });
    return () => {
      cancelled = true;
    };
  }, [parentId, transaction.split_parent_id]);

  const parts = useMemo(
    () => splitParts(drafts, recurringItems),
    [drafts, recurringItems]
  );
  const recurringIds = drafts.map((draft) => draft.recurringId);
  const validation = parent
    ? (splitError(parent, parts) ?? splitCategoryError(parts, recurringIds))
    : null;
  const { remaining, invalidCount, amounts, canFill } = splitBalance(
    parent?.amount ?? "0",
    drafts
  );
  const credit = parent?.amount.startsWith("-") ?? false;
  const balanced = remaining === 0 && !invalidCount;
  const approvedRecurring = useMemo(
    () =>
      recurringItems
        .filter((item) => item.status === "reviewed")
        .sort((a, b) =>
          recurringItemName(a).localeCompare(recurringItemName(b))
        ),
    [recurringItems]
  );
  const structureChanged =
    JSON.stringify(parts) !==
    JSON.stringify(splitParts(originalDrafts, recurringItems));
  const linksChanged = drafts.some(
    (draft, index) => draft.recurringId !== originalLinks[index]
  );
  const reviewPending = Boolean(
    parent?.is_split_parent &&
    parent.children?.some((child) => child.status !== "reviewed")
  );
  const changed = structureChanged || linksChanged || reviewPending;

  const feedback =
    error ??
    (validation === SPLIT_TOTAL_ERROR
      ? null
      : invalidCount && changed
        ? "Enter a nonzero amount for each split."
        : changed || !parent?.is_split_parent
          ? validation
          : null);

  function change(index: number, patch: Partial<SplitDraft>) {
    setDrafts((current) =>
      current.map((draft, i) => (i === index ? { ...draft, ...patch } : draft))
    );
  }

  function chooseRecurring(index: number, recurringId: number | null) {
    setDrafts((current) =>
      current.map((draft, i) =>
        i === index
          ? {
              ...draft,
              recurringId,
              category_id: splitCategoryId(
                draft.category_id,
                recurringId,
                recurringItems
              ),
            }
          : draft
      )
    );
  }

  function distributeEqually(drafts: SplitDraft[]): SplitDraft[] {
    if (!parent) return drafts;
    const amounts = equalSplitAmounts(parent.amount, drafts.length);
    return amounts
      ? drafts.map((draft, index) => ({ ...draft, amount: amounts[index] }))
      : drafts;
  }

  function chooseMode(next: "equal" | "custom") {
    setSplitMode(next);
    if (next === "equal") setDrafts(distributeEqually);
  }

  function fillRemainder(index: number) {
    if (!parent || !canFill(index)) return;
    const amount = remainingSplitAmount(
      parent.amount,
      drafts.filter((_, i) => i !== index).map((draft) => draft.amount)
    );
    if (amount !== null) change(index, { amount });
  }

  function recurringSuggestions(draft: SplitDraft): RecurringItem[] {
    if (!parent) return [];
    return suggestRecurringItems(approvedRecurring, {
      payee: draft.payee,
      amount: draft.amount,
      date: draft.date,
      currency: parent.currency,
      manual_account_id: parent.manual_account_id,
      plaid_account_id: parent.plaid_account_id,
    });
  }

  function requestClose() {
    if (busy) return;
    if (changed) setConfirmDiscard(true);
    else setOpen(false);
  }

  async function save() {
    if (!parent || validation || busy || (parent.is_split_parent && !changed))
      return;
    setBusy(true);
    setError(null);
    let result: Transaction;
    try {
      result = !parent.is_split_parent
        ? await splitTransaction(parent.id, parts, recurringIds)
        : structureChanged
          ? await replaceSplit(parent.id, parts, recurringIds)
          : parent;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save split");
      // Replacement may have restored the old split with new child IDs.
      await onCommitted().catch(() => undefined);
      setBusy(false);
      return;
    }

    if (!result.children || result.children.length !== drafts.length) {
      setParent(result);
      setError(
        "The split was saved, but Lunch Money did not return its parts. Close and reopen it before linking recurring items."
      );
      await onCommitted().catch(() => undefined);
      setBusy(false);
      return;
    }

    const nextDrafts = drafts.map((draft, index) => ({
      ...draft,
      key: String(result.children![index].id),
    }));
    const { actual, failures: linkFailures } = await applySplitRecurringLinks(
      result.children,
      recurringIds,
      updateSplitChildRecurring
    );
    const { statuses, failures: reviewFailures } = await reviewSplitChildren(
      result.children,
      (id) => updateTransaction(id, { status: "reviewed" })
    );
    setParent({
      ...result,
      children: result.children.map((child, index) => ({
        ...child,
        recurring_id: actual[index],
        status: statuses[index],
      })),
    });
    setDrafts(nextDrafts);
    setOriginalDrafts(nextDrafts);
    setOriginalLinks(actual);
    setSplitMode("custom");
    await onCommitted().catch(() => undefined);
    if (linkFailures.length || reviewFailures.length) {
      setError(
        `The split was saved, but ${[
          linkFailures.length &&
            `${linkFailures.length} recurring ${linkFailures.length === 1 ? "link" : "links"}`,
          reviewFailures.length &&
            `${reviewFailures.length} review ${reviewFailures.length === 1 ? "update" : "updates"}`,
        ]
          .filter(Boolean)
          .join(" and ")} could not be confirmed. You can retry here.`
      );
    } else {
      setOpen(false);
    }
    setBusy(false);
  }

  async function unsplit() {
    if (!parent || busy) return;
    setBusy(true);
    setError(null);
    try {
      await unsplitTransaction(parent.id);
      await onCommitted().catch(() => undefined);
      setOpen(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not remove split"
      );
    } finally {
      setBusy(false);
    }
  }

  function addSplit() {
    if (!parent) return;
    const key = `new-${nextDraftKey.current++}`;
    addedKey.current = key;
    const next = [...drafts, childDraft(parent, "", key)];
    setDrafts(splitMode === "equal" ? distributeEqually(next) : next);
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
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Transaction split
              </p>
              <SheetTitle className="font-heading text-xl font-bold">
                {parent?.payee ?? "Loading…"}
              </SheetTitle>
              <SheetDescription className="mt-1 text-sm text-muted-foreground">
                {parent
                  ? `${formatShortDate(parent.date)} · ${formatCurrency(Math.abs(Number(parent.amount)), parent.currency, "precise")} · ${credit ? "Credit" : "Debit"}`
                  : "Loading transaction"}
              </SheetDescription>
            </div>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="Close split editor"
              disabled={busy}
              onClick={requestClose}
            >
              <X />
            </Button>
          </header>
          <div
            inert={busy}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6"
          >
            {parent?.is_split_parent && structureChanged && (
              <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">
                Saving assigns new IDs to all parts of this split.
              </p>
            )}
            {parent && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedControl
                  label="Split method"
                  value={splitMode}
                  onChange={chooseMode}
                  options={[
                    { value: "equal", label: "Equal" },
                    { value: "custom", label: "Custom" },
                  ]}
                />
                <Button variant="outline" size="sm" onClick={addSplit}>
                  <Plus />
                  Add split
                </Button>
              </div>
            )}
            {parent &&
              drafts.map((draft, index) => {
                const suggestions = recurringSuggestions(draft);
                const linked = confirmedRecurringId(
                  draft.recurringId,
                  recurringItems
                );
                return (
                  <section
                    key={draft.key}
                    ref={(section) => {
                      if (!section || addedKey.current !== draft.key) return;
                      addedKey.current = null;
                      section.scrollIntoView({ block: "nearest" });
                      section
                        .querySelector<HTMLElement>(
                          'input:not(:disabled), [role="combobox"]'
                        )
                        ?.focus({ preventScroll: true });
                    }}
                    className="space-y-3 rounded-2xl border border-border p-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">
                        Split {index + 1}
                      </h3>
                      <div className="flex items-center gap-2">
                        {splitMode === "custom" && (
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={!canFill(index)}
                            aria-label={`Use remaining for split ${index + 1}`}
                            onClick={() => fillRemainder(index)}
                          >
                            Use remaining
                          </Button>
                        )}
                        {drafts.length > 2 && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove split ${index + 1}`}
                            disabled={busy}
                            onClick={() =>
                              setDrafts((current) => {
                                const next = current.filter(
                                  (_, i) => i !== index
                                );
                                return splitMode === "equal"
                                  ? distributeEqually(next)
                                  : next;
                              })
                            }
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldTitle>Amount</FieldTitle>
                        <TransactionAmountInput
                          label={`Split ${index + 1} amount`}
                          direction={credit ? "income" : "spending"}
                          directionLocked
                          amount={draft.amount.replace(/^-/, "")}
                          disabled={splitMode === "equal"}
                          invalid={amounts[index] <= 0 && draft.amount !== ""}
                          onChange={({ amount }) =>
                            change(index, {
                              amount: credit && amount ? "-" + amount : amount,
                            })
                          }
                        />
                      </Field>
                      <Field>
                        <FieldTitle>Category</FieldTitle>
                        <CategoryPicker
                          categoryId={parts[index].category_id ?? null}
                          categoryName={
                            categories.find(
                              (item) => item.id === parts[index].category_id
                            )?.name ?? "Uncategorized"
                          }
                          options={categories}
                          appearance="field"
                          disabled={linked != null}
                          onChange={(category_id) =>
                            change(index, { category_id })
                          }
                        />
                        {linked != null && (
                          <FieldDescription>
                            Set by the recurring item.
                          </FieldDescription>
                        )}
                      </Field>
                      <Field className="sm:col-span-2">
                        <FieldTitle>Recurring item</FieldTitle>
                        {suggestions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="mr-1 px-1 text-xs text-muted-foreground">
                              Suggested
                            </span>
                            {suggestions.map((item) => (
                              <Button
                                key={item.id}
                                variant={
                                  draft.recurringId === item.id
                                    ? "default"
                                    : "outline"
                                }
                                size="sm"
                                className="max-w-full"
                                aria-pressed={draft.recurringId === item.id}
                                onClick={() => chooseRecurring(index, item.id)}
                              >
                                <span className="truncate">
                                  {recurringItemName(item)}
                                </span>
                                <span className="font-mono tabular-nums">
                                  {formatCurrency(
                                    Number(item.transaction_criteria.amount),
                                    item.transaction_criteria.currency,
                                    true
                                  )}
                                </span>
                              </Button>
                            ))}
                          </div>
                        )}
                        <Select
                          value={linked?.toString() ?? "none"}
                          onValueChange={(value) =>
                            value &&
                            chooseRecurring(
                              index,
                              value === "none" ? null : Number(value)
                            )
                          }
                        >
                          <SelectTrigger
                            aria-label={`Split ${index + 1} recurring item`}
                            className="w-full"
                          >
                            <SelectValue>
                              {(value: string) => {
                                if (value === "none") return "Not recurring";
                                const item = recurringItems.find(
                                  (candidate) => candidate.id === Number(value)
                                );
                                return item
                                  ? recurringItemName(item)
                                  : `Recurring item #${value}`;
                              }}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Not recurring</SelectItem>
                            {approvedRecurring.map((item) => (
                              <SelectItem
                                key={item.id}
                                value={item.id.toString()}
                              >
                                {recurringItemName(item)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {recurringMatch(draft.recurringId, recurringItems) ===
                        "possible" ? (
                          <FieldDescription className="text-warning-foreground">
                            This recurring suggestion is awaiting review.
                            {!isDemo && (
                              <>
                                {" "}
                                You can{" "}
                                <a
                                  href="https://my.lunchmoney.app/recurring/suggested"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  accept or dismiss it in Lunch Money
                                </a>
                                .
                              </>
                            )}
                          </FieldDescription>
                        ) : null}
                      </Field>
                      <details className="group/details sm:col-span-2">
                        <summary className="flex min-h-7 cursor-pointer list-none items-center gap-1 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                          <ChevronRight
                            className="size-4 group-open/details:rotate-90"
                            aria-hidden
                          />
                          Details
                          <span className="ml-1 truncate font-normal group-open/details:hidden">
                            {draft.payee !== parent.payee
                              ? draft.payee
                              : "Payee, date, tags, notes"}
                          </span>
                        </summary>
                        <div className="mt-2 grid gap-3 sm:grid-cols-2">
                          <Field>
                            <FieldTitle>Payee</FieldTitle>
                            <Input
                              aria-label={`Split ${index + 1} payee`}
                              value={draft.payee}
                              onChange={(e) =>
                                change(index, { payee: e.target.value })
                              }
                            />
                          </Field>
                          <Field>
                            <FieldTitle>Date</FieldTitle>
                            <Input
                              aria-label={`Split ${index + 1} date`}
                              type="date"
                              value={draft.date}
                              onChange={(e) =>
                                change(index, { date: e.target.value })
                              }
                            />
                          </Field>
                          <Field className="sm:col-span-2">
                            <FieldTitle>Tags</FieldTitle>
                            <TagPicker
                              tags={tags}
                              value={draft.tag_ids}
                              onChange={(tag_ids) => change(index, { tag_ids })}
                            />
                          </Field>
                          <Field className="sm:col-span-2">
                            <FieldTitle>Notes</FieldTitle>
                            <Textarea
                              aria-label={`Split ${index + 1} notes`}
                              rows={2}
                              value={draft.notes}
                              onChange={(e) =>
                                change(index, { notes: e.target.value })
                              }
                            />
                          </Field>
                        </div>
                      </details>
                    </div>
                  </section>
                );
              })}
          </div>
          <footer className="border-t border-border bg-card px-5 py-4 sm:px-6">
            {parent && !confirmDiscard && !confirmUnsplit && (
              <div
                role="status"
                aria-atomic="true"
                className={cn(
                  "mb-3 flex items-center justify-between gap-3",
                  balanced
                    ? "text-positive"
                    : remaining < 0
                      ? "text-negative"
                      : "text-foreground"
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  {balanced && <Check className="size-4" aria-hidden />}
                  {balanced
                    ? "Balanced"
                    : remaining < 0
                      ? "Over by"
                      : "Remaining"}
                </span>
                <span className="font-heading text-xl font-semibold tabular-nums">
                  {formatCurrency(
                    Math.abs(remaining) / 10000,
                    parent.currency,
                    "precise"
                  )}
                </span>
              </div>
            )}
            {feedback && (
              <p role="alert" className="mb-3 text-sm text-negative">
                {feedback}
              </p>
            )}
            {confirmDiscard ? (
              <div className="space-y-2">
                <p className="text-sm">
                  Close without applying the remaining changes?
                </p>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setConfirmDiscard(false)}
                  >
                    Keep editing
                  </Button>
                  <Button variant="destructive" onClick={() => setOpen(false)}>
                    Discard changes
                  </Button>
                </div>
              </div>
            ) : confirmUnsplit ? (
              <div className="space-y-2">
                <p className="text-sm">
                  Remove this split and restore the original transaction?
                </p>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setConfirmUnsplit(false)}
                  >
                    Keep split
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void unsplit()}
                  >
                    Remove split
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex justify-between gap-2">
                {parent?.is_split_parent ? (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setConfirmUnsplit(true)}
                  >
                    Remove split
                  </Button>
                ) : (
                  <span />
                )}
                <Button
                  disabled={
                    !parent ||
                    !!validation ||
                    busy ||
                    (parent.is_split_parent && !changed)
                  }
                  onClick={() => void save()}
                >
                  {busy
                    ? "Saving…"
                    : parent?.is_split_parent && !structureChanged
                      ? linksChanged
                        ? "Save recurring links"
                        : "Mark parts reviewed"
                      : drafts.some((draft) => draft.recurringId != null)
                        ? "Save split and links"
                        : parent?.is_split_parent
                          ? "Save split"
                          : "Split transaction"}
                </Button>
              </div>
            )}
          </footer>
        </div>
      </SheetContent>
    </Sheet>
  );
}
