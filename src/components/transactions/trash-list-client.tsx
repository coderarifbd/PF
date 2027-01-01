"use client";

import { useState, useTransition } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import {
  permanentlyDeleteTransactionAction,
  restoreTransactionAction,
} from "@/actions/transactions";
import type { TransactionListItem } from "@/dal/transactions";
import { Button } from "@/components/ui/button";
import { formatMoney, type DigitStyle } from "@/domain/format";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export function TrashListClient({
  items,
  digitStyle,
}: {
  items: TransactionListItem[];
  digitStyle: DigitStyle;
}) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {message ? (
        <div
          role="status"
          className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm text-foreground"
        >
          {message}
        </div>
      ) : null}

      <div className="divide-y divide-border rounded-xl border border-border bg-card">
        {items.map((tx) => (
          <div
            key={tx.id}
            className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-foreground">
                {tx.categoryName ?? tx.note ?? tx.type}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDhakaDate(tx.dhakaDate, digitStyle)} · {tx.accountName}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
              <span className="font-bold text-foreground">
                {formatMoney(tx.signedAmountMinor, {
                  currency: tx.currency,
                  digitStyle,
                  showPlusSign: true,
                })}
              </span>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await restoreTransactionAction(tx.id);
                      setMessage(res.message ?? null);
                    })
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{BN.transactions.restoreButton}</span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isPending}
                  className="text-destructive hover:text-destructive"
                  onClick={() => {
                    if (
                      window.confirm(
                        "এই লেনদেনটি স্থায়ীভাবে মুছে ফেলতে চান? এটি আর ফেরানো যাবে না।",
                      )
                    ) {
                      startTransition(async () => {
                        const res = await permanentlyDeleteTransactionAction(
                          tx.id,
                        );
                        setMessage(res.message ?? null);
                      });
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{BN.transactions.permanentDeleteButton}</span>
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
