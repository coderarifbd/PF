"use client";

import { useActionState, useState } from "react";
import { reconcileAccountAction, type ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatMoney,
  parseMoneyInputToMinor,
  type CurrencyCode,
  type DigitStyle,
} from "@/domain/format";
import { calculateReconciliationAdjustment, type AccountType } from "@/domain/money";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

export function ReconcileForm({
  accountId,
  accountType,
  currency,
  currentBalanceMinor,
  digitStyle,
}: {
  accountId: string;
  accountType: AccountType;
  currency: CurrencyCode;
  currentBalanceMinor: number;
  digitStyle: DigitStyle;
}) {
  const [realInput, setRealInput] = useState("");
  const [state, formAction, isPending] = useActionState(
    reconcileAccountAction,
    initialState,
  );

  const parsedInput = parseMoneyInputToMinor(realInput);
  const targetRealMinor =
    parsedInput === null
      ? null
      : accountType === "credit_card"
        ? -Math.abs(parsedInput)
        : parsedInput;

  const diffMinor =
    targetRealMinor === null
      ? null
      : calculateReconciliationAdjustment(currentBalanceMinor, targetRealMinor);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="accountId" value={accountId} />
      <input type="hidden" name="accountType" value={accountType} />

      <div className="rounded-lg bg-muted/50 px-3.5 py-2.5 text-sm">
        <span className="text-muted-foreground">
          {BN.accounts.appBalanceLabel}:{" "}
        </span>
        <strong className="font-semibold text-foreground">
          {formatMoney(
            accountType === "credit_card"
              ? Math.abs(currentBalanceMinor)
              : currentBalanceMinor,
            { currency, digitStyle },
          )}
          {accountType === "credit_card" ? ` (${BN.accounts.creditCardDue})` : ""}
        </strong>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="realBalance">
            {accountType === "credit_card"
              ? BN.accounts.realCreditDueLabel
              : BN.accounts.realBalanceLabel}
          </Label>
          <Input
            id="realBalance"
            name="realBalance"
            type="text"
            inputMode="decimal"
            value={realInput}
            onChange={(e) => setRealInput(e.target.value)}
            placeholder="যেমন: ১২৫০০"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reconcileNote">{BN.accounts.reconcileNoteLabel}</Label>
          <Input
            id="reconcileNote"
            name="note"
            type="text"
            placeholder={BN.accounts.reconcileNotePlaceholder}
          />
        </div>
      </div>

      {diffMinor !== null ? (
        <div className="rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm">
          <span className="text-muted-foreground">
            {BN.accounts.differenceLabel}:{" "}
          </span>
          {diffMinor === 0 ? (
            <strong className="font-semibold text-primary">
              {BN.accounts.reconcileAlreadyMatched}
            </strong>
          ) : (
            <strong className="font-semibold text-foreground">
              {formatMoney(diffMinor, {
                currency,
                digitStyle,
                showPlusSign: true,
              })}
            </strong>
          )}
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

      {state.status === "success" && state.message ? (
        <div
          role="status"
          className="rounded-lg border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-sm text-foreground"
        >
          {state.message}
        </div>
      ) : null}

      <Button
        type="submit"
        disabled={isPending || diffMinor === null || diffMinor === 0}
      >
        {isPending ? BN.app.loading : BN.accounts.reconcileConfirm}
      </Button>
    </form>
  );
}
