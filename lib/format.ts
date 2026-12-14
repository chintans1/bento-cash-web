/** Formats n with the given ISO currency code. Falls back to "1234 USD" style if the code is unsupported. */
export function formatCurrency(
  n: number,
  currency: string,
  exact: boolean | "precise" = false
): string {
  const digits = exact === "precise" ? 4 : exact ? 2 : 0;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: exact ? 2 : 0,
      maximumFractionDigits: digits,
    }).format(n);
  } catch {
    // Fallback for unsupported currency codes
    return `${n.toFixed(digits)} ${currency.toUpperCase()}`;
  }
}

/** Formats currency compactly for chart axes (e.g. $1.5K, $2.4M). */
export function formatCompactCurrency(
  n: number,
  currency: string,
  maximumFractionDigits = 1
): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      notation: "compact",
      maximumFractionDigits,
    }).format(n);
  } catch {
    return formatCurrency(n, currency);
  }
}

/** Formats a plain number compactly for chart axes (e.g. 12.5K, 1.2M). */
export function formatCompactNumber(
  n: number,
  maximumFractionDigits = 2
): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits,
  }).format(n);
}

/** Converts a YYYY-MM-DD string to a short date like "Jan 1". Uses noon UTC to avoid timezone off-by-one. */
export function formatShortDate(dateStr: string): string {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}
