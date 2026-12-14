"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type {
  AccountType,
  RecurringItem,
  Tag,
} from "@lunch-money/lunch-money-js-v2";
import {
  getAccounts,
  getCategories,
  getMe,
  getRecurringItems,
  getTags,
  type UserInfo,
} from "@/lib/lunchmoney/client";
import {
  buildCategoryData,
  type CategoryGroupEntry,
} from "@/lib/lunchmoney/analytics";
import {
  type NormalizedAccount,
  normalizeAccounts,
  isLiabilityType,
} from "@/lib/accounts/normalize";
import type { CategoryInfo } from "@/lib/lunchmoney/categories";
import { useAuth } from "@/hooks/use-auth";
import { invalidate, KEY } from "@/lib/lunchmoney/cache";

/** Everything that depends only on the account, not on the month on screen. */
type AppData = {
  user: UserInfo | null;
  primaryCurrency: string;
  accounts: NormalizedAccount[];
  tags: Tag[];
  recurringItems: RecurringItem[];
  categoryMap: Map<number, CategoryInfo>;
  catGroups: CategoryGroupEntry[];
};

interface AppDataContextValue extends AppData {
  recurringItemsLoading: boolean;
  recurringItemsError: string | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  patchAccount: (id: string, type: AccountType, subtype: string) => void;
  refreshAccounts: (options?: { fresh?: boolean }) => Promise<void>;
  refreshRecurringItems: () => Promise<void>;
}

/** Stable identities, so consumers' memo deps don't churn while loading. */
const EMPTY: AppData = {
  user: null,
  primaryCurrency: "usd",
  accounts: [],
  tags: [],
  recurringItems: [],
  categoryMap: new Map(),
  catGroups: [],
};

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const { dataScopeKey: session } = useAuth();
  const [attempt, setAttempt] = useState(0);

  const [loaded, setLoaded] = useState<{
    session: string;
    data: AppData;
  } | null>(null);
  const [failure, setFailure] = useState<{
    session: string;
    attempt: number;
    message: string;
  } | null>(null);
  const [extras, setExtras] = useState<{
    session: string;
    tags?: Tag[];
    recurringItems?: RecurringItem[];
  } | null>(null);
  const [recurringFailure, setRecurringFailure] = useState<{
    session: string;
    message: string;
  } | null>(null);
  const recurringRequest = useRef(0);

  // Both results are tagged with the session they were fetched for, so signing
  // out or switching accounts drops them without a reset step.
  const data = loaded?.session === session ? loaded.data : null;
  const error =
    failure?.session === session && failure.attempt === attempt
      ? failure.message
      : null;

  useEffect(() => {
    if (session === null) return;

    let cancelled = false;

    // Start optional metadata at the same time, but do not hold the first
    // useful render behind tags or recurring items.
    getTags()
      .then((tags) => {
        if (!cancelled) {
          setExtras((previous) => ({
            ...(previous?.session === session ? previous : { session }),
            tags,
          }));
        }
      })
      .catch(() => {});
    const request = ++recurringRequest.current;
    getRecurringItems()
      .then((recurringItems) => {
        if (!cancelled && request === recurringRequest.current) {
          setRecurringFailure(null);
          setExtras((previous) => ({
            ...(previous?.session === session ? previous : { session }),
            recurringItems,
          }));
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled && request === recurringRequest.current) {
          setRecurringFailure({
            session,
            message:
              cause instanceof Error
                ? cause.message
                : "Could not load recurring items",
          });
        }
      });

    Promise.all([getMe(), getAccounts(), getCategories()])
      .then(([user, { manual, plaid }, catRes]) => {
        if (cancelled) return;
        setLoaded({
          session,
          data: {
            user,
            primaryCurrency: user.primary_currency,
            accounts: normalizeAccounts(manual, plaid),
            tags: [],
            recurringItems: [],
            ...buildCategoryData(catRes),
          },
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setFailure({
          session,
          attempt,
          message: err instanceof Error ? err.message : "Something went wrong",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [session, attempt]);

  const retry = useCallback(() => {
    invalidate(KEY.me);
    invalidate(KEY.accounts);
    invalidate(KEY.categories);
    invalidate(KEY.tags);
    invalidate(KEY.recurring);
    setAttempt((count) => count + 1);
  }, []);

  const patchAccount = useCallback(
    (id: string, type: AccountType, subtype: string) => {
      setLoaded((prev) =>
        prev?.session !== session
          ? prev
          : {
              ...prev,
              data: {
                ...prev.data,
                accounts: prev.data.accounts.map((a) =>
                  a.id === id
                    ? {
                        ...a,
                        type,
                        subtype: subtype || null,
                        isLiability: isLiabilityType(type),
                      }
                    : a
                ),
              },
            }
      );
    },
    [session]
  );

  const refreshAccounts = useCallback(
    async (options?: { fresh?: boolean }) => {
      if (session === null) return;
      const requestedSession = session;
      if (options?.fresh) invalidate(KEY.accounts);
      const { manual, plaid } = await getAccounts();
      setLoaded((prev) =>
        prev?.session !== requestedSession
          ? prev
          : {
              ...prev,
              data: {
                ...prev.data,
                accounts: normalizeAccounts(manual, plaid),
              },
            }
      );
    },
    [session]
  );

  const refreshRecurringItems = useCallback(async () => {
    if (session === null) return;
    const requestedSession = session;
    const request = ++recurringRequest.current;
    invalidate(KEY.recurring);
    try {
      const recurringItems = await getRecurringItems();
      if (request !== recurringRequest.current) return;
      setRecurringFailure(null);
      setExtras((previous) => ({
        ...(previous?.session === requestedSession
          ? previous
          : { session: requestedSession }),
        recurringItems,
      }));
    } catch (cause) {
      if (request === recurringRequest.current) {
        setRecurringFailure({
          session: requestedSession,
          message:
            cause instanceof Error
              ? cause.message
              : "Could not load recurring items",
        });
      }
      throw cause;
    }
  }, [session]);

  return (
    <AppDataContext.Provider
      value={{
        ...(data ?? EMPTY),
        tags:
          extras?.session === session
            ? (extras.tags ?? data?.tags ?? [])
            : (data?.tags ?? []),
        recurringItems:
          extras?.session === session
            ? (extras.recurringItems ?? data?.recurringItems ?? [])
            : (data?.recurringItems ?? []),
        recurringItemsLoading:
          session !== null &&
          (extras?.session !== session ||
            extras.recurringItems === undefined) &&
          recurringFailure?.session !== session,
        recurringItemsError:
          recurringFailure?.session === session
            ? recurringFailure.message
            : null,
        // Derived rather than a flag: signed in with neither result yet means
        // the request is still out.
        loading: session !== null && data === null && error === null,
        error,
        retry,
        patchAccount,
        refreshAccounts,
        refreshRecurringItems,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used within AppDataProvider");
  return ctx;
}
