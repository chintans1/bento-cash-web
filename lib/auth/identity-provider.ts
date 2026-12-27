/**
 * The product-facing identity provider contract.
 *
 * Lunch Money is the sole sign-in provider. The OAuth callback also connects
 * the selected budget to the Bento account.
 */
export const primaryIdentityProvider = {
  id: "lunch_money",
  name: "Lunch Money",
  explanation:
    "Choose a budget in Lunch Money. Your first sign-in creates your Bento Cash account.",
} as const;
