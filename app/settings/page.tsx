"use client";

import { useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { ConnectionPrompt } from "@/components/connection-prompt";
import { signInWithPrimaryIdentityProvider } from "@/lib/auth-client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import Link from "next/link";
import { useTheme } from "next-themes";
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PageHeader } from "@/components/ui/page-header";
import { useAuth } from "@/hooks/use-auth";
import type { LunchMoneyConnection } from "@/lib/lunchmoney/connection-types";
import { useInvestableMonths } from "@/hooks/use-investable-months";
import { useAppData } from "@/hooks/use-app-data";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export default function SettingsPage() {
  const {
    connections,
    activeConnection,
    switchConnection,
    removeConnection,
    hasDataSource,
    isDemo,
  } = useAuth();
  const { user: lunchMoneyUser, loading: accountLoading } = useAppData();
  const { months, setMonths, ready, saving, loadFailed, saveFailed } =
    useInvestableMonths();
  const { theme, setTheme } = useTheme();
  const [switching, setSwitching] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<LunchMoneyConnection | null>(
    null
  );
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  async function switchBudget(id: string) {
    setSwitching(id);
    try {
      await switchConnection(id);
    } catch {
      // AuthError presents the failure from the shared connection switcher.
    } finally {
      setSwitching(null);
    }
  }

  async function confirmRemove() {
    if (!removeTarget) return;
    setRemoving(true);
    setRemoveError(null);
    try {
      await removeConnection(removeTarget.id);
      setRemoveTarget(null);
    } catch (cause) {
      setRemoveError(
        cause instanceof Error ? cause.message : "Couldn't remove budget"
      );
    } finally {
      setRemoving(false);
    }
  }

  async function addBudget() {
    setAdding(true);
    setAddError(null);
    try {
      await signInWithPrimaryIdentityProvider();
    } catch {
      setAddError("Couldn't open Lunch Money. Please try again.");
      setAdding(false);
    }
  }

  if (!hasDataSource) return <ConnectionPrompt />;

  return (
    <div className="w-full">
      <PageHeader title="Settings" />

      <div className="grid items-start gap-page-gap @4xl/main:grid-cols-settings">
        <div className="flex min-w-0 flex-col gap-page-gap">
          <Card className="w-full">
            {accountLoading ? (
              <CardContent className="flex min-h-64 items-center justify-center text-sm text-muted-foreground">
                Loading budget…
              </CardContent>
            ) : lunchMoneyUser ? (
              <>
                <CardHeader>
                  <CardTitle className="text-lg">
                    {isDemo ? "Demo budget" : "Active budget"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-panel-gap">
                  <div className="flex items-center gap-3">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 font-heading text-sm font-semibold text-sidebar-primary">
                      {initials(lunchMoneyUser.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-heading text-lg font-medium">
                        {lunchMoneyUser.name}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        {lunchMoneyUser.budget_name}
                      </p>
                    </div>
                  </div>

                  <dl className="divide-y divide-border text-sm">
                    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
                      <dt className="shrink-0 text-muted-foreground">Email</dt>
                      <dd className="text-right font-medium wrap-anywhere">
                        {lunchMoneyUser.email}
                      </dd>
                    </div>
                    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
                      <dt className="text-muted-foreground">Currency</dt>
                      <dd className="font-medium uppercase">
                        {lunchMoneyUser.primary_currency}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </>
            ) : (
              <CardContent className="flex min-h-64 items-center justify-center text-sm text-muted-foreground">
                Not connected
              </CardContent>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Appearance</CardTitle>
            </CardHeader>
            <CardContent>
              <SegmentedControl
                label="Color theme"
                value={theme ?? null}
                onChange={setTheme}
                options={[
                  { value: "system", label: "System" },
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                ]}
              />
            </CardContent>
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-page-gap">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Cash reserve</CardTitle>
              <CardAction>
                <Link
                  href="/accounts"
                  className="inline-flex min-h-8 items-center text-xs text-muted-foreground hover:text-foreground"
                >
                  View accounts →
                </Link>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="savings-months" className="font-medium">
                  Emergency fund
                </label>
                <Select
                  value={months}
                  disabled={!ready || saving}
                  onValueChange={(value) => {
                    if (value !== null && value !== months) setMonths(value);
                  }}
                >
                  <SelectTrigger
                    id="savings-months"
                    aria-describedby="savings-months-help"
                    className="min-w-32"
                  >
                    <SelectValue>
                      {() =>
                        !ready
                          ? loadFailed
                            ? "Unavailable"
                            : "Loading…"
                          : months === 1
                            ? "1 month"
                            : `${months} months`
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {Array.from({ length: 24 }, (_, i) => (
                      <SelectItem key={i} value={i + 1}>
                        {i === 0 ? "1 month" : `${i + 1} months`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p
                id="savings-months-help"
                className="text-sm text-pretty text-muted-foreground"
              >
                Your savings target is based on average monthly spending. The
                estimate in Accounts also reserves one month of spending in
                checking.
              </p>
              {loadFailed || saveFailed ? (
                <p role="alert" className="text-sm text-destructive">
                  {loadFailed
                    ? "Couldn’t load your reserve. Reload Settings to try again."
                    : "Couldn’t save your reserve. Choose a duration to try again."}
                </p>
              ) : (
                <p role="status" className="text-xs text-muted-foreground">
                  {saving
                    ? "Saving…"
                    : isDemo
                      ? "Demo changes save on this device."
                      : "Changes save automatically for this budget."}
                </p>
              )}
            </CardContent>
          </Card>
          {!isDemo && (
            <Card id="connections" className="scroll-mt-28">
              <CardHeader>
                <CardTitle className="text-lg">Lunch Money budgets</CardTitle>
                <CardAction>
                  <Button
                    size="sm"
                    onClick={addBudget}
                    disabled={adding || !!switching}
                  >
                    <Plus data-icon="inline-start" />
                    {adding ? "Opening…" : "Add budget"}
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {addError && (
                  <Alert variant="destructive">
                    <AlertDescription>{addError}</AlertDescription>
                  </Alert>
                )}
                {connections.map((connection) => {
                  const selected = connection.id === activeConnection?.id;
                  return (
                    <div
                      key={connection.id}
                      className="flex min-h-16 items-center gap-3 border-b py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {connection.label}
                          </span>
                          {selected && (
                            <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                              <Check className="size-3.5" /> Active
                            </span>
                          )}
                        </span>
                      </div>
                      {!selected && (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Switch to ${connection.label}`}
                          disabled={!!switching || adding}
                          onClick={() => void switchBudget(connection.id)}
                        >
                          {switching === connection.id
                            ? "Switching…"
                            : "Switch"}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon-lg"
                        disabled={!!switching || adding}
                        aria-label={`Disconnect ${connection.label}`}
                        onClick={() => {
                          setRemoveError(null);
                          setRemoveTarget(connection);
                        }}
                      >
                        <Trash2 className="text-muted-foreground" />
                      </Button>
                    </div>
                  );
                })}
                <p className="mt-2 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                  Disconnecting a budget keeps it in Lunch Money.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Dialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoveTarget(null);
        }}
      >
        <div className="pr-7">
          <DialogTitle className="font-heading text-2xl font-semibold">
            Disconnect {removeTarget?.label}?
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm leading-6 text-muted-foreground">
            Your budget stays in Lunch Money. Bento Cash removes its access
            immediately. Reconnect within 90 days to restore your payroll data
            and settings. After that, Bento Cash deletes them permanently.
          </DialogDescription>
        </div>
        {removeError && (
          <Alert variant="destructive" className="mt-5 text-left">
            <AlertDescription>{removeError}</AlertDescription>
          </Alert>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => setRemoveTarget(null)}
            disabled={removing}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={confirmRemove}
            disabled={removing}
          >
            <Trash2 data-icon="inline-start" />
            {removing ? "Disconnecting…" : "Disconnect"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
