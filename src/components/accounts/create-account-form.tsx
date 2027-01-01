"use client";

import { useActionState, useState } from "react";
import { createAccountAction, type ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BN } from "@/i18n/bn";
import type { AccountType } from "@/domain/money";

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

const COLOR_PRESETS = [
  "#0f766e",
  "#2563eb",
  "#e11d48",
  "#ea580c",
  "#7c3aed",
  "#15803d",
  "#475569",
];

export function CreateAccountForm({
  defaultDate,
  onSuccess,
}: {
  defaultDate: string;
  onSuccess?: () => void;
}) {
  const [selectedType, setSelectedType] = useState<AccountType>("cash");
  const [selectedColor, setSelectedColor] = useState("#0f766e");
  const [state, formAction, isPending] = useActionState(
    async (prev: ActionResult, fd: FormData) => {
      const res = await createAccountAction(prev, fd);
      if (res.status === "success" && onSuccess) {
        onSuccess();
      }
      return res;
    },
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="acc-name">{BN.accounts.nameLabel}</Label>
          <Input
            id="acc-name"
            name="name"
            required
            placeholder={BN.accounts.namePlaceholder}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="acc-type">{BN.accounts.typeLabel}</Label>
          <select
            id="acc-type"
            name="type"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value as AccountType)}
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {ACCOUNT_TYPES.map((t) => (
              <option key={t} value={t}>
                {BN.accounts.types[t]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="acc-currency">{BN.accounts.currencyLabel}</Label>
          <select
            id="acc-currency"
            name="currency"
            defaultValue={
              selectedType === "payoneer" || selectedType === "binance"
                ? "USD"
                : "BDT"
            }
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="BDT">টাকা (BDT ৳)</option>
            <option value="USD">ডলার (USD $)</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="acc-opening">
            {selectedType === "credit_card"
              ? BN.accounts.creditCardOpeningLabel
              : BN.accounts.openingBalanceLabel}
          </Label>
          <Input
            id="acc-opening"
            name="openingBalance"
            type="text"
            inputMode="decimal"
            defaultValue="0"
            placeholder="০.০০"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="acc-date">{BN.accounts.openingDateLabel}</Label>
          <Input
            id="acc-date"
            name="openingDate"
            type="date"
            defaultValue={defaultDate}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label>{BN.accounts.colorLabel}</Label>
          <input type="hidden" name="color" value={selectedColor} />
          <div className="flex flex-wrap gap-2 pt-1">
            {COLOR_PRESETS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`রঙ ${color}`}
                onClick={() => setSelectedColor(color)}
                className="h-9 w-9 rounded-full border-2 transition-transform"
                style={{
                  backgroundColor: color,
                  borderColor:
                    selectedColor === color ? "var(--foreground)" : "transparent",
                }}
              />
            ))}
          </div>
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

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? BN.app.loading : BN.app.save}
        </Button>
      </div>
    </form>
  );
}
