"use client";

import { useActionState } from "react";
import {
  createSavingsGoalAction,
  deleteSavingsGoalAction,
  updateGoalAllocationAction,
  updateSavingsGoalAction,
} from "@/actions/goals";
import type { ActionResult } from "@/actions/accounts";
import type { SavingsGoalView } from "@/dal/goals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RecordActions } from "@/components/ui/record-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  formatMoney,
  toBanglaDigits,
  type DigitStyle,
} from "@/domain/format";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

interface AccountOption {
  id: string;
  name: string;
  currency: string;
}

function GoalFields({
  idPrefix,
  accounts,
  goal,
}: {
  idPrefix: string;
  accounts: AccountOption[];
  goal?: SavingsGoalView;
}) {
  // An archived account is not in the list but must stay selected when editing.
  const options =
    goal && !accounts.some((a) => a.id === goal.accountId)
      ? [
          { id: goal.accountId, name: goal.accountName, currency: goal.currency },
          ...accounts,
        ]
      : accounts;

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-name`}>{BN.goals.nameLabel}</Label>
        <Input
          id={`${idPrefix}-name`}
          name="name"
          required
          defaultValue={goal?.name}
          placeholder={BN.goals.namePlaceholder}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-acc`}>{BN.goals.accountLabel}</Label>
        <select
          id={`${idPrefix}-acc`}
          name="accountId"
          required
          defaultValue={goal?.accountId}
          className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
        >
          {options.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-target`}>
          {BN.goals.targetAmountLabel}
        </Label>
        <Input
          id={`${idPrefix}-target`}
          name="target"
          type="text"
          inputMode="decimal"
          required
          defaultValue={goal ? (goal.targetMinor / 100).toFixed(2) : undefined}
          placeholder="যেমন: ১০০০০০"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-date`}>{BN.goals.targetDateLabel}</Label>
        <Input
          id={`${idPrefix}-date`}
          name="targetDate"
          type="date"
          defaultValue={goal?.targetDate ?? undefined}
        />
      </div>
    </>
  );
}

function GoalCard({
  goal,
  accounts,
  digitStyle,
}: {
  goal: SavingsGoalView;
  accounts: AccountOption[];
  digitStyle: DigitStyle;
}) {
  const [state, formAction, isPending] = useActionState(
    updateGoalAllocationAction,
    initialState,
  );
  const fmt = (minor: number) =>
    formatMoney(minor, { currency: goal.currency, digitStyle });
  const pctStr =
    digitStyle === "bn"
      ? `${toBanglaDigits(goal.percentComplete)}%`
      : `${goal.percentComplete}%`;

  return (
    <Card>
      <CardContent className="space-y-4 pt-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-semibold text-foreground">{goal.name}</p>
            <p className="text-xs text-muted-foreground">
              {goal.accountName}
              {goal.targetDate
                ? ` · লক্ষ্য তারিখ: ${formatDhakaDate(goal.targetDate, digitStyle)}`
                : ""}
            </p>
          </div>
          <span className="text-base font-bold text-primary tabular-nums">
            {pctStr}
          </span>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${goal.percentComplete}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div>
            <p className="text-muted-foreground">{BN.goals.allocatedLabel}</p>
            <p className="font-semibold text-foreground">
              {fmt(goal.allocatedMinor)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">
              {BN.goals.targetAmountLabel}
            </p>
            <p className="font-semibold text-foreground">
              {fmt(goal.targetMinor)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">
              {goal.monthlyNeededMinor !== null
                ? BN.goals.monthlyNeededLabel
                : BN.goals.remainingLabel}
            </p>
            <p className="font-semibold text-primary">
              {fmt(goal.monthlyNeededMinor ?? goal.remainingMinor)}
            </p>
          </div>
        </div>

        <form action={formAction} className="space-y-2 border-t border-border pt-3">
          <input type="hidden" name="goalId" value={goal.id} />
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[160px] flex-1 space-y-1">
              <Label htmlFor={`alloc-${goal.id}`} className="text-xs">
                {BN.goals.updateAllocationLabel} ({BN.goals.accountAvailableLabel}:{" "}
                {fmt(goal.accountUnallocatedMinor + goal.allocatedMinor)})
              </Label>
              <Input
                id={`alloc-${goal.id}`}
                name="allocated"
                type="text"
                inputMode="decimal"
                defaultValue={(goal.allocatedMinor / 100).toFixed(2)}
                required
              />
            </div>
            <Button type="submit" size="sm" disabled={isPending}>
              {isPending ? BN.app.loading : BN.app.save}
            </Button>
          </div>
          {state.message ? (
            <p
              role={state.status === "error" ? "alert" : "status"}
              className={
                state.status === "error"
                  ? "text-xs text-destructive"
                  : "text-xs text-primary"
              }
            >
              {state.message}
            </p>
          ) : null}
        </form>

        <RecordActions
          label={goal.name}
          onSave={updateSavingsGoalAction}
          onDelete={() => deleteSavingsGoalAction(goal.id)}
          confirmDelete={BN.goals.confirmDelete}
        >
          <input type="hidden" name="goalId" value={goal.id} />
          <GoalFields
            idPrefix={`goal-${goal.id}`}
            accounts={accounts}
            goal={goal}
          />
        </RecordActions>
      </CardContent>
    </Card>
  );
}

export function GoalsManager({
  goals,
  accounts,
  digitStyle,
}: {
  goals: SavingsGoalView[];
  accounts: AccountOption[];
  digitStyle: DigitStyle;
}) {
  const [createState, createAction, isCreating] = useActionState(
    createSavingsGoalAction,
    initialState,
  );

  return (
    <div className="space-y-6">
      {goals.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {BN.goals.emptyTitle}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {goals.map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              accounts={accounts}
              digitStyle={digitStyle}
            />
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{BN.goals.addTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createAction} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <GoalFields idPrefix="goal" accounts={accounts} />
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
