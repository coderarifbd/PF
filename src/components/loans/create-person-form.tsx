"use client";

import { useActionState } from "react";
import { createPersonAction } from "@/actions/loans";
import type { ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

export function CreatePersonForm() {
  const [state, formAction, isPending] = useActionState(
    createPersonAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="person-name">{BN.loans.personNameLabel}</Label>
          <Input
            id="person-name"
            name="name"
            required
            placeholder={BN.loans.personNamePlaceholder}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="person-phone">{BN.loans.personPhoneLabel}</Label>
          <Input
            id="person-phone"
            name="phone"
            type="tel"
            placeholder="01XXXXXXXXX"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="person-note">{BN.loans.personNoteLabel}</Label>
          <Input id="person-note" name="note" type="text" />
        </div>
      </div>

      {state.status === "error" && state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      {state.status === "success" && state.message ? (
        <p role="status" className="text-sm text-primary">
          {state.message}
        </p>
      ) : null}

      <Button type="submit" disabled={isPending}>
        {isPending ? BN.app.loading : BN.app.save}
      </Button>
    </form>
  );
}
