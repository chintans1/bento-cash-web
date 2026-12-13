"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import { fieldStyles } from "@/components/ui/field-styles";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export function DatePicker({
  value,
  onChange,
  disabled,
  label,
  placeholder,
  defaultMonth,
}: {
  value: string;
  onChange: (date: string) => void;
  disabled?: boolean;
  label: string;
  placeholder?: string;
  defaultMonth?: Date;
}) {
  const [open, setOpen] = useState(false);
  const date = parseISO(value);
  const selected = Number.isNaN(date.getTime()) ? undefined : date;
  const currentYear = new Date().getFullYear();
  const selectedYear = (selected ?? defaultMonth)?.getFullYear() ?? currentYear;
  const displayDate = selected
    ? format(selected, "MMM d, yyyy")
    : (placeholder ?? "Choose date");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(fieldStyles, "flex w-full items-center gap-2 text-left")}
        aria-label={`${label}: ${displayDate}`}
        disabled={disabled}
      >
        <CalendarDays
          aria-hidden="true"
          className="size-4 text-muted-foreground"
        />
        <span
          className={cn(!selected && placeholder && "text-muted-foreground")}
        >
          {displayDate}
        </span>
      </PopoverTrigger>
      <PopoverContent
        aria-label={`Choose ${label.toLowerCase()}`}
        align="start"
        className="w-auto max-w-(--available-width) p-0"
      >
        <Calendar
          mode="single"
          required
          autoFocus
          selected={selected}
          defaultMonth={selected ?? defaultMonth}
          captionLayout="dropdown"
          startMonth={new Date(Math.min(currentYear - 100, selectedYear), 0)}
          endMonth={new Date(Math.max(currentYear + 10, selectedYear), 11)}
          onSelect={(next) => {
            onChange(format(next, "yyyy-MM-dd"));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
