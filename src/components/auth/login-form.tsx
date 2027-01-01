"use client";

import { useActionState } from "react";
import Link from "next/link";
import { loginAction, type AuthActionState } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { GoogleSignInButton } from "@/components/auth/google-signin-button";
import { BN } from "@/i18n/bn";

const initialState: AuthActionState = { status: "idle" };

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const [state, formAction, isPending] = useActionState(
    loginAction,
    initialState,
  );

  return (
    <div className="space-y-5">
      <form action={formAction} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">{BN.auth.emailLabel}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder={BN.auth.emailPlaceholder}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">{BN.auth.passwordLabel}</Label>
            <Link
              href="/forgot-password"
              className="text-sm font-medium text-primary hover:underline"
            >
              {BN.auth.forgotLink}
            </Link>
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder={BN.auth.passwordPlaceholder}
          />
        </div>

        <TurnstileWidget />

        {state.status === "error" && state.message ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
          >
            {state.message}
          </div>
        ) : null}

        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? BN.app.loading : BN.auth.loginButton}
        </Button>
      </form>

      {googleEnabled ? (
        <>
          <div className="relative flex items-center py-1">
            <div className="grow border-t border-border" />
            <span className="mx-3 shrink text-xs text-muted-foreground">
              {BN.auth.orDivider}
            </span>
            <div className="grow border-t border-border" />
          </div>
          <GoogleSignInButton enabled={googleEnabled} />
        </>
      ) : null}

      <p className="text-center text-sm text-muted-foreground">
        {BN.auth.noAccountPrompt}{" "}
        <Link
          href="/signup"
          className="font-semibold text-primary hover:underline"
        >
          {BN.auth.createAccountLink}
        </Link>
      </p>
    </div>
  );
}
