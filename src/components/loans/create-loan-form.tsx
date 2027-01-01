"use client";

import { useActionState, useState } from "react";
import { createLoanAction } from "@/actions/loans";
import type { ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CurrencyCode } from "@/domain/format";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

export function CreateLoanForm({
  people,
  accounts,
  defaultDate,
  defaultPersonId,
}: {
  people: Array<{ id: string; name: string }>;
  accounts: Array<{ id: string; name: string; currency: CurrencyCode }>;
  defaultDate: string;
  defaultPersonId?: string;
}) {
  const [isOpeningDue, setIsOpeningDue] = useState(false);
  const [currency, setCurrency] = useState<CurrencyCode>("BDT");
  const [state, formAction, isPending] = useActionState(
    createLoanAction,
    initialState,
  );

  const matchingAccounts = accounts.filter((a) => a.currency === currency);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="loan-person">{BN.loans.personLabel}</Label>
          <select
            id="loan-person"
            name="personId"
            defaultValue={defaultPersonId ?? people[0]?.id ?? ""}
            required
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          >
            <option value="">{BN.loans.selectPerson}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="loan-direction">{BN.loans.directionLabel}</Label>
          <select
            id="loan-direction"
            name="direction"
            defaultValue="receivable"
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          >
            <option value="receivable">{BN.loans.directionReceivable}</option>
            <option value="payable">{BN.loans.directionPayable}</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="loan-amount">{BN.loans.amountLabel}</Label>
          <Input
            id="loan-amount"
            name="amount"
            type="text"
            inputMode="decimal"
            required
            placeholder="০.০০"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="loan-currency">{BN.accounts.currencyLabel}</Label>
          <select
            id="loan-currency"
            name="currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          >
            <option value="BDT">টাকা (BDT ৳)</option>
            <option value="USD">ডলার (USD $)</option>
          </select>
        </div>
      </div>

      <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3.5 py-2 text-sm">
        <input
          type="checkbox"
          name="isOpeningDue"
          checked={isOpeningDue}
          onChange={(e) => setIsOpeningDue(e.target.checked)}
          className="h-4 w-4 accent-primary"
        />
        <span>{BN.loans.openingDueLabel}</span>
      </label>

      <div className="grid gap-4 sm:grid-cols-3">
        {!isOpeningDue ? (
          <div className="space-y-1.5">
            <Label htmlFor="loan-account">{BN.loans.accountLabel}</Label>
            <select
              id="loan-account"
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
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="loan-date">{BN.loans.dateLabel}</Label>
          <Input
            id="loan-date"
            name="dhakaDate"
            type="date"
            defaultValue={defaultDate}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="loan-due">{BN.loans.dueDateLabel}</Label>
          <Input id="loan-due" name="dueDate" type="date" />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="loan-note">{BN.loans.noteLabel}</Label>
        <Input id="loan-note" name="note" type="text" />
      </div>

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
        disabled={isPending || (!isOpeningDue && matchingAccounts.length === 0)}
      >
        {isPending ? BN.app.loading : BN.app.save}
      </Button>
    </form>
  );
}
