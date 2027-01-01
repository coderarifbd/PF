"use client";

import { useActionState } from "react";
import { recordRepaymentAction } from "@/actions/loans";
import type { ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatMoney,
  type CurrencyCode,
  type DigitStyle,
} from "@/domain/format";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

export function RepaymentForm({
  loanId,
  personId,
  currency,
  remainingMinor,
  accounts,
  defaultDate,
  digitStyle,
}: {
  loanId: string;
  personId: string;
  currency: CurrencyCode;
  remainingMinor: number;
  accounts: Array<{ id: string; name: string; currency: CurrencyCode }>;
  defaultDate: string;
  digitStyle: DigitStyle;
}) {
  const [state, formAction, isPending] = useActionState(
    recordRepaymentAction,
    initialState,
  );

  const matchingAccounts = accounts.filter((a) => a.currency === currency);

  return (
    <form
      action={formAction}
      className="mt-3 space-y-3 rounded-lg border border-border bg-muted/30 p-3.5"
    >
      <input type="hidden" name="loanId" value={loanId} />
      <input type="hidden" name="personId" value={personId} />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">
          {BN.loans.repayTitle}
        </span>
        <span>
          সর্বোচ্চ মূলধন:{" "}
          <strong className="text-foreground">
            {formatMoney(remainingMinor, { currency, digitStyle })}
          </strong>
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`repay-principal-${loanId}`}>
            {BN.loans.repayPrincipalLabel}
          </Label>
          <Input
            id={`repay-principal-${loanId}`}
            name="principal"
            type="text"
            inputMode="decimal"
            defaultValue={(remainingMinor / 100).toFixed(2)}
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`repay-account-${loanId}`}>
            {BN.loans.accountLabel}
          </Label>
          <select
            id={`repay-account-${loanId}`}
            name="accountId"
            required
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
          >
            {matchingAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`repay-interest-${loanId}`}>
            {BN.loans.repayInterestLabel}
          </Label>
          <Input
            id={`repay-interest-${loanId}`}
            name="interest"
            type="text"
            inputMode="decimal"
            placeholder="০"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`repay-date-${loanId}`}>{BN.loans.dateLabel}</Label>
          <Input
            id={`repay-date-${loanId}`}
            name="dhakaDate"
            type="date"
            defaultValue={defaultDate}
            required
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor={`repay-note-${loanId}`}>{BN.loans.noteLabel}</Label>
        <Input id={`repay-note-${loanId}`} name="note" type="text" />
      </div>

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {state.message}
        </div>
      ) : null}

      {state.status === "success" && state.message ? (
        <div
          role="status"
          className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground"
        >
          {state.message}
        </div>
      ) : null}

      <Button
        type="submit"
        size="sm"
        disabled={isPending || matchingAccounts.length === 0}
      >
        {isPending ? BN.app.loading : BN.loans.repayConfirm}
      </Button>
    </form>
  );
}
