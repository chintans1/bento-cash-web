import type { ReactNode } from "react";
import { PageTitle } from "@/components/ui/page-title";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "mb-page-gap flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center",
        className
      )}
    >
      <div className="min-w-0">
        <PageTitle>{title}</PageTitle>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}
