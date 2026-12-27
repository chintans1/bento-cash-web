import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function PageTitle({ className, ...props }: ComponentProps<"h1">) {
  return (
    <h1
      {...props}
      className={cn(
        "font-heading text-2xl font-semibold tracking-tight @xl/main:text-3xl",
        className
      )}
    />
  );
}
