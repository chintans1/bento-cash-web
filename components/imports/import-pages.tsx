import { Button } from "@/components/ui/button";

export const pageSize = 20;

export function ImportPages({
  offset,
  total,
  onChange,
}: {
  offset: number;
  total: number;
  onChange: (offset: number) => void;
}) {
  if (total <= pageSize) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <Button
        size="sm"
        variant="outline"
        disabled={!offset}
        onClick={() => onChange(offset - pageSize)}
      >
        Previous
      </Button>
      <span role="status" className="tabular-nums">
        {offset + 1}–{Math.min(offset + pageSize, total)} of {total}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={offset + pageSize >= total}
        onClick={() => onChange(offset + pageSize)}
      >
        Next
      </Button>
    </div>
  );
}
