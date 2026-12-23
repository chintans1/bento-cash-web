"use client";
import { ArrowDownUp } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
export type SortKey = "date" | "amount" | "payee";
export type SortDir = "asc" | "desc";

const SORT_LABELS: Record<string, string> = {
  "date-desc": "Newest first",
  "date-asc": "Oldest first",
  "amount-desc": "Amount: high to low",
  "amount-asc": "Amount: low to high",
  "payee-asc": "Name: A to Z",
  "payee-desc": "Name: Z to A",
};

export function TransactionSort({
  label,
  sortKey,
  sortDir,
  onSortChange,
}: {
  label: string;
  sortKey: SortKey;
  sortDir: SortDir;
  onSortChange: (key: SortKey, dir: SortDir) => void;
}) {
  return (
    <Select
      value={`${sortKey}-${sortDir}`}
      onValueChange={(value) => {
        if (!value) return;
        const [key, direction] = value.split("-");
        onSortChange(key as SortKey, direction as SortDir);
      }}
    >
      <SelectTrigger
        aria-label={label}
        size="sm"
        title={label}
        className="w-8 justify-center p-0 @lg/ledger:w-full @lg/ledger:justify-between @lg/ledger:px-2.5 @lg/ledger:text-xs [&>svg:last-child]:hidden @lg/ledger:[&>svg:last-child]:block"
      >
        <span className="text-muted-foreground @lg/ledger:hidden">
          <ArrowDownUp aria-hidden="true" className="size-3.5" />
        </span>
        <span className="hidden @lg/ledger:block">
          <SelectValue>
            {(value: string) => SORT_LABELS[value] ?? "Newest first"}
          </SelectValue>
        </span>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end">
        {Object.entries(SORT_LABELS).map(([value, text]) => (
          <SelectItem key={value} value={value}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
