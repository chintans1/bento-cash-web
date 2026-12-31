"use client";

import { useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { Tooltip, TooltipTrigger, TooltipContent } from "./tooltip";

export function InfoTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        type="button"
        aria-label={label}
        closeOnClick={false}
        onClick={() => setOpen(true)}
        className="-my-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Info aria-hidden className="size-4" />
      </TooltipTrigger>
      <TooltipContent className="max-w-64 py-2 text-pretty">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}
