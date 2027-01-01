"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Copy, Pencil, RotateCcw, Trash2 } from "lucide-react";
import {
  restoreTransactionAction,
  softDeleteTransactionAction,
} from "@/actions/transactions";
import type { TransactionListItem } from "@/dal/transactions";
import { Button } from "@/components/ui/button";
import { formatMoney, type DigitStyle } from "@/domain/format";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";
import { cn } from "@/lib/utils";

function getTypeLabel(type: TransactionListItem["type"]): string {
  switch (type) {
    case "income":
      return BN.transactions.typeIncome;
    case "expense":
      return BN.transactions.typeExpense;
    case "transfer_in":
    case "transfer_out":
      return BN.transactions.typeTransfer;
    case "adjustment":
      return BN.transactions.typeAdjustment;
    default:
      return BN.transactions.typeLoan;
  }
}

export function TransactionListClient({
  items,
  digitStyle,
}: {
  items: TransactionListItem[];
  digitStyle: DigitStyle;
}) {
  const [isPending, startTransition] = useTransition();
  const [undoTxId, setUndoTxId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  function handleDelete(id: string) {
    startTransition(async () => {
      const res = await softDeleteTransactionAction(id);
      if (res.status === "success") {
        setUndoTxId(id);
        setBannerMsg(res.message ?? BN.transactions.deletedSuccess);
      }
    });
  }

  function handleUndo() {
    if (!undoTxId) return;
    const idToRestore = undoTxId;
    startTransition(async () => {
      const res = await restoreTransactionAction(idToRestore);
      if (res.status === "success") {
        setUndoTxId(null);
        setBannerMsg(res.message ?? BN.transactions.restoredSuccess);
      }
    });
  }

  return (
    <div className="space-y-3">
      {bannerMsg ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm text-foreground"
        >
          <span>{bannerMsg}</span>
          {undoTxId ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={handleUndo}
              className="gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{BN.transactions.undoButton}</span>
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="divide-y divide-border rounded-xl border border-border bg-card">
        {items.map((tx) => {
          const isIncome = tx.type === "income";
          const isExpense = tx.type === "expense";
          const canEdit = isIncome || isExpense;

          return (
            <div
              key={tx.id}
              className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 text-xs font-semibold",
                      isIncome
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : isExpense
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                          : "bg-muted text-muted-foreground",
                    )}
                  >
                    {getTypeLabel(tx.type)}
                  </span>
                  <span className="font-semibold text-foreground">
                    {tx.categoryName ?? tx.note ?? getTypeLabel(tx.type)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span>{formatDhakaDate(tx.dhakaDate, digitStyle)}</span>
                  <span>·</span>
                  <span>{tx.accountName}</span>
                  {tx.note && tx.categoryName ? (
                    <>
                      <span>·</span>
                      <span className="truncate max-w-[220px]">{tx.note}</span>
                    </>
                  ) : null}
                </div>

                {tx.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {tx.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <p
                  className={cn(
                    "text-base font-bold tabular-nums",
                    isIncome
                      ? "text-emerald-700 dark:text-emerald-400"
                      : isExpense
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-foreground",
                  )}
                >
                  {formatMoney(tx.signedAmountMinor, {
                    currency: tx.currency,
                    digitStyle,
                    showPlusSign: true,
                  })}
                </p>

                <div className="flex items-center gap-1">
                  {canEdit ? (
                    <>
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        aria-label={BN.transactions.editButton}
                        title={BN.transactions.editButton}
                      >
                        <Link href={`/transactions/${tx.id}/edit`}>
                          <Pencil className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        aria-label={BN.transactions.duplicateButton}
                        title={BN.transactions.duplicateButton}
                      >
                        <Link href={`/transactions/new?duplicate=${tx.id}`}>
                          <Copy className="h-4 w-4" />
                        </Link>
                      </Button>
                    </>
                  ) : null}

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={isPending}
                    aria-label={BN.transactions.deleteButton}
                    title={BN.transactions.deleteButton}
                    onClick={() => handleDelete(tx.id)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
