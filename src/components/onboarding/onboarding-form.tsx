"use client";

import { useActionState, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  completeOnboardingAction,
  skipOnboardingAction,
} from "@/actions/onboarding";
import type { ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BN } from "@/i18n/bn";
import type { AccountType } from "@/domain/money";
import type { CurrencyCode } from "@/domain/format";

interface DraftAccount {
  id: string;
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  openingBalanceRaw: string;
}

const initialActionState: ActionResult = { status: "idle" };

const ACCOUNT_TYPE_OPTIONS: Array<{ value: AccountType; label: string }> = [
  { value: "cash", label: BN.accounts.types.cash },
  { value: "bkash", label: BN.accounts.types.bkash },
  { value: "nagad", label: BN.accounts.types.nagad },
  { value: "rocket", label: BN.accounts.types.rocket },
  { value: "bank", label: BN.accounts.types.bank },
  { value: "savings", label: BN.accounts.types.savings },
  { value: "payoneer", label: BN.accounts.types.payoneer },
  { value: "binance", label: BN.accounts.types.binance },
  { value: "credit_card", label: BN.accounts.types.credit_card },
];

export function OnboardingForm() {
  const [state, formAction, isPending] = useActionState(
    completeOnboardingAction,
    initialActionState,
  );
  const [isSkipping, startSkip] = useTransition();

  const [accounts, setAccounts] = useState<DraftAccount[]>([
    {
      id: "1",
      name: "হাতের নগদ",
      type: "cash",
      currency: "BDT",
      openingBalanceRaw: "0",
    },
    {
      id: "2",
      name: "বিকাশ",
      type: "bkash",
      currency: "BDT",
      openingBalanceRaw: "0",
    },
  ]);

  function addRow() {
    setAccounts((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        name: "",
        type: "bank",
        currency: "BDT",
        openingBalanceRaw: "0",
      },
    ]);
  }

  function removeRow(id: string) {
    setAccounts((prev) => prev.filter((item) => item.id !== id));
  }

  function updateRow<K extends keyof DraftAccount>(
    id: string,
    key: K,
    value: DraftAccount[K],
  ) {
    setAccounts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [key]: value } : item)),
    );
  }

  return (
    <form action={formAction} className="space-y-6">
      <input
        type="hidden"
        name="accountsJson"
        value={JSON.stringify(
          accounts.map(({ name, type, currency, openingBalanceRaw }) => ({
            name,
            type,
            currency,
            openingBalanceRaw,
          })),
        )}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="mainCurrency">{BN.onboarding.mainCurrencyLabel}</Label>
          <select
            id="mainCurrency"
            name="mainCurrency"
            defaultValue="BDT"
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="BDT">টাকা (BDT ৳)</option>
            <option value="USD">ডলার (USD $)</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="usdRate">{BN.onboarding.usdRateLabel}</Label>
          <Input
            id="usdRate"
            name="usdRate"
            type="text"
            inputMode="decimal"
            defaultValue="120"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="digitStyle">{BN.onboarding.digitStyleLabel}</Label>
          <select
            id="digitStyle"
            name="digitStyle"
            defaultValue="bn"
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="bn">{BN.onboarding.digitBangla}</option>
            <option value="en">{BN.onboarding.digitEnglish}</option>
          </select>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            {BN.onboarding.initialAccountsTitle}
          </h3>
          <p className="text-sm text-muted-foreground">
            {BN.onboarding.initialAccountsHint}
          </p>
        </div>

        <div className="space-y-3">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-12 sm:items-end"
            >
              <div className="space-y-1 sm:col-span-4">
                <Label>{BN.accounts.nameLabel}</Label>
                <Input
                  value={acc.name}
                  onChange={(e) => updateRow(acc.id, "name", e.target.value)}
                  placeholder={BN.accounts.namePlaceholder}
                />
              </div>

              <div className="space-y-1 sm:col-span-3">
                <Label>{BN.accounts.typeLabel}</Label>
                <select
                  value={acc.type}
                  onChange={(e) =>
                    updateRow(acc.id, "type", e.target.value as AccountType)
                  }
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-2.5 text-sm text-foreground"
                >
                  {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label>{BN.accounts.currencyLabel}</Label>
                <select
                  value={acc.currency}
                  onChange={(e) =>
                    updateRow(
                      acc.id,
                      "currency",
                      e.target.value as CurrencyCode,
                    )
                  }
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-2.5 text-sm text-foreground"
                >
                  <option value="BDT">BDT</option>
                  <option value="USD">USD</option>
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label>
                  {acc.type === "credit_card"
                    ? BN.accounts.creditCardDue
                    : BN.accounts.openingBalanceLabel}
                </Label>
                <Input
                  inputMode="decimal"
                  value={acc.openingBalanceRaw}
                  onChange={(e) =>
                    updateRow(acc.id, "openingBalanceRaw", e.target.value)
                  }
                  placeholder="০"
                />
              </div>

              <div className="flex justify-end sm:col-span-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="অ্যাকাউন্ট সরান"
                  onClick={() => removeRow(acc.id)}
                >
                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addRow}
          className="gap-1.5"
        >
          <Plus className="h-4 w-4" />
          <span>{BN.onboarding.addAnotherAccount}</span>
        </Button>
      </div>

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {state.message}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          disabled={isSkipping || isPending}
          onClick={() => startSkip(() => skipOnboardingAction())}
        >
          {isSkipping ? BN.app.loading : BN.onboarding.skipButton}
        </Button>
        <Button type="submit" disabled={isPending || isSkipping}>
          {isPending ? BN.app.loading : BN.onboarding.completeButton}
        </Button>
      </div>
    </form>
  );
}
