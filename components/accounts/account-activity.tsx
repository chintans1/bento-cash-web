"use client";

import {
  ActivitySummary,
  activitySign,
  activityRowClass,
} from "@/components/transactions/activity-summary";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { SkeletonRows } from "@/components/ui/skeleton";
import { useAppData } from "@/hooks/use-app-data";
import {
  formatSubtype,
  type NormalizedAccount,
} from "@/lib/accounts/normalize";
import { formatCurrency } from "@/lib/format";
import { getAccountActivity, type Transaction } from "@/lib/lunchmoney/client";

import { detailDate, DetailFields, Metadata } from "./account-detail-fields";

function metadataText(data: unknown, key: string): string | null {
  if (!data || typeof data !== "object") return null;
  const value = (data as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function ActivityRow({
  transaction: tx,
  category,
  tagNames,
  recurringName,
  primaryCurrency,
}: {
  transaction: Transaction;
  category?: string;
  tagNames: string[];
  recurringName?: string;
  primaryCurrency: string;
}) {
  const payee = tx.payee || "Unknown payee";
  const amount = Number(tx.amount);
  const sign = activitySign(amount);
  const metadata = tx.plaid_metadata;
  const merchant = metadataText(metadata, "merchant_name");
  const paymentChannel = metadataText(metadata, "payment_channel");
  const status =
    tx.status === "delete_pending"
      ? "Deletion pending"
      : formatSubtype(tx.status);
  const alternateCurrency =
    tx.currency.toLowerCase() !== primaryCurrency.toLowerCase();

  return (
    <li className="border-b border-border/60 last:border-0">
      <details className="group/transaction">
        <summary className={activityRowClass}>
          <ActivitySummary
            payee={payee}
            date={detailDate(tx.date)}
            category={category ?? "Uncategorized"}
            amount={amount}
            currency={tx.currency}
            pending={tx.is_pending}
            warning={tx.status === "delete_pending" ? status : undefined}
          />
        </summary>
        <div className="mb-2 space-y-3 rounded-lg bg-muted/50 p-3">
          <DetailFields
            fields={[
              ["Notes", tx.notes],
              ["Tags", tagNames.join(", ")],
              ["Recurring item", recurringName ?? tx.recurring_id],
              ["Review status", status],
              [
                "Converted amount",
                alternateCurrency
                  ? sign +
                    formatCurrency(
                      Math.abs(tx.to_base),
                      primaryCurrency,
                      true
                    ) +
                    " " +
                    primaryCurrency.toUpperCase()
                  : null,
              ],
              [
                "Original payee",
                tx.original_name !== payee ? tx.original_name : null,
              ],
              ["Plaid merchant", merchant !== payee ? merchant : null],
              [
                "Authorized on",
                detailDate(metadataText(metadata, "authorized_date")),
              ],
              [
                "Payment channel",
                paymentChannel
                  ? formatSubtype(paymentChannel.replaceAll("_", " "))
                  : null,
              ],
              [
                "Source",
                tx.source === "plaid"
                  ? "Plaid"
                  : tx.source
                    ? formatSubtype(tx.source)
                    : null,
              ],
              ["Created", detailDate(tx.created_at, true)],
              ["Last updated", detailDate(tx.updated_at, true)],
              ["Transaction ID", tx.id],
              ["External ID", tx.external_id],
              ["Split parent ID", tx.split_parent_id],
              ["Group ID", tx.group_parent_id],
            ]}
          />
          {Boolean(tx.files?.length) && (
            <ul
              aria-label="Attachments"
              className="space-y-1 text-xs text-muted-foreground"
            >
              {tx.files?.map((file, index) => (
                <li key={file.id ?? index}>
                  {file.name ?? "Attachment"}
                  {file.size != null ? ` (${file.size} KB)` : ""}
                  {file.notes ? `, ${file.notes}` : ""}
                </li>
              ))}
            </ul>
          )}
          <Metadata label="Plaid transaction data" data={metadata} />
          <Metadata label="Custom transaction data" data={tx.custom_metadata} />
        </div>
      </details>
    </li>
  );
}

export function AccountActivity({ account }: { account: NormalizedAccount }) {
  const { categoryMap, tags, recurringItems, primaryCurrency } = useAppData();
  const tagNamesById = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag.name])),
    [tags]
  );
  const recurringNamesById = useMemo(
    () =>
      new Map(
        recurringItems.map((item) => [item.id, item.transaction_criteria.payee])
      ),
    [recurringItems]
  );
  const { source, rawId } = account;
  const [request, setRequest] = useState({ offset: 0 });
  const [result, setResult] = useState<{
    request: { offset: number };
    rows: Transaction[];
    nextOffset: number | null;
    error: boolean;
  } | null>(null);
  const loading = result?.request !== request;
  const nextOffset = result?.error ? request.offset : result?.nextOffset;

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const page = await getAccountActivity(
          {
            source,
            accountId: rawId,
            offset: request.offset,
          },
          controller.signal
        );
        if (controller.signal.aborted) return;
        setResult((previous) => {
          const rows = new Map(
            (request.offset === 0 ? [] : (previous?.rows ?? [])).map((tx) => [
              tx.id,
              tx,
            ])
          );
          for (const tx of page.transactions) rows.set(tx.id, tx);
          return {
            request,
            rows: Array.from(rows.values()).sort(
              (a, b) => b.date.localeCompare(a.date) || b.id - a.id
            ),
            nextOffset:
              page.has_more && page.transactions.length
                ? request.offset + page.transactions.length
                : null,
            error: false,
          };
        });
      } catch {
        if (!controller.signal.aborted) {
          setResult((previous) => ({
            request,
            rows: previous?.rows ?? [],
            nextOffset: null,
            error: true,
          }));
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [rawId, request, source]);

  return (
    <section aria-label="Recent transactions">
      {!result && (
        <SkeletonRows
          label="Loading transactions"
          count={3}
          rowClassName="h-14"
          icon={false}
        />
      )}
      {result && !result.rows.length && !result.error && !loading && (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          No transactions for this account.
        </p>
      )}
      {!!result?.rows.length && (
        <ul>
          {result.rows.map((tx) => (
            <ActivityRow
              key={tx.id}
              transaction={tx}
              category={
                tx.category_id == null
                  ? undefined
                  : categoryMap.get(tx.category_id)?.name
              }
              tagNames={tx.tag_ids.map(
                (id) => tagNamesById.get(id) ?? `#${id}`
              )}
              recurringName={
                tx.recurring_id == null
                  ? undefined
                  : (recurringNamesById.get(tx.recurring_id) ?? undefined)
              }
              primaryCurrency={primaryCurrency}
            />
          ))}
        </ul>
      )}
      {result?.error && !loading && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Could not load transactions.
        </p>
      )}
      {nextOffset != null && (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          disabled={loading}
          onClick={() => setRequest({ offset: nextOffset })}
        >
          {loading
            ? "Loading…"
            : result?.error
              ? "Try again"
              : "Load older transactions"}
        </Button>
      )}
    </section>
  );
}
