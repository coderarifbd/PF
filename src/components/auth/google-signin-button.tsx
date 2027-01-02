"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { BN } from "@/i18n/bn";

export function GoogleSignInButton({
  enabled,
  callbackURL = "/dashboard",
  label = BN.auth.googleButton,
}: {
  enabled: boolean;
  callbackURL?: string;
  label?: string;
}) {
  const [loading, setLoading] = useState(false);

  if (!enabled) {
    return null;
  }

  async function handleGoogleSignIn() {
    setLoading(true);
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL,
      });
    } catch {
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="w-full"
      disabled={loading}
      onClick={handleGoogleSignIn}
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.08.72-2.46 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.25 14.27a7.2 7.2 0 0 1 0-4.54V6.63H1.25a12 12 0 0 0 0 10.74l4-3.1z"
        />
        <path
          fill="#EA4335"
          d="M12 4.76c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.25 6.63l4 3.1C6.2 6.88 8.86 4.76 12 4.76z"
        />
      </svg>
      <span>{loading ? BN.app.loading : label}</span>
    </Button>
  );
}
