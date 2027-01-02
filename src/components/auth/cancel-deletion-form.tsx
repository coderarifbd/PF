"use client";

import { useActionState } from "react";
import { cancelAccountDeletionAction } from "@/actions/settings";
import type { ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

export function CancelDeletionForm() {
  const [state, formAction, isPending] = useActionState(
    cancelAccountDeletionAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-3">
      {state.status === "error" && state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? BN.app.loading : BN.accountDeletion.cancelButton}
      </Button>
    </form>
  );
}
