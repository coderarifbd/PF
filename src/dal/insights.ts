import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import {
  budgets,
  categories,
  loans,
  people,
  recurringOccurrences,
  recurringRules,
  transactions,
} from "@/db/schema";
import {
  addDays,
  budgetPercent,
  crossedBudgetStep,
  daysBetween,
  findUnusualSpending,
  forecastMonthEnd,
  REMIND_DAYS_BEFORE,
  summarizeWeek,
  type MonthForecast,
  type Reminder,
  type UnusualSpending,
  type WeeklySummary,
} from "@/domain/insights";
import { getDhakaDateString } from "@/domain/timezone";
import { withUserDb, type AuthenticatedUser } from "./context";
import { convertCurrencyToMain, resolveCurrentPeriod } from "./dashboard";
import { advanceDueDate } from "./recurring";
import { getOrCreateUserSettings } from "./settings";

export interface InsightsData {
  reminders: Reminder[];
  week: WeeklySummary | null;
  unusual: UnusualSpending[];
  forecast: MonthForecast | null;
}

/** Longest look-back any insight needs: this week plus eight before it. */
const HISTORY_DAYS = 63;

export async function getInsights(
  user?: AuthenticatedUser,
): Promise<InsightsData> {
  const userSettings = await getOrCreateUserSettings(user);
  const { mainCurrency, defaultUsdRateMicros } = userSettings;
  const today = getDhakaDateString();
  const remindUntil = addDays(today, REMIND_DAYS_BEFORE);
  const period = resolveCurrentPeriod(today, userSettings.monthStartDay);
  const recentSince = new Date(Date.now() - 86_400_000);

  return withUserDb(async (tx, userId) => {
    const expenseRows = await tx
      .select({
        dhakaDate: transactions.dhakaDate,
        baseAmountMinor: transactions.baseAmountMinor,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        createdAt: transactions.createdAt,
        isRecurring: sql<boolean>`EXISTS (SELECT 1 FROM ${recurringOccurrences} WHERE ${recurringOccurrences.userId} = ${transactions.userId} AND ${recurringOccurrences.transactionId} = ${transactions.id})`,
      })
      .from(transactions)
      .leftJoin(
        categories,
        and(
          eq(categories.userId, transactions.userId),
          eq(categories.id, transactions.categoryId),
        ),
      )
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.type, "expense"),
          isNull(transactions.deletedAt),
          gte(transactions.dhakaDate, addDays(today, 1 - HISTORY_DAYS)),
          lte(transactions.dhakaDate, period.endDate),
        ),
      );

    const [first] = await tx
      .select({ date: sql<string | null>`MIN(${transactions.dhakaDate})::text` })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.type, "expense"),
          isNull(transactions.deletedAt),
        ),
      );

    const ruleRows = await tx
      .select()
      .from(recurringRules)
      .where(
        and(
          eq(recurringRules.userId, userId),
          eq(recurringRules.isActive, true),
          lte(
            recurringRules.nextDueDate,
            remindUntil > period.endDate ? remindUntil : period.endDate,
          ),
        ),
      );

    const loanRows = await tx
      .select({
        loan: loans,
        personName: people.name,
        repaid: sql<string>`COALESCE((SELECT SUM(ABS(${transactions.signedAmountMinor})) FROM ${transactions} WHERE ${transactions.userId} = ${loans.userId} AND ${transactions.loanId} = ${loans.id} AND ${transactions.deletedAt} IS NULL AND ${inArray(transactions.type, ["loan_repayment_in", "loan_repayment_out"])}), 0)`,
      })
      .from(loans)
      .innerJoin(
        people,
        and(eq(people.userId, loans.userId), eq(people.id, loans.personId)),
      )
      .where(and(eq(loans.userId, userId), lte(loans.dueDate, remindUntil)));

    const budgetRows = await tx
      .select({ budget: budgets, categoryName: categories.name })
      .from(budgets)
      .leftJoin(
        categories,
        and(
          eq(categories.userId, budgets.userId),
          eq(categories.id, budgets.categoryId),
        ),
      )
      .where(and(eq(budgets.userId, userId), eq(budgets.month, period.month)));

    const reminders: Reminder[] = [];
    let upcomingBillsMinor = 0;
    let upcomingIncomeMinor = 0;

    for (const rule of ruleRows) {
      if (rule.nextDueDate <= remindUntil) {
        reminders.push({
          kind: rule.type === "expense" ? "bill" : rule.type,
          id: rule.id,
          title: rule.title,
          amountMinor: rule.amountMinor,
          currency: rule.currency,
          dueDate: rule.nextDueDate,
          daysUntil: daysBetween(today, rule.nextDueDate),
          href: "/recurring",
        });
      }

      if (rule.type === "transfer") continue;
      const amount = convertCurrencyToMain(
        rule.amountMinor,
        rule.currency,
        mainCurrency,
        defaultUsdRateMicros,
      );
      for (
        let due = rule.nextDueDate;
        due <= period.endDate;
        due = advanceDueDate(due, rule.frequency, rule.dayOfMonth)
      ) {
        if (rule.type === "expense") upcomingBillsMinor += amount;
        else upcomingIncomeMinor += amount;
      }
    }

    for (const { loan, personName, repaid } of loanRows) {
      const remaining = loan.principalMinor - Number(repaid);
      if (remaining <= 0 || !loan.dueDate) continue;
      reminders.push({
        kind: loan.direction,
        id: loan.id,
        title: personName,
        amountMinor: remaining,
        currency: loan.currency,
        dueDate: loan.dueDate,
        daysUntil: daysBetween(today, loan.dueDate),
        href: `/loans/${loan.personId}`,
      });
    }

    const dueOf = (r: Reminder) => (r.kind === "budget" ? "" : r.dueDate);
    reminders.sort((a, b) => dueOf(a).localeCompare(dueOf(b)));

    for (const { budget, categoryName } of budgetRows) {
      const counted = expenseRows.filter(
        (e) =>
          e.dhakaDate >= period.startDate &&
          (budget.categoryId === null || e.categoryId === budget.categoryId),
      );
      const total = (rows: typeof counted) =>
        rows.reduce((s, e) => s + Math.abs(e.baseAmountMinor), 0);
      const spent = total(counted);
      const percentUsed = budgetPercent(spent, budget.limitMinor);
      if (percentUsed < 80) continue;
      reminders.push({
        kind: "budget",
        id: budget.id,
        title: categoryName,
        percentUsed,
        crossedRecently: crossedBudgetStep(
          spent,
          total(counted.filter((e) => e.createdAt >= recentSince)),
          budget.limitMinor,
        ),
        href: "/budgets",
      });
    }

    const entries = expenseRows.map((e) => ({
      ...e,
      amountMinor: Math.abs(e.baseAmountMinor),
    }));

    return {
      reminders,
      week: summarizeWeek(entries, today),
      unusual: findUnusualSpending(entries, today, mainCurrency),
      forecast: forecastMonthEnd({
        entries,
        firstEntryDate: first?.date ?? null,
        today,
        periodStart: period.startDate,
        periodEnd: period.endDate,
        upcomingBillsMinor,
        upcomingIncomeMinor,
      }),
    };
  }, user);
}
