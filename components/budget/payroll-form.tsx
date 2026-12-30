"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { PaycheckRecords } from "@/components/budget/paycheck-records";
import { WithholdingFields } from "@/components/budget/withholding-fields";
import { DeductionsSection } from "./deductions-section";
import { SummaryAmount, SummaryCard } from "@/components/ui/summary-card";
import {
  PageSidebar,
  PageSidebarHeading,
  PageSidebarLayout,
} from "@/components/ui/page-sidebar-layout";
import {
  UNCATEGORIZED_ID,
  type CategoryInfo,
} from "@/lib/lunchmoney/categories";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CategoryPicker,
  type CategoryOption,
} from "@/components/transactions/category-picker";
import { formatCurrency } from "@/lib/format";
import {
  previewPaycheck,
  inferPaySchedule,
  isReplacedByAutomaticWithholding,
  PAY_SCHEDULES,
  salaryPlanSchema,
  type PayrollDeduction,
  type SalaryPlan,
} from "@/lib/budget";
import type { RecurringItem } from "@/lib/lunchmoney/client";

export function PayrollForm({
  plan,
  categories,
  categoryMap,
  recurringItems,
  currency,
  year,
  month,
  referenceDate,
  onSave,
  onCancel,
}: {
  plan: SalaryPlan;
  categories: CategoryOption[];
  categoryMap: Map<number, CategoryInfo>;
  recurringItems: RecurringItem[];
  currency: string;
  year: number;
  month: number;
  referenceDate: string;
  onSave: (plan: SalaryPlan) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(plan);
  const [editingPaycheck, setEditingPaycheck] = useState(false);
  const [rowIds, setRowIds] = useState(() =>
    plan.deductions.map((_, index) => index)
  );
  const nextId = useRef(plan.deductions.length);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const savingRef = useRef(false);
  const titleId = useId();
  const preview = previewPaycheck(draft, year, month);
  const setup = plan.annualSalary === 0;
  const hasSalary = draft.annualSalary > 0;
  const needsPayday =
    draft.schedule === "weekly" || draft.schedule === "biweekly";
  const hasDeductions = preview.deductions.some((line) => line.perCheck > 0);
  const taxesIncluded =
    !!draft.usWithholding ||
    preview.deductions.some((line) => line.taxKind && line.perCheck > 0);
  const previewLabel = taxesIncluded
    ? "Estimated take-home per paycheck"
    : "Pay per check before taxes";
  const previewHint = !hasSalary
    ? "Enter your salary to preview a paycheck."
    : preview.takeHome === null
      ? `Federal withholding tables are unavailable for ${year}. Choose manual withholding to enter your own amounts.`
      : !taxesIncluded
        ? "Add tax withholding to see estimated take-home pay."
        : null;
  const { paycheckOptions, rentOptions } = useMemo(() => {
    const paycheckOptions: CategoryOption[] = [],
      rentOptions: CategoryOption[] = [];
    for (const option of categories) {
      if (option.id === UNCATEGORIZED_ID) {
        const clear = { ...option, name: "No linked category" };
        paycheckOptions.push(clear);
        rentOptions.push(clear);
        continue;
      }
      const category = categoryMap.get(option.id);
      if (!category || category.exclude_from_totals) continue;
      if (category.is_income) paycheckOptions.push(option);
      else rentOptions.push(option);
    }
    return { paycheckOptions, rentOptions };
  }, [categories, categoryMap]);
  const suggestedSchedule = inferPaySchedule(
    recurringItems,
    draft.paycheckCategoryId
  );
  const showScheduleSuggestion =
    suggestedSchedule &&
    (draft.schedule !== suggestedSchedule.schedule ||
      draft.payday !== suggestedSchedule.payday);
  const canEstimateTax =
    currency.toLowerCase() === "usd" || !!plan.usWithholding;
  const categoryName = (id: number | null, fallback: string) =>
    id === null ? fallback : (categoryMap.get(id)?.name ?? fallback);

  function updateDeduction(index: number, patch: Partial<PayrollDeduction>) {
    setDraft((current) => ({
      ...current,
      deductions: current.deductions.map((line, row) =>
        row === index ? { ...line, ...patch } : line
      ),
    }));
  }

  async function save() {
    if (savingRef.current || editingPaycheck) return;
    if (
      draft.usWithholding &&
      draft.deductions.some(
        (line) =>
          isReplacedByAutomaticWithholding(line.type) && !line.label.trim()
      )
    ) {
      setError(
        "Switch to Manual to name or remove the unfinished tax deduction."
      );
      return;
    }
    const result = salaryPlanSchema.safeParse(draft);
    if (!result.success) {
      setError(
        result.error.issues.find((issue) => issue.path.length === 0)?.message ??
          "Check deduction names, amounts, and percentages."
      );
      return;
    }
    if (preview.takeHome !== null && preview.takeHome < 0) {
      setError(
        "Estimated payroll deductions and withholding exceed gross pay."
      );
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      await onSave(result.data);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Couldn’t save the salary plan."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <PageSidebarLayout>
      <Card aria-labelledby={titleId}>
        <CardHeader>
          <CardTitle id={titleId} className="text-xl">
            {setup ? "Set up paycheck" : "Payroll settings"}
          </CardTitle>
          <CardDescription>
            Enter your annual pay before taxes and how often you’re paid. You
            can add deductions now or later.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-5"
            onChange={() => setError(undefined)}
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={saving} className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor={`${titleId}-salary`}>
                    Annual gross salary ({currency.toUpperCase()})
                  </FieldLabel>
                  <Input
                    id={`${titleId}-salary`}
                    required
                    inputMode="decimal"
                    max={1_000_000_000}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={draft.annualSalary || ""}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        annualSalary: Number(event.target.value),
                      })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${titleId}-schedule`}>
                    Pay schedule
                  </FieldLabel>
                  <Select
                    value={draft.schedule}
                    onValueChange={(schedule) =>
                      schedule && setDraft({ ...draft, schedule })
                    }
                  >
                    <SelectTrigger
                      id={`${titleId}-schedule`}
                      className="w-full"
                    >
                      <SelectValue>
                        {() => PAY_SCHEDULES[draft.schedule]}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      {Object.entries(PAY_SCHEDULES).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                {needsPayday && (
                  <Field>
                    <FieldLabel htmlFor={`${titleId}-payday`}>
                      Known payday
                    </FieldLabel>
                    <Input
                      id={`${titleId}-payday`}
                      required
                      aria-describedby={`${titleId}-payday-hint`}
                      type="date"
                      value={draft.payday ?? ""}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          payday: event.target.value || null,
                        })
                      }
                    />
                    <p
                      id={`${titleId}-payday-hint`}
                      className="text-xs text-muted-foreground"
                    >
                      Choose a past or upcoming payday to count checks in each
                      month.
                    </p>
                  </Field>
                )}
                <Field className={needsPayday ? undefined : "sm:col-span-2"}>
                  <FieldTitle>Paycheck category (optional)</FieldTitle>
                  <CategoryPicker
                    categoryId={draft.paycheckCategoryId ?? undefined}
                    categoryName={categoryName(
                      draft.paycheckCategoryId,
                      "Select income category"
                    )}
                    options={paycheckOptions}
                    ariaLabel="Paycheck category"
                    onChange={(paycheckCategoryId) =>
                      setDraft({ ...draft, paycheckCategoryId })
                    }
                    appearance="field"
                  />
                  <p className="text-xs text-muted-foreground">
                    Link a Lunch Money income category to compare deposits with
                    your plan.
                  </p>
                </Field>
              </div>

              {showScheduleSuggestion && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-muted p-3">
                  <p className="text-sm">
                    Your recurring paycheck in Lunch Money is{" "}
                    {PAY_SCHEDULES[suggestedSchedule.schedule].toLowerCase()}.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        ...suggestedSchedule,
                      }))
                    }
                  >
                    Use this schedule
                  </Button>
                </div>
              )}

              {canEstimateTax && (
                <WithholdingFields
                  year={year}
                  value={draft.usWithholding}
                  onChange={(usWithholding) => {
                    setError(undefined);
                    setDraft((current) => ({ ...current, usWithholding }));
                  }}
                />
              )}
              <DeductionsSection
                deductions={draft.deductions}
                rowIds={rowIds}
                usWithholding={Boolean(draft.usWithholding)}
                onAdd={() => {
                  const id = nextId.current++;
                  setRowIds((current) => [...current, id]);
                  setDraft((current) => ({
                    ...current,
                    deductions: [
                      ...current.deductions,
                      {
                        label: "",
                        type: "benefit",
                        unit: "fixed",
                        amount: 0,
                      },
                    ],
                  }));
                }}
                onUpdate={updateDeduction}
                onRemove={(index) => {
                  setError(undefined);
                  setRowIds((current) =>
                    current.filter((_, row) => row !== index)
                  );
                  setDraft((current) => ({
                    ...current,
                    deductions: current.deductions.filter(
                      (_, row) => row !== index
                    ),
                  }));
                }}
              />

              <div
                aria-live="polite"
                className="space-y-1 rounded-2xl bg-muted p-3 @page-sidebar/main:hidden"
              >
                {hasSalary && preview.takeHome !== null && (
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm text-muted-foreground">
                      {previewLabel}
                    </span>
                    <strong className="text-base font-semibold tabular-nums">
                      {formatCurrency(preview.takeHome, currency, true)}
                    </strong>
                  </div>
                )}
                {previewHint && (
                  <p className="text-sm text-muted-foreground">{previewHint}</p>
                )}
              </div>
              <details className="space-y-3">
                <summary className="min-h-10 cursor-pointer py-2.5 text-sm font-medium">
                  Rent, savings target &amp; employer contributions
                </summary>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldTitle>Rent category (optional)</FieldTitle>
                    <CategoryPicker
                      categoryId={draft.rentCategoryId ?? undefined}
                      categoryName={categoryName(
                        draft.rentCategoryId,
                        "Select rent category"
                      )}
                      options={rentOptions}
                      ariaLabel="Rent category"
                      onChange={(rentCategoryId) =>
                        setDraft({ ...draft, rentCategoryId })
                      }
                      appearance="field"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${titleId}-savings`}>
                      Monthly cash savings target
                    </FieldLabel>
                    <Input
                      id={`${titleId}-savings`}
                      max={1_000_000_000}
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.cashSavingsTarget || ""}
                      placeholder="Optional"
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          cashSavingsTarget: Number(event.target.value),
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${titleId}-match`}>
                      Employer contribution per paycheck
                    </FieldLabel>
                    <Input
                      id={`${titleId}-match`}
                      max={1_000_000_000}
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Optional"
                      value={draft.employerMatchPerPaycheck || ""}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          employerMatchPerPaycheck: Number(event.target.value),
                        })
                      }
                    />
                  </Field>
                </div>
              </details>
              <PaycheckRecords
                plan={draft}
                referenceDate={referenceDate}
                currency={currency}
                onChange={(paychecks) =>
                  setDraft((current) => ({ ...current, paychecks }))
                }
                onEditingChange={setEditingPaycheck}
              />
            </fieldset>
            {editingPaycheck && (
              <p role="status" className="text-sm text-muted-foreground">
                Finish or cancel the paycheck entry before saving your plan.
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-negative">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={onCancel}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving || editingPaycheck}>
                {saving ? "Saving…" : "Save plan"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <PageSidebar
        aria-label="Paycheck preview"
        className="hidden @page-sidebar/main:block"
      >
        <PageSidebarHeading>Paycheck preview</PageSidebarHeading>
        <SummaryCard>
          <div aria-live="polite" className="space-y-3">
            {hasSalary && preview.takeHome !== null && (
              <SummaryAmount
                label={previewLabel}
                amount={preview.takeHome}
                primaryCurrency={currency}
                emphasizePositive={taxesIncluded}
              />
            )}
            {previewHint && (
              <p className="text-sm text-muted-foreground">{previewHint}</p>
            )}
          </div>
          {hasSalary && (hasDeductions || preview.takeHome === null) && (
            <dl className="mt-panel space-y-2 border-t border-border pt-panel">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">Gross per paycheck</dt>
                <dd className="font-medium tabular-nums">
                  {formatCurrency(preview.gross, currency, true)}
                </dd>
              </div>
              {preview.deductions
                .filter((line) => line.perCheck > 0)
                .map((line, index) => (
                  <div
                    key={index}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <dt className="wrap-anywhere text-muted-foreground">
                      {line.label.trim() || "Deduction"}
                    </dt>
                    <dd className="shrink-0 font-medium tabular-nums">
                      {formatCurrency(-line.perCheck, currency, true)}
                    </dd>
                  </div>
                ))}
            </dl>
          )}
        </SummaryCard>
      </PageSidebar>
    </PageSidebarLayout>
  );
}
