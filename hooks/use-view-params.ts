"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Change related view options together, preserving unrelated drill-down filters. */
export function useViewParams() {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();

  function replace(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router.replace(next.size ? `${pathname}?${next}` : pathname, {
      scroll: false,
    });
  }

  return { params, replace };
}
