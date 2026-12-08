"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";

export function UncategorizedBanner({
  count,
  href,
}: {
  count: number;
  href: string;
}) {
  return (
    <Alert className="mb-page-gap border-warning/30 bg-warning/10 pl-4">
      <AlertTriangle className="text-warning-foreground" />
      <AlertTitle className="text-foreground">
        <span className="font-semibold">
          {count} uncategorized transaction{count !== 1 ? "s" : ""}
        </span>
        {" — "}
        <Link href={href} className="underline underline-offset-4">
          assign categories →
        </Link>
      </AlertTitle>
    </Alert>
  );
}
