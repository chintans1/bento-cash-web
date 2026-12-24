import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

// Dashboard links set an initial selection. Keep it out of subsequent month
// navigation and reloads once the destination has taken over that state.
export function useDashboardSelection(key: "transaction" | "date") {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const selection = params.get(key);

  useEffect(() => {
    if (selection === null) return;
    const next = new URLSearchParams(params.toString());
    next.delete(key);
    router.replace(next.size ? `${pathname}?${next}` : pathname, {
      scroll: false,
    });
  }, [key, params, pathname, router, selection]);

  return selection;
}
