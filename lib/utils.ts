import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach class merging about the named utilities in globals.css so callers can
// still override a component's layout and spacing through className.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      ease: ["expand"],
      tracking: ["eyebrow", "stat"],
    },
    classGroups: {
      "grid-cols": [
        {
          "grid-cols": [
            "page-sidebar",
            "settings",
            "performance",
            "category",
            "transaction-search",
            "transaction-filter",
            "transaction-toolbar",
            "transaction",
            "transaction-sm",
            "transaction-md",
          ],
        },
      ],
      "max-h": ["max-h-transaction-summary"],
      "max-w": ["max-w-viewport-inset"],
      "min-h": ["min-h-app-content"],
      rounded: ["rounded-inherit"],
      shadow: ["category-chip-outline"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
