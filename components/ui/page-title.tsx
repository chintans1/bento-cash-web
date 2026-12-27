import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function PageTitle({ className, ...props }: ComponentProps<"h1">) {
  return (
    <h1
      {...props}
      className={cn(
        "font-heading text-xl font-semibold tracking-tight @[22rem]/main:text-2xl @xl/main:text-3xl",
        className
      )}
    />
  );
}
