"use client";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { AmountDirection } from "./transaction-editor-helpers";

type AmountValue = { amount: string; direction: AmountDirection };

export function TransactionAmountInput({
  label = "Amount",
  amount,
  direction,
  disabled = false,
  directionLocked = false,
  invalid = false,
  onChange,
}: AmountValue & {
  label?: string;
  disabled?: boolean;
  directionLocked?: boolean;
  invalid?: boolean;
  onChange: (value: AmountValue) => void;
}) {
  const credit = direction === "income";
  const sign = (
    <span
      aria-hidden="true"
      className={cn(
        "text-base leading-none font-medium transition-colors motion-reduce:transition-none",
        credit ? "text-positive" : "text-negative"
      )}
    >
      {credit ? "+" : "−"}
    </span>
  );
  return (
    <InputGroup className="rounded-3xl" data-disabled={disabled}>
      <InputGroupAddon className="py-0 pl-1 has-[>button]:ml-0">
        {directionLocked ? (
          <span className="grid size-6 place-items-center rounded-xl bg-muted">
            {sign}
          </span>
        ) : (
          <Tooltip>
            <TooltipTrigger
              render={<InputGroupButton size="icon-xs" />}
              aria-label="Set amount as credit"
              aria-pressed={credit}
              disabled={disabled}
              className="bg-muted hover:bg-foreground/10"
              onClick={() =>
                onChange({ amount, direction: credit ? "spending" : "income" })
              }
            >
              {sign}
            </TooltipTrigger>
            <TooltipContent>− Debit · + Credit</TooltipContent>
          </Tooltip>
        )}
      </InputGroupAddon>
      <InputGroupInput
        inputMode="decimal"
        aria-invalid={invalid}
        aria-label={label}
        aria-description={credit ? "Credit" : "Debit"}
        value={amount}
        disabled={disabled}
        className="tabular-nums"
        onChange={(event) => {
          const input = event.target.value.trim();
          const signed = /^[+−-]/.test(input);
          onChange({
            amount: signed ? input.slice(1) : input,
            direction:
              directionLocked || !signed
                ? direction
                : input.startsWith("+")
                  ? "income"
                  : "spending",
          });
        }}
      />
    </InputGroup>
  );
}
