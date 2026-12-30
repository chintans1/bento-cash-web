"use client";

import type { RefObject } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  CompositionBreakdown,
  type CompositionEntry,
} from "@/components/ui/composition-breakdown";
import { PaycheckComparison } from "./paycheck-comparison";
import {
  SectionHeading,
  SummaryLine,
  type BudgetFlowData,
} from "./flow-primitives";

export function RecordedPaychecksSection({
  flow,
  currency,
  paycheckSaved,
  paycheckTriggerRef,
  onRecordPaycheck,
}: {
  flow: BudgetFlowData;
  currency: string;
  paycheckSaved: boolean;
  paycheckTriggerRef: RefObject<HTMLButtonElement | null>;
  onRecordPaycheck: () => void;
}) {
  return (
    <section aria-label="Recorded paychecks" className="order-1 min-w-0">
      <SectionHeading
        title="Recorded paychecks"
        action={
          <Button
            ref={paycheckTriggerRef}
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-lg"
            onClick={onRecordPaycheck}
          >
            <Plus aria-hidden="true" strokeWidth={1.5} /> Record paycheck
          </Button>
        }
      />
      {paycheckSaved && (
        <p role="status" className="mb-2 text-xs text-muted-foreground">
          Paycheck saved.
        </p>
      )}
      <Card className="gap-0 py-0">
        {flow.paycheckRecords.length === 0 ? (
          <p className="px-(--card-spacing) py-panel text-sm text-muted-foreground">
            {flow.recordedPay !== null
              ? "Bank deposits are included. Record a pay stub to compare deductions with your plan."
              : "Record a pay stub to compare actual pay and deductions with your plan."}
          </p>
        ) : (
          <>
            <p className="border-b border-border px-(--card-spacing) py-panel-row text-xs text-muted-foreground">
              {flow.usesPaycheckRecords
                ? "Compared with your current regular pay forecast."
                : "Recorded checks and bank deposits differ. The month summary uses bank deposits."}
            </p>
            {flow.paycheckRecords.map((check, index) => (
              <PaycheckComparison
                key={index}
                check={check}
                comparison={flow.paycheckComparisons[index]}
                currency={currency}
              />
            ))}
          </>
        )}
      </Card>
    </section>
  );
}

export function PayrollBreakdownSection({
  flow,
  year,
  currency,
  automaticTax,
  grossBreakdown,
  money,
  onEditPayroll,
}: {
  flow: BudgetFlowData;
  year: number;
  currency: string;
  automaticTax: boolean;
  grossBreakdown: readonly CompositionEntry<string>[];
  money: (value: number | null) => string;
  onEditPayroll: () => void;
}) {
  return (
    <section aria-label="Payroll" className="order-3 min-w-0">
      <SectionHeading
        title="Payroll"
        action={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-lg"
            onClick={onEditPayroll}
          >
            <Pencil aria-hidden="true" strokeWidth={1.5} /> Edit payroll
          </Button>
        }
      />
      <Card>
        <CardContent>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <p className="text-xs text-muted-foreground">Gross pay</p>
            <p className="font-heading text-lg font-semibold tabular-nums">
              {money(flow.gross)}
            </p>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {flow.checks} scheduled{" "}
            {flow.checks === 1 ? "paycheck" : "paychecks"}
            {automaticTax && flow.taxes !== null
              ? ` using ${year} U.S. federal tax rates`
              : ""}
          </p>
          {flow.taxes === null ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Federal tables are unavailable for {year}. Enter withholding
              manually in payroll settings to estimate take-home pay.
            </p>
          ) : (
            <CompositionBreakdown
              title="Paycheck breakdown"
              entries={grossBreakdown}
              primaryCurrency={currency}
              emptyMessage="No pay scheduled this month."
            />
          )}
          {flow.deductions.some((line) => line.monthly > 0) && (
            <section className="mt-panel border-t border-border pt-panel">
              <h3 className="text-sm font-semibold">Deduction details</h3>
              <dl className="mt-3 space-y-2">
                {flow.deductions
                  .filter((line) => line.monthly > 0)
                  .map((line, index) => (
                    <SummaryLine
                      key={index}
                      label={line.label}
                      value={money(line.monthly)}
                    />
                  ))}
              </dl>
            </section>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
