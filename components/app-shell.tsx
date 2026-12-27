"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleAlert, Menu, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { AppSidebar } from "@/components/app-sidebar";
import { Footer } from "@/components/footer";
import { SessionGate } from "@/components/session-gate";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

function MobileHeader() {
  const { openMobile, toggleSidebar } = useSidebar();

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-4 md:hidden">
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label="Open navigation"
        aria-expanded={openMobile}
        aria-controls="app-sidebar"
        onClick={toggleSidebar}
      >
        <Menu className="size-5" />
      </Button>
      <Link href="/" className="flex-1 font-brand text-xl font-bold">
        Bento Cash
      </Link>
    </header>
  );
}

function AuthError() {
  const { error, clearError } = useAuth();
  if (!error) return null;

  return (
    <div
      role="alert"
      className="flex items-center justify-center gap-2 bg-destructive/10 px-4 py-2 text-sm text-destructive"
    >
      <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
      <span>{error}</span>
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label="Dismiss error"
        className="shrink-0 hover:bg-destructive/10 hover:text-destructive"
        onClick={clearError}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { isSignedIn, isDemo } = useAuth();
  const pathname = usePathname();
  const showPublicBrandLink = pathname === "/privacy-policy";

  if (!isSignedIn && !isDemo) {
    return (
      <div className="flex min-h-svh flex-col">
        <header
          className={cn(
            "flex h-18 items-center px-4 sm:px-6",
            showPublicBrandLink ? "justify-between" : "justify-end"
          )}
        >
          {showPublicBrandLink && (
            <Link href="/" className="font-brand text-2xl font-bold">
              Bento Cash
            </Link>
          )}
          <ThemeToggle />
        </header>
        <AuthError />
        <SessionGate>{children}</SessionGate>
        {!showPublicBrandLink && <Footer />}
      </div>
    );
  }

  return (
    <TooltipProvider>
      <SidebarProvider open enableKeyboardShortcut={false}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:p-3"
        >
          Skip to content
        </a>
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileHeader />
          <AuthError />
          <SessionGate>{children}</SessionGate>
        </div>
      </SidebarProvider>
    </TooltipProvider>
  );
}
