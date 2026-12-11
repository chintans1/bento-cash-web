"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldTitle } from "@/components/ui/field";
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
  const paycheckOptions = categories.filter(({ id }) => {
    const category = categoryMap.get(id);
    return (
      id === UNCATEGORIZED_ID ||
      (category?.is_income && !category.exclude_from_totals)
    );
  });
  const rentOptions = categories.filter(({ id }) => {
    const category = categoryMap.get(id);
    return (
      id === UNCATEGORIZED_ID ||
      (category && !category.is_income && !category.exclude_from_totals)
    );
  });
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
    categories.find((category) => category.id === id)?.name ?? fallback;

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
    const result = salaryPlanSchema.safeParse(draft);
    if (!result.success) {
      setError(
        result.error.issues.find((issue) => issue.path.length === 0)?.message ??
          "Check deduction names, amounts, and percentages."
      );
      return;
    }
    if (draft.annualSalary <= 0) {
      setError("Enter a salary above zero.");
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
            Payroll settings
          </CardTitle>
          <CardDescription>
            Use your pay stub for salary, schedule and deductions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={saving} className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldTitle>
                    Annual gross salary ({currency.toUpperCase()})
                  </FieldTitle>
                  <Input
                    aria-label="Annual gross salary"
                    type="number"
                    min="0"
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
                  <FieldTitle>Pay schedule</FieldTitle>
                  <Select
                    value={draft.schedule}
                    onValueChange={(schedule) =>
                      schedule && setDraft({ ...draft, schedule })
                    }
                  >
                    <SelectTrigger aria-label="Pay schedule" className="w-full">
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
                {(draft.schedule === "weekly" ||
                  draft.schedule === "biweekly") && (
                  <Field>
                    <FieldTitle>Known payday</FieldTitle>
                    <Input
                      aria-label="Known payday"
                      type="date"
                      value={draft.payday ?? ""}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          payday: event.target.value || null,
                        })
                      }
                    />
                  </Field>
                )}
              </div>

              {showScheduleSuggestion && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-muted p-3">
                  <p className="text-sm">
                    Lunch Money recurring paycheck:{" "}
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
                  onChange={(usWithholding) =>
                    setDraft((current) => ({ ...current, usWithholding }))
                  }
                />
              )}
              <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-muted p-3 @page-sidebar/main:hidden">
                <span className="text-sm text-muted-foreground">
                  Estimated take-home per paycheck
                </span>
                <strong className="text-base font-semibold tabular-nums">
                  {preview.takeHome === null
                    ? "—"
                    : formatCurrency(preview.takeHome, currency, true)}
                </strong>
              </div>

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

              <div className="space-y-3">
                <div>
                  <h3 className="font-medium">Lunch Money categories</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Choose the income category used for paycheck deposits to see
                    posted savings.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldTitle>Rent category (optional)</FieldTitle>
                    <CategoryPicker
                      categoryId={draft.rentCategoryId}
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
                    <FieldTitle>Paycheck category</FieldTitle>
                    <CategoryPicker
                      categoryId={draft.paycheckCategoryId}
                      categoryName={categoryName(
                        draft.paycheckCategoryId,
                        "Select paycheck category"
                      )}
                      options={paycheckOptions}
                      ariaLabel="Paycheck category"
                      onChange={(paycheckCategoryId) =>
                        setDraft({ ...draft, paycheckCategoryId })
                      }
                      appearance="field"
                    />
                  </Field>
                </div>
              </div>
              <div className="grid gap-3 border-t border-border pt-panel sm:grid-cols-2">
                <Field>
                  <FieldTitle>Monthly cash savings target</FieldTitle>
                  <Input
                    aria-label="Monthly cash savings target"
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
                  <FieldTitle>Employer contribution per paycheck</FieldTitle>
                  <Input
                    aria-label="Employer contribution per paycheck"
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
          {preview.takeHome === null ? (
            <p className="text-sm text-muted-foreground">
              Federal withholding tables are unavailable for {year}.
            </p>
          ) : (
            <SummaryAmount
              label="Estimated take-home per paycheck"
              amount={preview.takeHome}
              primaryCurrency={currency}
              emphasizePositive
            />
          )}
          <dl className="mt-panel space-y-2 border-t border-border pt-panel">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Gross per paycheck</dt>
              <dd className="font-medium tabular-nums">
                {formatCurrency(preview.gross, currency, true)}
              </dd>
            </div>
            {draft.usWithholding &&
              preview.deductions
                .filter((line) => line.taxKind && line.perCheck > 0)
                .map((line, index) => (
                  <div
                    key={index}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <dt className="text-muted-foreground">{line.label}</dt>
                    <dd className="font-medium tabular-nums">
                      {formatCurrency(line.perCheck, currency, true)}
                    </dd>
                  </div>
                ))}
          </dl>
        </SummaryCard>
      </PageSidebar>
    </PageSidebarLayout>
  );
}
