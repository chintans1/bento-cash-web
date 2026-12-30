import { useState } from "react";
import { ImportPages, pageSize } from "./import-pages";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/format";
import type {
  MintConflictPolicy,
  MintImportPreview,
  MintImportPreviewRow,
} from "@/lib/lunchmoney/mint-import";
import { cn } from "@/lib/utils";

type MintImportReviewProps = {
  disabled?: boolean;
  preview: MintImportPreview;
  currency: string;
  policy: MintConflictPolicy;
  onPolicyChange: (policy: MintConflictPolicy) => void;
};

const CONFLICT_OPTIONS: Array<{
  value: MintConflictPolicy;
  label: string;
  description: string;
}> = [
  {
    value: "keep_lunch_money",
    label: "Keep Lunch Money",
    description:
      "Recommended. Mint fills only months without existing history.",
  },
  {
    value: "match_mint",
    label: "Match Mint totals",
    description:
      "Adds adjustments so assets and debts equal Mint in every overlap month.",
  },
];

export function formatMintMonth(month: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

function actionLabel(action: MintImportPreviewRow["action"]): string {
  if (action === "import") return "Import Mint";
  if (action === "match") return "Match Mint";
  return "Keep Lunch Money";
}

export function MintImportReview({
  disabled = false,
  preview,
  currency,
  policy,
  onPolicyChange,
}: MintImportReviewProps) {
  const [offset, setOffset] = useState(0);
  const summary = [
    ["Months", String(preview.rows.length)],
    [
      "Date range",
      `${formatMintMonth(preview.firstMonth)} – ${formatMintMonth(preview.lastMonth)}`,
    ],
    ["New months", String(preview.emptyMonths)],
    ["Overlaps", String(preview.conflictMonths)],
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {summary.map(([label, value]) => (
          <div key={label}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 font-medium tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      {preview.conflictMonths > 0 && (
        <fieldset disabled={disabled} className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-medium sm:col-span-2">
            When a month overlaps
          </legend>
          {CONFLICT_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={cn(
                "flex min-h-20 cursor-pointer items-start gap-3 rounded-xl bg-muted px-4 py-3 inset-ring inset-ring-border transition-colors duration-150",
                policy === option.value &&
                  "bg-primary/10 inset-ring inset-ring-primary"
              )}
            >
              <input
                type="radio"
                name="mint-conflict-policy"
                value={option.value}
                checked={policy === option.value}
                onChange={() => onPolicyChange(option.value)}
                className="mt-1 size-4 accent-primary"
              />
              <span>
                <span className="block text-sm font-medium">
                  {option.label}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {preview.negativeAdjustments > 0 && (
        <Alert>
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>
            Negative adjustments in {preview.negativeAdjustments} months
          </AlertTitle>
          <AlertDescription>
            Lunch Money is higher than Mint for assets or debts in these months.
            The adjustment account will use a negative balance to match Mint
            exactly.
          </AlertDescription>
        </Alert>
      )}

      <ImportPages
        offset={offset}
        total={preview.rows.length}
        onChange={setOffset}
      />
      <div
        key={offset}
        className="overflow-hidden rounded-2xl inset-ring inset-ring-border"
      >
        <Table
          aria-label="Monthly import preview"
          containerClassName="max-h-112 overflow-auto overscroll-contain"
        >
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Mint net</TableHead>
              <TableHead className="text-right">Lunch Money net</TableHead>
              <TableHead className="text-right">Adjustment</TableHead>
              <TableHead className="text-right">Result</TableHead>
              <TableHead>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {preview.rows.slice(offset, offset + pageSize).map((row) => (
              <TableRow key={row.month}>
                <TableCell className="font-medium">
                  {formatMintMonth(row.month)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCurrency(row.net, currency, true)}
                </TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums">
                  {row.hasLunchMoneyHistory
                    ? formatCurrency(row.lunchMoneyNet, currency, true)
                    : "—"}
                </TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  <span className="block">
                    Assets {formatCurrency(row.assetAdjustment, currency, true)}
                  </span>
                  <span className="block text-muted-foreground">
                    Debts {formatCurrency(row.debtAdjustment, currency, true)}
                  </span>
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatCurrency(row.resultNet, currency, true)}
                </TableCell>
                <TableCell>
                  <span className="inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
                    {actionLabel(row.action)}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Alert>
        <ShieldCheck aria-hidden="true" />
        <AlertTitle>Review before importing</AlertTitle>
        <AlertDescription>
          Bento Cash creates two closed manual accounts and writes monthly
          balance history to them. These changes are permanent. Importing the
          same months again updates their balances.
        </AlertDescription>
      </Alert>
    </div>
  );
}
