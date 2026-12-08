# Bento Cash Web — CLAUDE.md

# General Claude Guidelines

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:

- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:

- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:

- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:

- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:

```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

## Project Overview

A Vinext web frontend for [Lunch Money](https://lunchmoney.app) that provides richer analytics, payroll-to-budget cash flow planning, and a faster daily-use interface than the Lunch Money native UI.

## Stack

| Layer     | Choice                                                                                |
| --------- | ------------------------------------------------------------------------------------- |
| Framework | Vinext (App Router compatibility on Vite)                                             |
| Language  | TypeScript (strict)                                                                   |
| Styling   | Tailwind CSS v4 + shadcn components (`@shadcn/lint` enforced via ESLint)              |
| LM SDK    | `@lunch-money/lunch-money-js-v2`                                                      |
| Icons     | lucide-react                                                                          |
| Fonts     | Public Sans (body), Geist Mono (mono), Playfair Display (headings via `font-heading`) |

## Running

Never use `npm` or `npx` in this repository. Use `pnpm` and `pnpm exec` exclusively.

Before starting the development server, check whether port 3000 is already in use (for example, with `lsof -nP -iTCP:3000 -sTCP:LISTEN`). The developer usually already has `pnpm dev` running there. If port 3000 is already serving the app, reuse that server and do not start another one.

```bash
pnpm dev        # Vite dev server; only start if port 3000 is unused
pnpm typecheck  # Vinext typegen, Cloudflare types, then tsc --noEmit
pnpm lint       # ESLint including @shadcn/lint design-system rules
pnpm test       # Vitest unit & SSR component tests
pnpm build      # Production Vinext + Cloudflare Worker bundle
```

## Architecture

Authentication and Lunch Money credentials are server-side. Better Auth stores users and cookie sessions in SQLite (Cloudflare Durable Object `BentoDatabase`); Bento stores encrypted, user-owned Lunch Money connections in the same database. Client pages fetch and render data interactively through authenticated server routes.

```
Better Auth cookie + SQLite (BentoDatabase DO)
       ↓
hooks/use-auth.tsx          # identity session + public connection state
       ↓
app/api/lunch-money         # ownership check + credential decryption
       ↓
Lunch Money API
```

### Server-side secrets

Lunch Money OAuth credentials and legacy API keys are encrypted with AES-256-GCM before being stored and are never returned to the browser. Set `BETTER_AUTH_SECRET` and optionally a separate `BENTO_CREDENTIAL_ENCRYPTION_KEY`. Authenticated API routes enforce that the selected connection belongs to the current user.

---

## Directory Map

```
app/                        # Vinext App Router pages + API routes
  page.tsx                  # / — Monthly Overview dashboard
  transactions/page.tsx     # /transactions — Searchable, editable ledger
  budget/page.tsx           # /budget — Payroll-to-budget cash flow planner
  salary/page.tsx           # /salary — Permanent redirect to /budget (preserves query params)
  reports/page.tsx          # /reports — Multi-month cash flow, spending, income reports
  accounts/page.tsx         # /accounts — Net worth, investable cash, institution/type groups
  investments/page.tsx      # /investments — Allocation, accounts, growth projection
  imports/page.tsx          # /imports — Mint CSV & Apple Card PDF statement importers
  settings/page.tsx         # /settings — Linked Lunch Money connections
  api/                      # Authenticated server proxies & Better Auth handlers

components/
  ui/                       # Design system primitives (shadcn + PageHeader, EmptyState/ErrorState, StatCard, ChartTooltipFrame)
  accounts/                 # Accounts list, detail sheet, net worth performance, investable cash
  budget/                   # Budget flow, spending categories, payroll form, deductions, paycheck recording
  dashboard/                # Overview widgets (net worth, cash flow, spending trend, top categories/merchants, budget, bills)
  imports/                  # Mint & Apple Card import cards
  investments/              # Portfolio stats, allocation breakdown, cash overview, growth projection
  reports/                  # Cash flow, spending, income reports & shared report charts
  transactions/             # Ledger rows, toolbar, selection bar, editor sheet, split/group editors, bulk edit
  app-sidebar.tsx           # Grouped navigation shell (Cash Flow / Wealth / Tools + footer Settings)
  error-boundary.tsx        # Route-scoped React error boundary (mounted in session-gate.tsx)
  month-selector.tsx        # Shared prev/next month bar with `[` / `]` keyboard shortcuts

hooks/                      # Client state & data fetching hooks
  use-auth.tsx              # Better Auth session + connection manager + dataScopeKey
  use-app-data.tsx          # App-wide user, accounts, categories, tags, recurring + retry()
  use-month-navigation.ts   # URL-synced ?month=YYYY-MM navigation wrapped in useTransition
  use-month-transactions.ts # Month ledger with optimistic per-field revisioned edits + bulk edit
  use-dashboard-data.ts     # Overview month + previous month + non-blocking budget summary
  use-budget-plan.ts        # Persisted payroll/budget plan (setting key "salary_cash_flow")
  use-budget-summary.ts     # Lunch Money aligned monthly budget summary
  use-balance-history.ts    # Monthly per-account balance snapshots
  use-transaction-history.ts# Trailing N complete months for averages & projections
  use-connection-setting.ts # Per-connection persistent user settings API wrapper

lib/
  format.ts                 # formatCurrency, formatCompactCurrency, formatCompactNumber, formatShortDate
  date-utils.ts             # Month math, YYYY-MM formatting, current/future checks
  utils.ts                  # cn() with custom tailwind-merge groups matching app/globals.css
  accounts/                 # Domain: normalize, groups, status, investable, investments (+ index.ts)
  budget/                   # Domain: schema, payroll, cash-flow, tax-tables, withholding (+ index.ts)
  lunchmoney/               # LM client (remote/api-key/demo), request cache, analytics, net-worth-history, reports, imports
  auth/                     # Auth client helpers
  server/                   # Server-only DB DO, Better Auth config, crypto, connection storage
```

---

## Design System & Styling Rules

Theme tokens live in `app/globals.css` (oklch color space, light + dark mode via `next-themes` class strategy; toggle with `d` or header button).

ESLint enforces `@shadcn/lint` (`shadcn/no-raw-colors`, `shadcn/no-arbitrary-values`, `shadcn/no-inline-styles`, `shadcn/no-unknown-classes`) across all files outside `components/ui/**`.

### Standard shadcn tokens + minimal financial semantics

Use standard shadcn tokens everywhere instead of raw Tailwind palette classes:

| Token                                       | Use                                                   |
| ------------------------------------------- | ----------------------------------------------------- |
| `bg-background` / `bg-card`                 | Page background / solid card surface                  |
| `bg-muted` / `bg-accent`                    | Subtle fills, table/row hovers, skeleton tracks       |
| `text-foreground` / `text-muted-foreground` | Primary / secondary text                              |
| `border-border` / `ring-ring`               | Hairlines, dividers, progress tracks, focus rings     |
| `bg-primary` / `text-primary-foreground`    | Primary brand accent (editorial green) and text on it |
| `text-destructive` / `bg-destructive`       | Destructive actions and error states                  |
| `text-positive` / `bg-positive`             | Money in, surplus, under budget, gains                |
| `text-negative` / `bg-negative`             | Money out, deficit, over budget, losses               |
| `text-warning-foreground` / `bg-warning`    | Attention banners, sync warnings, pending review cues |
| `cat-1` … `cat-7`                           | Stable hashed category accents (`category-colors.ts`) |
| `--series-1` / `--report-saved-line`        | Primary chart line/bar series tuned per theme         |

### Shared UI primitives (`components/ui/`)

- Prefer shadcn primitives (`pnpm exec shadcn add <component>`). Note: `components/ui/combobox.tsx` is a Base UI wrapper pending registry swap (see `TODO.md`).
- **`PageHeader`** (`components/ui/page-header.tsx`): Canonical page title, optional description, and right-aligned actions slot (used by every top-level page).
- **`EmptyState` & `ErrorState`** (`components/ui/state-card.tsx`): Consistent empty and recoverable error cards with optional retry button.
- **`StatCard`** (`components/ui/stat-card.tsx`): Compact metric card for KPI strips.
- **`ChartTooltipFrame`** (`components/ui/chart.tsx`): Shared popover card frame (`rounded-xl border border-border bg-popover px-3 py-2 text-xs shadow-md`) used by all custom Recharts tooltips.

---

## Data Flow & Conventions

- **Derived loading state**: Data hooks tag results with `dataScopeKey` and `monthKey` instead of toggling boolean loading flags, preventing stale-data flashes across account switches or fast month clicks.
- **Keep previous month on screen**: `useMonthNavigation` wraps `?month=YYYY-MM` updates in `useTransition`; pages show a subtle spinner in `MonthSelector` while refreshing rather than flashing skeletons.
- **Request cache (`lib/lunchmoney/cache.ts`)**: Caches in-flight promises for 5 minutes keyed by request (`tx:YYYY-MM`, `categories`, `budget:YYYY-MM`, `balance-history`, …). Mutations invalidate affected prefixes; `setActiveClient` clears the cache on connection switch.
- **Error recovery**: `SessionGate` wraps authenticated pages in `ErrorBoundary` (reset automatically on route or connection change), and `useAppData` exposes `retry()` to clear cached failures and refetch.
- **Backward-compatible settings keys**: The budget/payroll plan persists under setting key `SALARY_PLAN_KEY = "salary_cash_flow"` in `lib/budget/schema.ts` — keep this key stable for persisted user data.
- **LM amount sign convention**: Positive `amount` = expense; negative `amount` = income/credit. All analytics helpers filter expenses with `amount > 0`.
