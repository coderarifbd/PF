"use client";

import { useActionState, useEffect, useState } from "react";
import {
  resendVerificationAction,
  type AuthActionState,
} from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BN } from "@/i18n/bn";
import { toBanglaDigits } from "@/domain/format";
import { USER_LIMITS } from "@/domain/limits";

const initialState: AuthActionState = { status: "idle" };

export function ResendVerificationForm({
  defaultEmail = "",
}: {
  defaultEmail?: string;
}) {
  const [state, formAction, isPending] = useActionState(
    resendVerificationAction,
    initialState,
  );
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (state.status === "success") {
      setCooldown(USER_LIMITS.verificationResendCooldownSeconds);
    }
  }, [state]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="email">{BN.auth.emailLabel}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={defaultEmail}
          required
          placeholder={BN.auth.emailPlaceholder}
        />
      </div>

      {state.status === "success" && state.message ? (
        <div
          role="status"
          className="rounded-lg border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-sm text-foreground"
        >
          {state.message}
        </div>
      ) : null}

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {state.message}
        </div>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        disabled={isPending || cooldown > 0}
      >
        {isPending
          ? BN.app.loading
          : cooldown > 0
            ? BN.auth.resendCooldown(toBanglaDigits(cooldown))
            : BN.auth.resendVerifyButton}
      </Button>
    </form>
  );
}
