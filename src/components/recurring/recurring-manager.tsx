"use client";

import { useActionState, useState, useTransition } from "react";
import { Check, Pause, Play, SkipForward } from "lucide-react";
import {
  createRecurringRuleAction,
  processRecurringDueAction,
  toggleRecurringActiveAction,
} from "@/actions/recurring";
import type { ActionResult } from "@/actions/accounts";
import type { RecurringRuleView } from "@/dal/recurring";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney, type DigitStyle } from "@/domain/format";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

function freqLabel(freq: RecurringRuleView["frequency"]): string {
  switch (freq) {
    case "daily":
      return BN.recurring.freqDaily;
    case "weekly":
      return BN.recurring.freqWeekly;
    case "monthly":
      return BN.recurring.freqMonthly;
    case "yearly":
      return BN.recurring.freqYearly;
  }
}

function DueItemRow({
  rule,
  digitStyle,
}: {
  rule: RecurringRuleView;
  digitStyle: DigitStyle;
}) {
  const [state, formAction, isPending] = useActionState(
    processRecurringDueAction,
    initialState,
  );
  const [amountInput, setAmountInput] = useState(
    (rule.amountMinor / 100).toFixed(2),
  );

  return (
    <form
      action={formAction}
      className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3.5"
    >
      <input type="hidden" name="ruleId" value={rule.id} />
      <input type="hidden" name="dueDate" value={rule.nextDueDate} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-foreground">{rule.title}</p>
          <p className="text-xs text-muted-foreground">
            {formatDhakaDate(rule.nextDueDate, digitStyle)} · {rule.accountName}
            {rule.categoryName ? ` · ${rule.categoryName}` : ""}
          </p>
        </div>

        <div className="w-36">
          <Input
            name="amount"
            type="text"
            inputMode="decimal"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            aria-label={BN.transactions.amountLabel}
          />
        </div>
      </div>

      {state.message ? (
        <p
          className={
            state.status === "error"
              ? "text-xs text-destructive"
              : "text-xs text-primary"
          }
        >
          {state.message}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          name="action"
          value="confirm"
          size="sm"
          disabled={isPending}
        >
          <Check className="h-4 w-4" />
          <span>{BN.recurring.confirmButton}</span>
        </Button>
        <Button
          type="submit"
          name="action"
          value="skip"
          variant="outline"
          size="sm"
          disabled={isPending}
        >
          <SkipForward className="h-4 w-4" />
          <span>{BN.recurring.skipButton}</span>
        </Button>
      </div>
    </form>
  );
}

export function RecurringManager({
  rules,
  accounts,
  categories,
  defaultDate,
  digitStyle,
}: {
  rules: RecurringRuleView[];
  accounts: Array<{ id: string; name: string; currency: string }>;
  categories: Array<{ id: string; name: string; kind: "income" | "expense" }>;
  defaultDate: string;
  digitStyle: DigitStyle;
}) {
  const [selectedType, setSelectedType] = useState<
    "expense" | "income" | "transfer"
  >("expense");
  const [createState, createAction, isCreating] = useActionState(
    createRecurringRuleAction,
    initialState,
  );
  const [isToggling, startToggle] = useTransition();

  const dueRules = rules.filter((r) => r.isDue);
  const filteredCats = categories.filter((c) => c.kind === selectedType);

  return (
    <div className="space-y-6">
      {/* Due Confirmation Queue */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {BN.recurring.dueSectionTitle}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {dueRules.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {BN.recurring.noDueItems}
            </p>
          ) : (
            dueRules.map((rule) => (
              <DueItemRow key={rule.id} rule={rule} digitStyle={digitStyle} />
            ))
          )}
        </CardContent>
      </Card>

      {/* All Rules */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {BN.recurring.rulesSectionTitle}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {rules.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {BN.recurring.emptyRules}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-foreground">{r.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {freqLabel(r.frequency)} · {r.accountName} ·{" "}
                      {BN.recurring.nextDueLabel}:{" "}
                      {formatDhakaDate(r.nextDueDate, digitStyle)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums">
                      {formatMoney(r.amountMinor, {
                        currency: r.currency,
                        digitStyle,
                      })}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={isToggling}
                      aria-label={
                        r.isActive
                          ? BN.recurring.pauseButton
                          : BN.recurring.resumeButton
                      }
                      onClick={() =>
                        startToggle(async () => {
                          await toggleRecurringActiveAction(r.id, !r.isActive);
                        })
                      }
                    >
                      {r.isActive ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4 text-primary" />
                      )}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Recurring Rule */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{BN.recurring.addTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createAction} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="rec-title">{BN.recurring.titleLabel}</Label>
                <Input
                  id="rec-title"
                  name="title"
                  required
                  placeholder={BN.recurring.titlePlaceholder}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rec-type">ধরন</Label>
                <select
                  id="rec-type"
                  name="type"
                  value={selectedType}
                  onChange={(e) =>
                    setSelectedType(
                      e.target.value as "expense" | "income" | "transfer",
                    )
                  }
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                >
                  <option value="expense">{BN.transactions.typeExpense}</option>
                  <option value="income">{BN.transactions.typeIncome}</option>
                  <option value="transfer">
                    {BN.transactions.typeTransfer}
                  </option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rec-amount">{BN.transactions.amountLabel}</Label>
                <Input
                  id="rec-amount"
                  name="amount"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="০.০০"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rec-freq">{BN.recurring.frequencyLabel}</Label>
                <select
                  id="rec-freq"
                  name="frequency"
                  defaultValue="monthly"
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                >
                  <option value="monthly">{BN.recurring.freqMonthly}</option>
                  <option value="weekly">{BN.recurring.freqWeekly}</option>
                  <option value="daily">{BN.recurring.freqDaily}</option>
                  <option value="yearly">{BN.recurring.freqYearly}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rec-acc">{BN.transactions.accountLabel}</Label>
                <select
                  id="rec-acc"
                  name="accountId"
                  required
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </div>

              {selectedType === "transfer" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="rec-to-acc">
                    {BN.transactions.toAccountLabel}
                  </Label>
                  <select
                    id="rec-to-acc"
                    name="toAccountId"
                    required
                    className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.currency})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="rec-cat">
                    {BN.transactions.categoryLabel}
                  </Label>
                  <select
                    id="rec-cat"
                    name="categoryId"
                    defaultValue=""
                    className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                  >
                    <option value="">{BN.transactions.categoryNone}</option>
                    {filteredCats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="rec-date">{BN.recurring.nextDueLabel}</Label>
                <Input
                  id="rec-date"
                  name="nextDueDate"
                  type="date"
                  defaultValue={defaultDate}
                  required
                />
              </div>
            </div>

            {createState.status === "error" && createState.message ? (
              <p role="alert" className="text-sm text-destructive">
                {createState.message}
              </p>
            ) : null}
            {createState.status === "success" && createState.message ? (
              <p role="status" className="text-sm text-primary">
                {createState.message}
              </p>
            ) : null}

            <Button type="submit" disabled={isCreating || accounts.length === 0}>
              {isCreating ? BN.app.loading : BN.app.save}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
