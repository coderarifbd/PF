"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import type { ActionResult } from "@/actions/accounts";
import { processRecurringDueAction } from "@/actions/recurring";
import type { DashboardUpcomingBill } from "@/dal/dashboard";
import { Button } from "@/components/ui/button";
import { formatMoney, type DigitStyle } from "@/domain/format";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";
import { cn } from "@/lib/utils";

const initialState: ActionResult = { status: "idle" };

const CONFIRM_LABEL = {
  expense: BN.recurring.paidButton,
  income: BN.recurring.receivedButton,
  transfer: BN.recurring.confirmButton,
} as const;

/**
 * One upcoming item. The row opens the recurring page; items due today or
 * earlier can be confirmed here. Later ones cannot, because confirming records
 * the transaction on its due date.
 */
export function UpcomingBillRow({
  bill,
  todayDhaka,
  digitStyle,
  masked,
}: {
  bill: DashboardUpcomingBill;
  todayDhaka: string;
  digitStyle: DigitStyle;
  masked: boolean;
}) {
  const [state, formAction, isPending] = useActionState(
    processRecurringDueAction,
    initialState,
  );
  const isDue = bill.nextDueDate <= todayDhaka;

  return (
    <li className="space-y-1">
      <div className="flex items-center gap-2">
        <Link
          href="/recurring"
          className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 rounded-lg hover:bg-muted/50"
        >
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{bill.title}</p>
            <p
              className={cn(
                "text-xs",
                bill.isOverdue
                  ? "font-medium text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {formatDhakaDate(bill.nextDueDate, digitStyle)}
              {bill.isOverdue ? ` (${BN.dashboard.overdueLabel})` : ""}
            </p>
          </div>
          <span className="shrink-0 font-semibold tabular-nums">
            {formatMoney(bill.amountMinor, {
              currency: bill.currency,
              digitStyle,
              masked,
            })}
          </span>
        </Link>
        {isDue ? (
          <form action={formAction}>
            <input type="hidden" name="ruleId" value={bill.id} />
            <input type="hidden" name="dueDate" value={bill.nextDueDate} />
            <input type="hidden" name="action" value="confirm" />
            <Button
              type="submit"
              size="sm"
              disabled={isPending}
              aria-label={`${bill.title}: ${CONFIRM_LABEL[bill.type]}`}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>{CONFIRM_LABEL[bill.type]}</span>
            </Button>
          </form>
        ) : null}
      </div>
      {state.status === "error" && state.message ? (
        <p role="alert" className="text-xs text-destructive">
          {state.message}
        </p>
      ) : null}
    </li>
  );
}
