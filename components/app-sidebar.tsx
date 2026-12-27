"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  CalendarSync,
  ChartNoAxesCombined,
  LayoutDashboard,
  Landmark,
  Settings,
  TrendingUp,
  Upload,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { BentoCashMark } from "@/components/bento-cash-mark";
import { UserMenu } from "@/components/user-menu";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

type NavGroup = {
  label: string;
  items: readonly NavItem[];
};

const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: "Cash Flow",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
      { href: "/recurring", label: "Recurring", icon: CalendarSync },
      { href: "/budget", label: "Budget", icon: Banknote },
      { href: "/reports", label: "Reports", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Wealth",
    items: [
      { href: "/accounts", label: "Accounts", icon: Landmark },
      { href: "/investments", label: "Investments", icon: TrendingUp },
    ],
  },
  {
    label: "Tools",
    items: [{ href: "/imports", label: "Imports", icon: Upload }],
  },
];

const navButtonClassName =
  "h-10 gap-3 text-muted-foreground transition-colors hover:text-foreground data-active:bg-primary data-active:text-primary-foreground data-active:hover:bg-primary data-active:hover:text-primary-foreground data-active:active:bg-primary data-active:active:text-primary-foreground group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center [&_svg]:size-4.5";

function isRouteActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/budget") {
    return pathname === "/budget" || pathname === "/salary";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar() {
  const pathname = usePathname();
  const { hasDataSource, isDemo, activeConnection, signOut } = useAuth();
  const { isMobile, setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);
  const workspaceName = isDemo
    ? "Demo workspace"
    : (activeConnection?.label ?? "Your workspace");

  return (
    <Sidebar id="app-sidebar" variant="floating" collapsible="icon">
      <SidebarHeader className="px-3 pt-3 pb-3 group-data-[collapsible=icon]:px-2">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            onClick={closeMobile}
            className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={`Bento Cash home. Viewing: ${workspaceName}`}
          >
            <BentoCashMark className="mx-0 size-10 shrink-0 sm:size-10" />
            <span className="flex min-w-0 flex-col gap-0.5 group-data-[collapsible=icon]:hidden">
              <span className="font-brand text-xl font-bold whitespace-nowrap">
                Bento Cash
              </span>
              <span
                className="truncate text-(length:--text-caption) text-muted-foreground"
                title={`Viewing: ${workspaceName}`}
              >
                {workspaceName}
              </span>
            </span>
          </Link>
          {isMobile && (
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="Close navigation"
              className="text-muted-foreground hover:text-foreground"
              onClick={closeMobile}
            >
              <X className="size-5" />
            </Button>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {hasDataSource && (
          <nav aria-label="Main navigation" className="flex flex-col gap-1">
            {NAV_GROUPS.map((group) => (
              <SidebarGroup key={group.label} className="py-1.5">
                <SidebarGroupLabel className="px-3 text-xs font-medium text-muted-foreground">
                  {group.label}
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu className="gap-1">
                    {group.items.map(({ href, label, icon: Icon }) => {
                      const active = isRouteActive(pathname, href);
                      return (
                        <SidebarMenuItem key={href}>
                          <SidebarMenuButton
                            render={<Link href={href} />}
                            isActive={active}
                            aria-current={active ? "page" : undefined}
                            aria-label={label}
                            tooltip={label}
                            onClick={closeMobile}
                            className={navButtonClassName}
                          >
                            <Icon strokeWidth={1.7} aria-hidden="true" />
                            <span className="group-data-[collapsible=icon]:hidden">
                              {label}
                            </span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </nav>
        )}
      </SidebarContent>

      <SidebarFooter className="gap-3 pb-3">
        {isDemo && (
          <Button
            variant="outline"
            className="h-10 w-full group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:p-0"
            aria-label="Connect Lunch Money"
            title="Connect Lunch Money"
            onClick={() => {
              closeMobile();
              void signOut();
            }}
          >
            <ArrowUpRight className="size-4" />
            <span className="group-data-[collapsible=icon]:hidden">
              Connect Lunch Money
            </span>
          </Button>
        )}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              render={<Link href="/settings" />}
              isActive={isRouteActive(pathname, "/settings")}
              aria-current={
                isRouteActive(pathname, "/settings") ? "page" : undefined
              }
              aria-label="Settings"
              tooltip="Settings"
              onClick={closeMobile}
              className={navButtonClassName}
            >
              <Settings strokeWidth={1.7} aria-hidden="true" />
              <span className="group-data-[collapsible=icon]:hidden">
                Settings
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <UserMenu onNavigate={closeMobile} />
      </SidebarFooter>
    </Sidebar>
  );
}
