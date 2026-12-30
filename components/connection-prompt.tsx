"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { BentoCashMark } from "@/components/bento-cash-mark";
import { LunchMoneyButton } from "@/components/lunch-money-button";
import { signInWithPrimaryIdentityProvider } from "@/lib/auth-client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

export function ConnectionPrompt() {
  const { user, enterDemo } = useAuth();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setConnecting(true);
    setError(null);
    try {
      await signInWithPrimaryIdentityProvider();
    } catch {
      setError("Couldn't open Lunch Money. Please try again.");
      setConnecting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-115 px-3 pt-10 pb-14 text-center sm:px-4 sm:pt-16">
      <Card className="w-full py-8 sm:py-10">
        <CardContent className="flex flex-col gap-6 px-4 sm:px-9">
          <BentoCashMark />
          <div className="flex flex-col gap-2">
            <h1 className="font-heading text-4xl font-bold">
              Connect Lunch Money
            </h1>
            <p className="text-sm text-muted-foreground">
              Choose the budget you want to use in Bento Cash. Your categories
              and transactions will load automatically.
            </p>
            {user && (
              <p className="text-xs text-muted-foreground">
                Signed in as {user.email}
              </p>
            )}
          </div>

          <LunchMoneyButton
            label="Connect with"
            loading={connecting}
            onClick={connect}
          />
          {error && (
            <Alert variant="destructive" className="text-left">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="border-t border-border pt-3">
            <button
              type="button"
              className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              onClick={enterDemo}
            >
              Explore with demo data
              <ArrowRight className="size-4" />
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
