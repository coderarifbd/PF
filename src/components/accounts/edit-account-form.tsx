"use client";

import { useActionState, useState } from "react";
import { updateAccountAction, type ActionResult } from "@/actions/accounts";
import type { AccountWithBalance } from "@/dal/accounts";
import type { AccountType } from "@/domain/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

const ACCOUNT_TYPES: AccountType[] = [
  "cash",
  "bank",
  "bkash",
  "nagad",
  "rocket",
  "payoneer",
  "binance",
  "savings",
  "credit_card",
];

export function EditAccountForm({ account }: { account: AccountWithBalance }) {
  const [selectedType, setSelectedType] = useState<AccountType>(account.type);
  const [state, formAction, isPending] = useActionState(
    updateAccountAction,
    initialState,
  );

  const openingDisplay = (
    Math.abs(account.openingBalanceMinor) / 100
  ).toFixed(2);
  const signedOpeningDisplay =
    account.type === "credit_card"
      ? openingDisplay
      : (account.openingBalanceMinor / 100).toFixed(2);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="accountId" value={account.id} />
      <input type="hidden" name="color" value={account.color} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-acc-name">{BN.accounts.nameLabel}</Label>
          <Input
            id="edit-acc-name"
            name="name"
            defaultValue={account.name}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-acc-type">{BN.accounts.typeLabel}</Label>
          <select
            id="edit-acc-type"
            name="type"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value as AccountType)}
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          >
            {ACCOUNT_TYPES.map((t) => (
              <option key={t} value={t}>
                {BN.accounts.types[t]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-acc-opening">
            {selectedType === "credit_card"
              ? BN.accounts.creditCardOpeningLabel
              : BN.accounts.openingBalanceLabel}
          </Label>
          <Input
            id="edit-acc-opening"
            name="openingBalance"
            type="text"
            inputMode="decimal"
            defaultValue={signedOpeningDisplay}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-acc-date">{BN.accounts.openingDateLabel}</Label>
          <Input
            id="edit-acc-date"
            name="openingDate"
            type="date"
            defaultValue={account.openingDate}
            required
          />
        </div>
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

      <Button type="submit" disabled={isPending}>
        {isPending ? BN.app.loading : BN.app.save}
      </Button>
    </form>
  );
}
