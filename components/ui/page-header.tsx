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
        "mb-page-gap flex flex-wrap items-center justify-between gap-x-3 gap-y-1",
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
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}
