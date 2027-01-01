"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signUpAction, type AuthActionState } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { GoogleSignInButton } from "@/components/auth/google-signin-button";
import { BN } from "@/i18n/bn";

const initialState: AuthActionState = { status: "idle" };

export function SignUpForm({ googleEnabled }: { googleEnabled: boolean }) {
  const [state, formAction, isPending] = useActionState(
    signUpAction,
    initialState,
  );

  if (state.status === "success" && state.message) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-foreground"
        >
          {state.message}
        </div>
        <div className="flex flex-col gap-2">
          <Button asChild variant="outline" className="w-full">
            <Link href="/verify-email">{BN.auth.verifyTitle}</Link>
          </Button>
          <Button asChild variant="ghost" className="w-full">
            <Link href="/login">{BN.auth.loginLink}</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <form action={formAction} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="name">{BN.auth.nameLabel}</Label>
          <Input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            required
            minLength={2}
            placeholder={BN.auth.namePlaceholder}
          />
        </div>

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
          <Label htmlFor="password">{BN.auth.passwordLabel}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            placeholder={BN.auth.passwordPlaceholder}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">{BN.auth.confirmPasswordLabel}</Label>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            placeholder={BN.auth.confirmPasswordPlaceholder}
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
          {isPending ? BN.app.loading : BN.auth.signupButton}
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
        {BN.auth.haveAccountPrompt}{" "}
        <Link
          href="/login"
          className="font-semibold text-primary hover:underline"
        >
          {BN.auth.loginLink}
        </Link>
      </p>
    </div>
  );
}
