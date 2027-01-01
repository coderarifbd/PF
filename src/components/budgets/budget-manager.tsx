"use client";

import { useActionState, useState, useTransition } from "react";
import { Copy, Trash2 } from "lucide-react";
import {
  copyBudgetsAction,
  deleteBudgetAction,
  upsertBudgetAction,
} from "@/actions/budgets";
import type { ActionResult } from "@/actions/accounts";
import type { BudgetItemView, MonthlyBudgetsData } from "@/dal/budgets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  formatMoney,
  toBanglaDigits,
  type DigitStyle,
} from "@/domain/format";
import { BN } from "@/i18n/bn";
import { cn } from "@/lib/utils";

const initialState: ActionResult = { status: "idle" };

export function BudgetManager({
  data,
  expenseCategories,
  digitStyle,
}: {
  data: MonthlyBudgetsData;
  expenseCategories: Array<{ id: string; name: string }>;
  digitStyle: DigitStyle;
}) {
  const [state, formAction, isPending] = useActionState(
    upsertBudgetAction,
    initialState,
  );
  const [feedback, setFeedback] = useState<ActionResult | null>(null);
  const [isMutating, startTransition] = useTransition();

  const fmt = (minor: number) =>
    formatMoney(minor, { currency: data.mainCurrency, digitStyle });

  function renderBudgetCard(item: BudgetItemView, title: string) {
    const pctStr =
      digitStyle === "bn"
        ? `${toBanglaDigits(item.percentUsed)}%`
        : `${item.percentUsed}%`;

    return (
      <Card key={item.id}>
        <CardContent className="space-y-3 pt-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-semibold text-foreground">{title}</p>
              {item.warningLevel === "over100" ? (
                <p className="text-xs font-semibold text-destructive">
                  {BN.budgets.warn100}
                </p>
              ) : item.warningLevel === "warn80" ? (
                <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                  {BN.budgets.warn80}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tabular-nums">{pctStr}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isMutating}
                aria-label="মুছুন"
                onClick={() =>
                  startTransition(async () => {
                    const res = await deleteBudgetAction(item.id);
                    setFeedback(res);
                  })
                }
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                item.warningLevel === "over100"
                  ? "bg-rose-600"
                  : item.warningLevel === "warn80"
                    ? "bg-amber-500"
                    : "bg-primary",
              )}
              style={{ width: `${Math.min(100, item.percentUsed)}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
            <div>
              <p className="text-muted-foreground">{BN.budgets.spentLabel}</p>
              <p className="font-semibold text-foreground">
                {fmt(item.spentMinor)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">
                {BN.budgets.remainingLabel}
              </p>
              <p
                className={cn(
                  "font-semibold",
                  item.remainingMinor < 0
                    ? "text-destructive"
                    : "text-foreground",
                )}
              >
                {fmt(item.remainingMinor)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">
                {BN.budgets.safePerDayLabel}
              </p>
              <p className="font-semibold text-primary">
                {fmt(item.safePerDayMinor)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          মাস: <strong className="text-foreground">{data.month}</strong>
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isMutating}
          onClick={() =>
            startTransition(async () => {
              const res = await copyBudgetsAction(data.month);
              setFeedback(res);
            })
          }
        >
          <Copy className="h-4 w-4" />
          <span>{BN.budgets.copyLastMonth}</span>
        </Button>
      </div>

      {feedback?.message ? (
        <div
          role={feedback.status === "error" ? "alert" : "status"}
          className={cn(
            "rounded-lg border px-3.5 py-2.5 text-sm",
            feedback.status === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-primary/30 bg-primary/10 text-foreground",
          )}
        >
          {feedback.message}
        </div>
      ) : null}

      {/* Budget Cards */}
      {!data.overall && data.categoryBudgets.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {BN.budgets.emptyTitle}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.overall
            ? renderBudgetCard(data.overall, BN.budgets.overallLabel)
            : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {data.categoryBudgets.map((b) =>
              renderBudgetCard(b, b.categoryName ?? "ক্যাটাগরি"),
            )}
          </div>
        </div>
      )}

      {/* Set / Update Budget Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{BN.budgets.addTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="space-y-4">
            <input type="hidden" name="month" value={data.month} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="budget-cat">{BN.budgets.categoryLabel}</Label>
                <select
                  id="budget-cat"
                  name="categoryId"
                  defaultValue=""
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                >
                  <option value="">{BN.budgets.overallLabel}</option>
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="budget-limit">{BN.budgets.limitLabel}</Label>
                <Input
                  id="budget-limit"
                  name="limit"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="যেমন: ১৫০০০"
                />
              </div>
            </div>

            {state.status === "error" && state.message ? (
              <p role="alert" className="text-sm text-destructive">
                {state.message}
              </p>
            ) : null}
            {state.status === "success" && state.message ? (
              <p role="status" className="text-sm text-primary">
                {state.message}
              </p>
            ) : null}

            <Button type="submit" disabled={isPending}>
              {isPending ? BN.app.loading : BN.app.save}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
