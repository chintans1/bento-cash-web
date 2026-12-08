"use client";

import { useEffect, useState, type ReactNode } from "react";
import { getTransaction, type Transaction } from "@/lib/lunchmoney/client";
import { parsePlaidMetadata } from "@/lib/lunchmoney/plaid-metadata";
import { cn } from "@/lib/utils";
import {
  detailDate,
  DetailFields,
  Metadata,
} from "@/components/accounts/account-detail-fields";

export function MerchantLogo({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // Plaid serves the 100×100 logo. The payee beside it provides the label.
    <img
      src={src}
      alt=""
      width={36}
      height={36}
      referrerPolicy="no-referrer"
      className="size-9 shrink-0 rounded-lg bg-white object-contain -outline-offset-1 outline-black/10 dark:outline-white/10"
      onError={() => setFailed(true)}
    />
  );
}

export function usePlaidDetails(transaction: Transaction) {
  const isPlaid =
    transaction.source === "plaid" || transaction.plaid_account_id != null;
  const existingMetadata = transaction.plaid_metadata;
  const [result, setResult] = useState<{
    id: number;
    data: Transaction["plaid_metadata"];
    failed?: boolean;
  }>();

  useEffect(() => {
    if (!isPlaid || existingMetadata) return;
    let active = true;
    void getTransaction(transaction.id).then(
      (details) => {
        if (active)
          setResult({ id: transaction.id, data: details.plaid_metadata });
      },
      () => {
        if (active) setResult({ id: transaction.id, data: null, failed: true });
      }
    );
    return () => {
      active = false;
    };
  }, [existingMetadata, isPlaid, transaction.id]);

  const detail = result?.id === transaction.id ? result : undefined;
  return {
    metadata: parsePlaidMetadata(existingMetadata ?? detail?.data),
    metadataStatus: !isPlaid
      ? "hidden"
      : existingMetadata || (detail && !detail.failed)
        ? "loaded"
        : detail?.failed
          ? "failed"
          : "loading",
  } as const;
}

export function TransactionSourceDetails({
  transaction,
  metadata,
  metadataStatus,
}: { transaction: Transaction } & ReturnType<typeof usePlaidDetails>) {
  return (
    <section className="space-y-3 rounded-2xl bg-muted p-4 text-xs">
      <DetailFields
        fields={[
          ["Created", detailDate(transaction.created_at, true)],
          ["Last updated", detailDate(transaction.updated_at, true)],
          ["Transaction ID", transaction.id],
        ]}
      />
      {metadataStatus === "loading" && (
        <p role="status" className="text-muted-foreground">
          Loading Plaid metadata…
        </p>
      )}
      {metadataStatus === "loaded" &&
        (metadata && Object.keys(metadata).length > 0 ? (
          <Metadata label="Plaid metadata" data={metadata} />
        ) : (
          <p className="text-muted-foreground">No Plaid metadata available.</p>
        ))}
      {metadataStatus === "failed" && (
        <p className="text-muted-foreground">Couldn’t load Plaid metadata.</p>
      )}
    </section>
  );
}

export function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("block min-w-0", className)}
    >
      <span className="mb-1.5 block px-1 text-xs font-medium">{label}</span>
      {children}
    </div>
  );
}
