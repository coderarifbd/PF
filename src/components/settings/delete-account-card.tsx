"use client";

import { useActionState } from "react";
import { Trash2 } from "lucide-react";
import { scheduleAccountDeletionAction } from "@/actions/settings";
import type { ActionResult } from "@/actions/accounts";
import { GoogleSignInButton } from "@/components/auth/google-signin-button";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DeletionCheck } from "@/dal/account-deletion";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

export function DeleteAccountCard({
  email,
  check,
}: {
  email: string;
  check: DeletionCheck;
}) {
  const [state, formAction, isPending] = useActionState(
    scheduleAccountDeletionAction,
    initialState,
  );

  return (
    <Card id="delete-account" className="scroll-mt-20 border-destructive/40">
      <CardHeader>
        <CardTitle className="text-lg text-destructive">
          {BN.accountDeletion.title}
        </CardTitle>
        <CardDescription>{BN.accountDeletion.warning}</CardDescription>
        <p className="break-all text-sm font-medium">{email}</p>
      </CardHeader>
      <CardContent>
        {check === "google" ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {BN.accountDeletion.googleNeeded}
            </p>
            <GoogleSignInButton
              enabled
              callbackURL="/settings#delete-account"
              label={BN.accountDeletion.googleButton}
            />
          </div>
        ) : (
          <form action={formAction} className="space-y-3">
            {check === "password" ? (
              <div className="space-y-1.5">
                <Label htmlFor="del-password">
                  {BN.accountDeletion.passwordLabel}
                </Label>
                <Input
                  id="del-password"
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </div>
            ) : (
              <p className="text-sm text-primary">
                {BN.accountDeletion.googleConfirmed}
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="del-confirm">
                {BN.accountDeletion.phraseLabel}
              </Label>
              <Input
                id="del-confirm"
                name="confirmPhrase"
                placeholder="DELETE"
                autoComplete="off"
                required
              />
            </div>
            {state.status === "error" && state.message ? (
              <p role="alert" className="text-sm text-destructive">
                {state.message}
              </p>
            ) : null}
            <Button type="submit" variant="destructive" disabled={isPending}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{BN.accountDeletion.submit}</span>
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
