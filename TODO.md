# TODO

Running list of what's next. Roughly ordered by value within each section.

## Known limitations

Things that are working as designed but worth revisiting.

- **Net worth history only goes back as far as LM's.** The hero draws real
  month-end net worth from `/balance_history`, but an account LM never
  snapshotted contributes nothing to the months before its first entry, so a
  recently-added account makes the early curve read low. LM's own upsert
  endpoint (`PUT /balance_history/...`) could backfill it; nothing in the app
  writes balance history today.
- **`components/ui/combobox.tsx` is a hand-rolled exception** to the
  "shadcn components only" rule. It wraps `@base-ui/react`'s Combobox and
  powers `category-picker.tsx`. Replacing it with the registry component
  deserves a dedicated pass exercising all keyboard and editing flows.
- **Failed saves can't be exercised in demo mode.** The demo client always
  resolves, so the optimistic rollback path on the transactions page only ever
  runs against the real API. Either give the demo client an opt-in failure mode
  or lift `save()` somewhere it can be unit-tested.
- **Only `status: "reviewed"` recurring items appear** in Upcoming bills.
  LM's "suggested" items are its own guesses; surfacing them would need a
  review affordance.

## Features

- **Search across months.** Transaction search is client-side over the loaded
  month only.
- **Direct Lunch Money budget editing.** `/budget` supports budget previews and
  payroll planning, but persisting category budget changes back to LM is not
  yet wired up.

## Testing

- **End-to-end editing suite.** Core domain logic (`lib/accounts/`,
  `lib/budget/`, `lib/lunchmoney/`, `lib/server/`, API routes) has strong
  Vitest coverage, while interactive client editing flows (transaction editor,
  splits, groups, bulk edit) would benefit from an in-repo Playwright suite.

## Housekeeping

- `lib/accounts/normalize.ts` carries two open domain questions in comments:
  whether vehicles and real estate count as liabilities, and strongly typing
  account `subtype`.
- The Vercel Analytics script 404s outside Vercel. Harmless, but it's noise in
  every local console.
