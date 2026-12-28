"use client";

import { createAuthClient } from "better-auth/react";
import { primaryIdentityProvider } from "@/lib/auth/identity-provider";

export const authClient = createAuthClient();

export async function signInWithPrimaryIdentityProvider(reconnectId?: string) {
  const path = reconnectId ? window.location.pathname : "/";
  const query = reconnectId
    ? "?" + new URLSearchParams({ reconnectId, returnTo: path })
    : "";
  const result = await authClient.signIn.social({
    provider: primaryIdentityProvider.id,
    callbackURL: "/api/oauth/lunch-money/complete" + query,
    errorCallbackURL: path,
  });
  if (result.error) throw new Error(result.error.message);
}
