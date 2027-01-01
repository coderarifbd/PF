"use client";

import { useActionState, useState, useTransition } from "react";
import { Check, Pause, Play, SkipForward } from "lucide-react";
import {
  createRecurringRuleAction,
  deleteRecurringRuleAction,
  processRecurringDueAction,
  toggleRecurringActiveAction,
  updateRecurringRuleAction,
} from "@/actions/recurring";
import type { ActionResult } from "@/actions/accounts";
import type { RecurringRuleView } from "@/dal/recurring";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RecordActions } from "@/components/ui/record-actions";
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

interface RuleFormOptions {
  accounts: Array<{ id: string; name: string; currency: string }>;
  categories: Array<{ id: string; name: string; kind: "income" | "expense" }>;
  defaultDate: string;
}

function RuleFields({
  idPrefix,
  accounts,
  categories,
  defaultDate,
  rule,
}: RuleFormOptions & { idPrefix: string; rule?: RecurringRuleView }) {
  const [selectedType, setSelectedType] = useState<
    "expense" | "income" | "transfer"
  >(rule?.type ?? "expense");

  // Archived accounts and categories are not in the lists, but the rule's own
  // ones must stay selected when editing.
  const accountOptions = [...accounts];
  const categoryOptions = categories.filter((c) => c.kind === selectedType);
  if (rule) {
    const keepAccount = (id: string | null, name: string | null) => {
      if (id && !accountOptions.some((a) => a.id === id)) {
        accountOptions.push({ id, name: name ?? "", currency: rule.currency });
      }
    };
    keepAccount(rule.accountId, rule.accountName);
    keepAccount(rule.toAccountId, rule.toAccountName);
    if (
      rule.categoryId &&
      rule.type !== "transfer" &&
      rule.type === selectedType &&
      !categoryOptions.some((c) => c.id === rule.categoryId)
    ) {
      categoryOptions.push({
        id: rule.categoryId,
        name: rule.categoryName ?? "",
        kind: rule.type,
      });
    }
  }

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-title`}>{BN.recurring.titleLabel}</Label>
        <Input
          id={`${idPrefix}-title`}
          name="title"
          defaultValue={rule?.title}
          required
          placeholder={BN.recurring.titlePlaceholder}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-type`}>ধরন</Label>
        <select
          id={`${idPrefix}-type`}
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
        <Label htmlFor={`${idPrefix}-amount`}>{BN.transactions.amountLabel}</Label>
        <Input
          id={`${idPrefix}-amount`}
          name="amount"
          defaultValue={rule ? (rule.amountMinor / 100).toFixed(2) : undefined}
          type="text"
          inputMode="decimal"
          required
          placeholder="০.০০"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-freq`}>{BN.recurring.frequencyLabel}</Label>
        <select
          id={`${idPrefix}-freq`}
          name="frequency"
          defaultValue={rule?.frequency ?? "monthly"}
          className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
        >
          <option value="monthly">{BN.recurring.freqMonthly}</option>
          <option value="weekly">{BN.recurring.freqWeekly}</option>
          <option value="daily">{BN.recurring.freqDaily}</option>
          <option value="yearly">{BN.recurring.freqYearly}</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-acc`}>{BN.transactions.accountLabel}</Label>
        <select
          id={`${idPrefix}-acc`}
          name="accountId"
          defaultValue={rule?.accountId}
          required
          className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
        >
          {accountOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
      </div>

      {selectedType === "transfer" ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-to-acc`}>
            {BN.transactions.toAccountLabel}
          </Label>
          <select
            id={`${idPrefix}-to-acc`}
            name="toAccountId"
            defaultValue={rule?.toAccountId ?? undefined}
            required
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
          >
            {accountOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-cat`}>
            {BN.transactions.categoryLabel}
          </Label>
          <select
            id={`${idPrefix}-cat`}
            name="categoryId"
            key={selectedType}
            defaultValue={rule?.type === selectedType ? (rule.categoryId ?? "") : ""}
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
          >
            <option value="">{BN.transactions.categoryNone}</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-date`}>{BN.recurring.nextDueLabel}</Label>
        <Input
          id={`${idPrefix}-date`}
          name="nextDueDate"
          type="date"
          defaultValue={rule?.nextDueDate ?? defaultDate}
          required
        />
      </div>
    </>
  );
}

export function RecurringManager({
  rules,
  accounts,
  categories,
  defaultDate,
  digitStyle,
}: RuleFormOptions & {
  rules: RecurringRuleView[];
  digitStyle: DigitStyle;
}) {
  const [createState, createAction, isCreating] = useActionState(
    createRecurringRuleAction,
    initialState,
  );
  const [isToggling, startToggle] = useTransition();

  const dueRules = rules.filter((r) => r.isDue);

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
              <DueItemRow
                key={`${rule.id}-${rule.nextDueDate}-${rule.amountMinor}`}
                rule={rule}
                digitStyle={digitStyle}
              />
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
                  <RecordActions
                    label={r.title}
                    onSave={updateRecurringRuleAction}
                    onDelete={() => deleteRecurringRuleAction(r.id)}
                    confirmDelete={BN.recurring.confirmDelete}
                  >
                    <input type="hidden" name="ruleId" value={r.id} />
                    <RuleFields
                      idPrefix={`rec-${r.id}`}
                      accounts={accounts}
                      categories={categories}
                      defaultDate={defaultDate}
                      rule={r}
                    />
                  </RecordActions>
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
              <RuleFields
                idPrefix="rec"
                accounts={accounts}
                categories={categories}
                defaultDate={defaultDate}
              />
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
