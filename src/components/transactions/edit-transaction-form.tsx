"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import {
  updateTransactionAction,
  type TxActionResult,
} from "@/actions/transactions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CurrencyCode } from "@/domain/format";
import { RATE_SCALE } from "@/domain/money";
import { BN } from "@/i18n/bn";
import type {
  QuickAddAccountOption,
  QuickAddCategoryOption,
} from "./quick-add-form";

const initialState: TxActionResult = { status: "idle" };

export function EditTransactionForm({
  tx,
  accounts,
  categories,
  mainCurrency,
}: {
  tx: {
    id: string;
    type: "income" | "expense";
    accountId: string;
    categoryId: string | null;
    signedAmountMinor: number;
    exchangeRateMicros: number;
    dhakaDate: string;
    note: string | null;
    tagNames: string[];
  };
  accounts: QuickAddAccountOption[];
  categories: QuickAddCategoryOption[];
  mainCurrency: CurrencyCode;
}) {
  const router = useRouter();
  const [selectedAccountId, setSelectedAccountId] = useState(tx.accountId);
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);
  const isForeign =
    selectedAccount && selectedAccount.currency !== mainCurrency;

  const [state, formAction, isPending] = useActionState(
    async (prev: TxActionResult, fd: FormData) => {
      const res = await updateTransactionAction(prev, fd);
      if (res.status === "success") {
        router.push("/transactions");
        router.refresh();
      }
      return res;
    },
    initialState,
  );

  const kindCategories = categories.filter((c) => c.kind === tx.type);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="transactionId" value={tx.id} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-amount">{BN.transactions.amountLabel}</Label>
          <Input
            id="edit-amount"
            name="amount"
            type="text"
            inputMode="decimal"
            defaultValue={(Math.abs(tx.signedAmountMinor) / 100).toFixed(2)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-date">{BN.transactions.dateLabel}</Label>
          <Input
            id="edit-date"
            name="dhakaDate"
            type="date"
            defaultValue={tx.dhakaDate}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-account">{BN.transactions.accountLabel}</Label>
          <select
            id="edit-account"
            name="accountId"
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.currency})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-category">{BN.transactions.categoryLabel}</Label>
          <select
            id="edit-category"
            name="categoryId"
            defaultValue={tx.categoryId ?? ""}
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          >
            <option value="">{BN.transactions.categoryNone}</option>
            {kindCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parentId ? `↳ ${c.name}` : c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isForeign ? (
        <div className="space-y-1.5">
          <Label htmlFor="edit-rate">{BN.transactions.rateLabel}</Label>
          <Input
            id="edit-rate"
            name="exchangeRate"
            type="text"
            inputMode="decimal"
            defaultValue={(tx.exchangeRateMicros / RATE_SCALE).toFixed(2)}
            required
          />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-note">{BN.transactions.noteLabel}</Label>
          <Input
            id="edit-note"
            name="note"
            type="text"
            defaultValue={tx.note ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="edit-tags">{BN.transactions.tagsLabel}</Label>
          <Input
            id="edit-tags"
            name="tags"
            type="text"
            defaultValue={tx.tagNames.join(", ")}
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

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          {BN.app.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? BN.app.loading : BN.app.save}
        </Button>
      </div>
    </form>
  );
}
