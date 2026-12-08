"use client";

import { Button } from "@/components/ui/button";

const selectionBarGhost =
  "text-background hover:bg-background/15 hover:text-background dark:hover:bg-background/15";

/** Sticky floating action bar shown when one or more transactions are selected. */
export function TransactionSelectionBar({
  selectedCount,
  hiddenCount,
  disabled,
  canBulkEdit,
  canGroup,
  onDeselectHidden,
  onBulkEdit,
  onGroup,
  onClear,
}: {
  selectedCount: number;
  hiddenCount: number;
  disabled: boolean;
  canBulkEdit: boolean;
  canGroup: boolean;
  onDeselectHidden: () => void;
  onBulkEdit: () => void;
  onGroup: () => void;
  onClear: () => void;
}) {
  if (selectedCount === 0) return null;

  return (
    <div
      role="group"
      aria-label="Selected transaction actions"
      className="sticky bottom-3 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-foreground px-3 py-2 text-sm text-background shadow-xl ring-1 ring-background/25"
    >
      <span role="status" className="mr-auto px-1 font-medium tabular-nums">
        {selectedCount} selected
        {hiddenCount > 0 && (
          <span className="ml-1.5 text-xs text-background/75">
            · {hiddenCount} hidden
          </span>
        )}
      </span>
      {hiddenCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className={selectionBarGhost}
          disabled={disabled}
          onClick={onDeselectHidden}
        >
          Deselect hidden
        </Button>
      )}
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled || !canBulkEdit}
        onClick={onBulkEdit}
      >
        Bulk edit
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className={selectionBarGhost}
        disabled={!canGroup || disabled}
        onClick={onGroup}
      >
        Group transactions
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className={selectionBarGhost}
        disabled={disabled}
        onClick={onClear}
      >
        Clear
      </Button>
    </div>
  );
}
