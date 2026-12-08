"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { BentoCashMark } from "@/components/bento-cash-mark";
import { LunchMoneyButton } from "@/components/lunch-money-button";
import { signInWithPrimaryIdentityProvider } from "@/lib/auth-client";
import { primaryIdentityProvider } from "@/lib/auth/identity-provider";
import { useAuth } from "@/hooks/use-auth";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

export function AuthPrompt() {
  const { enterDemo } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startSignIn() {
    setLoading(true);
    setError(null);
    try {
      await signInWithPrimaryIdentityProvider();
    } catch {
      setError(
        `Couldn't start ${primaryIdentityProvider.name} sign-in. Please try again.`
      );
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-115 px-3 pt-10 pb-14 text-center sm:px-4 sm:pt-16">
      <Card className="w-full py-8 sm:py-10">
        <CardContent className="flex flex-col gap-6 px-4 sm:px-9">
          <BentoCashMark />
          <h1 className="font-heading text-4xl font-bold tracking-tight sm:text-5xl">
            Bento Cash
          </h1>

          <LunchMoneyButton
            label="Sign in with"
            loading={loading}
            onClick={startSignIn}
          />
          {error && (
            <Alert variant="destructive" className="text-left">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <p className="text-xs leading-5 text-muted-foreground">
            {primaryIdentityProvider.explanation}
          </p>

          <div className="border-t border-border pt-4">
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
