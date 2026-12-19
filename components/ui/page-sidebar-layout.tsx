"use client";

import type { ComponentProps } from "react";
import { sidebarPosition } from "@/lib/sticky-sidebar";
import { cn } from "@/lib/utils";

export function PageSidebarLayout({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      {...props}
      className={cn(
        "grid items-start gap-page-gap @page-sidebar/main:grid-cols-page-sidebar",
        className
      )}
    />
  );
}

function attachStickySidebar(sidebar: HTMLElement) {
  const grid = sidebar.parentElement!;
  let offset = 0;
  let gap = 0;
  let height = 0;

  let atBottom = false;

  function update() {
    const position = sidebarPosition(
      grid.getBoundingClientRect(),
      height,
      document.documentElement.clientHeight,
      gap,
      offset
    );
    offset = position.offset;
    atBottom = position.atBottom;
    sidebar.style.top = `${position.top}px`;
  }

  function measure() {
    window.removeEventListener("scroll", update);
    gap = parseFloat(getComputedStyle(grid).rowGap);
    height = sidebar.getBoundingClientRect().height;
    if (
      getComputedStyle(sidebar).position !== "sticky" ||
      height + 2 * gap <= document.documentElement.clientHeight
    ) {
      sidebar.style.removeProperty("top");
      offset = 0;
      atBottom = false;
      return;
    }
    // Preserve the visible bottom edge when the window or content resizes.
    if (atBottom) offset = 0;
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  const observer = new ResizeObserver(measure);
  observer.observe(sidebar);
  observer.observe(grid);
  window.addEventListener("resize", measure);
  measure();
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", measure);
    window.removeEventListener("scroll", update);
  };
}

export function PageSidebar({ className, ...props }: ComponentProps<"aside">) {
  return (
    <aside
      ref={attachStickySidebar}
      {...props}
      className={cn(
        "min-w-0 @page-sidebar/main:sticky @page-sidebar/main:top-page-gap @page-sidebar/main:col-start-2 @page-sidebar/main:row-start-1",
        className
      )}
    />
  );
}

export function PageSidebarHeading({
  className,
  ...props
}: ComponentProps<"h2">) {
  return (
    <h2
      {...props}
      className={cn(
        "mb-panel-row flex min-h-6 items-center text-sm font-semibold",
        className
      )}
    />
  );
}
