import type { ComponentProps } from "react";

/** Lightweight `next/link` stand-in for Vitest SSR component tests. */
export default function Link({
  href,
  children,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { href: string }) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}
