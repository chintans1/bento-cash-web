import { InfoTooltip } from "@/components/ui/info-tooltip";
import { useState, useMemo } from "react";
import { useAppData } from "@/hooks/use-app-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fieldStyles } from "@/components/ui/field-styles";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  allocation,
  defaults,
  eligibleIncome,
  readReviewSettings,
  type IncomeSource,
  type ReviewSettings,
} from "@/lib/lunchmoney/review-settings";

export function CustomizeReview({
  year,
  settings,
  automatic,
  save,
  ready,
  currency,
  hasPlan,
}: {
  year: string;
  settings: ReviewSettings;
  automatic: number | null;
  save: (value: string) => void;
  ready: boolean;
  currency: string;
  hasPlan: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(settings);
  const { categoryMap } = useAppData();
  const [error, setError] = useState(false);
  const used = new Set(draft.sources.flatMap((source) => source.ids));
  const categories = useMemo(
    () =>
      open
        ? Array.from(categoryMap)
            .filter(([id, c]) => id > 0 && !c.exclude_from_totals)
            .sort((a, b) => a[1].name.localeCompare(b[1].name))
        : [],
    [open, categoryMap]
  );
  const income = categories.filter(([, c]) => eligibleIncome(c));
  function update(index: number, patch: Partial<IncomeSource>) {
    setDraft({
      ...draft,
      sources: draft.sources.map((source, i) =>
        i === index ? { ...source, ...patch } : source
      ),
    });
  }
  const planName =
    automatic === null ? undefined : categoryMap.get(automatic)?.name;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDraft(settings);
          setError(false);
        }
      }}
    >
      <SheetTrigger
        render={<Button size="sm" variant="outline" disabled={!ready} />}
      >
        Customize
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Customize {year}</SheetTitle>
          <SheetDescription className="sr-only">
            Changes apply only to this year’s review.
          </SheetDescription>
        </SheetHeader>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const value = JSON.stringify(draft);
            if (!readReviewSettings(value) || value.length > 32768) {
              setError(true);
              return;
            }
            save(value);
            setOpen(false);
          }}
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-4 text-sm">
            <div className="space-y-1">
              <h3 className="font-semibold">Income sources</h3>
              {hasPlan &&
                planName &&
                automatic !== null &&
                !used.has(automatic) &&
                !draft.sources.some((s) => s.basis === "plan") && (
                  <p>Salary plan applies to {planName}.</p>
                )}
            </div>
            {draft.sources.map((source, i) => (
              <fieldset key={i} className="space-y-3 border-t pt-3">
                <div className="flex items-center gap-2">
                  <Input
                    aria-label="Source name"
                    placeholder="Source name"
                    maxLength={60}
                    required
                    value={source.name}
                    onChange={(e) => update(i, { name: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        sources: draft.sources.filter((_, j) => i !== j),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
                <div className="max-h-44 overflow-y-auto">
                  {income.map(([id, c]) => {
                    const checked = source.ids.includes(id);
                    if (!checked && used.has(id)) return null;
                    return (
                      <label
                        key={id}
                        className="flex min-h-8 items-center gap-2"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            update(i, {
                              basis:
                                !checked &&
                                id === automatic &&
                                hasPlan &&
                                source.basis === "recorded" &&
                                !draft.sources.some((s) => s.basis === "plan")
                                  ? "plan"
                                  : source.basis,
                              ids: checked
                                ? source.ids.filter((n) => n !== id)
                                : [...source.ids, id],
                              name:
                                !source.name && !checked ? c.name : source.name,
                            })
                          }
                        />
                        {c.name}
                      </label>
                    );
                  })}
                </div>
                <label className="grid gap-1">
                  Payroll
                  <select
                    className={fieldStyles}
                    value={source.basis}
                    onChange={(e) =>
                      update(i, {
                        basis: e.target.value as IncomeSource["basis"],
                      })
                    }
                  >
                    <option value="recorded">Use recorded amounts</option>
                    {(hasPlan || source.basis === "plan") && (
                      <option
                        disabled={draft.sources.some(
                          (s, j) => i !== j && s.basis === "plan"
                        )}
                        value="plan"
                      >
                        Use salary plan
                      </option>
                    )}
                    <option value="net">Add deductions to deposits</option>
                  </select>
                </label>
                {source.basis === "net" && (
                  <>
                    <div className="flex items-center text-xs text-muted-foreground">
                      {year} totals ({currency.toUpperCase()})
                      <InfoTooltip label="Which deductions to include">
                        Enter deductions through the review date. Skip amounts
                        already recorded in transactions.
                      </InfoTooltip>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {(
                        ["tax", "benefits", "investments", "match"] as const
                      ).map((key, j) => (
                        <label className="grid gap-1" key={key}>
                          {
                            [
                              "Tax withheld",
                              "Benefits",
                              "Investments",
                              "Employer match",
                            ][j]
                          }
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            max="10000000000"
                            placeholder="0"
                            value={source[key] || ""}
                            onChange={(e) =>
                              update(i, { [key]: Number(e.target.value) })
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </fieldset>
            ))}
            {income.some(([id]) => !used.has(id)) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraft({
                    ...draft,
                    sources: [
                      ...draft.sources,
                      {
                        name: "",
                        ids: [],
                        basis: "recorded",
                        tax: 0,
                        benefits: 0,
                        investments: 0,
                        match: 0,
                      },
                    ],
                  })
                }
              >
                Add income source
              </Button>
            )}
            <details className="border-t pt-4">
              <summary className="cursor-pointer font-semibold">
                Spending, taxes & savings
              </summary>
              {categories
                .filter(([, c]) => !c.is_income)
                .map(([id, c]) => (
                  <label
                    key={id}
                    className="mt-3 flex items-center justify-between gap-2"
                  >
                    <span className="wrap-anywhere">{c.name}</span>
                    <select
                      className={fieldStyles}
                      value={draft.allocations[id] ?? allocation(c.name)}
                      onChange={(e) => {
                        const allocations = { ...draft.allocations };
                        if (e.target.value === allocation(c.name))
                          delete allocations[id];
                        else
                          allocations[id] = e.target
                            .value as ReviewSettings["allocations"][number];
                        setDraft({ ...draft, allocations });
                      }}
                    >
                      <option value="spending">Spending</option>
                      <option value="tax">Taxes</option>
                      <option value="saving">Savings</option>
                    </select>
                  </label>
                ))}
            </details>
          </div>
          {error && (
            <p role="alert" className="px-6 text-sm text-negative">
              Give each source a name and at least one income category.
            </p>
          )}
          <div className="flex justify-between border-t p-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDraft(defaults)}
            >
              Reset to defaults
            </Button>
            <Button type="submit">Save changes</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
