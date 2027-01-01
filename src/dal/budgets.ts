import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { auditLog, budgets, categories, transactions } from "@/db/schema";
import type { CurrencyCode } from "@/domain/format";
import { getDhakaDateString, getDhakaMonthBounds } from "@/domain/timezone";
import { withUserDb, type AuthenticatedUser } from "./context";
import { getOrCreateUserSettings } from "./settings";

export interface BudgetItemView {
  id: string;
  month: string;
  categoryId: string | null;
  categoryName: string | null;
  limitMinor: number;
  spentMinor: number;
  remainingMinor: number;
  percentUsed: number;
  safePerDayMinor: number;
  warningLevel: "ok" | "warn80" | "over100";
}

export interface MonthlyBudgetsData {
  month: string;
  mainCurrency: CurrencyCode;
  daysLeftInPeriod: number;
  overall: BudgetItemView | null;
  categoryBudgets: BudgetItemView[];
}

function getPreviousYearMonth(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function computeDaysRemaining(todayIso: string, endIso: string): number {
  const t = new Date(`${todayIso}T00:00:00Z`).getTime();
  const e = new Date(`${endIso}T00:00:00Z`).getTime();
  const diffDays = Math.floor((e - t) / (24 * 60 * 60 * 1000)) + 1;
  return Math.max(1, diffDays);
}

export async function getMonthlyBudgets(
  month: string,
  user?: AuthenticatedUser,
): Promise<MonthlyBudgetsData> {
  const userSettings = await getOrCreateUserSettings(user);
  const [yStr, mStr] = month.split("-");
  const bounds = getDhakaMonthBounds(
    Number(yStr),
    Number(mStr),
    userSettings.monthStartDay,
  );
  const todayDhaka = getDhakaDateString();
  const daysLeftInPeriod = computeDaysRemaining(
    todayDhaka < bounds.startDate ? bounds.startDate : todayDhaka,
    bounds.endDate,
  );

  return withUserDb(async (tx, userId) => {
    const budgetRows = await tx
      .select({
        budget: budgets,
        categoryName: categories.name,
      })
      .from(budgets)
      .leftJoin(
        categories,
        and(
          eq(categories.userId, budgets.userId),
          eq(categories.id, budgets.categoryId),
        ),
      )
      .where(and(eq(budgets.userId, userId), eq(budgets.month, month)))
      .orderBy(asc(categories.name));

    const expenseRows = await tx
      .select({
        categoryId: transactions.categoryId,
        spentBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          isNull(transactions.deletedAt),
          eq(transactions.type, "expense"),
          gte(transactions.dhakaDate, bounds.startDate),
          lte(transactions.dhakaDate, bounds.endDate),
        ),
      )
      .groupBy(transactions.categoryId);

    let totalExpenseMinor = 0;
    const spentByCategory = new Map<string, number>();
    for (const row of expenseRows) {
      const val = Number(row.spentBase);
      totalExpenseMinor += val;
      if (row.categoryId) {
        spentByCategory.set(row.categoryId, val);
      }
    }

    function toView(
      row: (typeof budgetRows)[number],
      spentMinor: number,
    ): BudgetItemView {
      const limitMinor = row.budget.limitMinor;
      const remainingMinor = limitMinor - spentMinor;
      const percentUsed =
        limitMinor > 0 ? Math.round((spentMinor / limitMinor) * 100) : 0;
      const safePerDayMinor =
        remainingMinor > 0 ? Math.floor(remainingMinor / daysLeftInPeriod) : 0;
      const warningLevel =
        percentUsed >= 100 ? "over100" : percentUsed >= 80 ? "warn80" : "ok";

      return {
        id: row.budget.id,
        month: row.budget.month,
        categoryId: row.budget.categoryId,
        categoryName: row.categoryName,
        limitMinor,
        spentMinor,
        remainingMinor,
        percentUsed,
        safePerDayMinor,
        warningLevel,
      };
    }

    let overall: BudgetItemView | null = null;
    const categoryBudgets: BudgetItemView[] = [];

    for (const row of budgetRows) {
      if (row.budget.categoryId === null) {
        overall = toView(row, totalExpenseMinor);
      } else {
        categoryBudgets.push(
          toView(row, spentByCategory.get(row.budget.categoryId) ?? 0),
        );
      }
    }

    return {
      month,
      mainCurrency: userSettings.mainCurrency,
      daysLeftInPeriod,
      overall,
      categoryBudgets,
    };
  }, user);
}

export async function upsertBudget(
  input: { month: string; categoryId: string | null; limitMinor: number },
  user?: AuthenticatedUser,
): Promise<{ ok: boolean }> {
  if (!Number.isSafeInteger(input.limitMinor) || input.limitMinor <= 0) {
    throw new Error("Budget limit must be a positive integer.");
  }

  return withUserDb(async (tx, userId) => {
    if (input.categoryId) {
      const cat = (
        await tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.userId, userId),
              eq(categories.id, input.categoryId),
              eq(categories.kind, "expense"),
            ),
          )
          .limit(1)
      )[0];
      if (!cat) return { ok: false };
    }

    const existing = (
      await tx
        .select()
        .from(budgets)
        .where(
          and(
            eq(budgets.userId, userId),
            eq(budgets.month, input.month),
            input.categoryId
              ? eq(budgets.categoryId, input.categoryId)
              : isNull(budgets.categoryId),
          ),
        )
        .limit(1)
    )[0];

    if (existing) {
      const [updated] = await tx
        .update(budgets)
        .set({ limitMinor: input.limitMinor, updatedAt: new Date() })
        .where(and(eq(budgets.userId, userId), eq(budgets.id, existing.id)))
        .returning();

      await tx.insert(auditLog).values({
        userId,
        entityType: "budget",
        entityId: existing.id,
        action: "update",
        beforeJson: existing,
        afterJson: updated,
      });
      return { ok: true };
    }

    const [created] = await tx
      .insert(budgets)
      .values({
        userId,
        month: input.month,
        categoryId: input.categoryId,
        limitMinor: input.limitMinor,
      })
      .returning();

    if (created) {
      await tx.insert(auditLog).values({
        userId,
        entityType: "budget",
        entityId: created.id,
        action: "create",
        beforeJson: null,
        afterJson: created,
      });
    }

    return { ok: true };
  }, user);
}

export async function deleteBudget(
  budgetId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: boolean }> {
  return withUserDb(async (tx, userId) => {
    const existing = (
      await tx
        .select()
        .from(budgets)
        .where(and(eq(budgets.userId, userId), eq(budgets.id, budgetId)))
        .limit(1)
    )[0];
    if (!existing) return { ok: false };

    await tx
      .delete(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.id, existing.id)));

    await tx.insert(auditLog).values({
      userId,
      entityType: "budget",
      entityId: existing.id,
      action: "hard_delete",
      beforeJson: existing,
      afterJson: null,
    });

    return { ok: true };
  }, user);
}

export async function copyBudgetsFromLastMonth(
  targetMonth: string,
  user?: AuthenticatedUser,
): Promise<{ copiedCount: number }> {
  const prevMonth = getPreviousYearMonth(targetMonth);

  return withUserDb(async (tx, userId) => {
    const prevRows = await tx
      .select()
      .from(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.month, prevMonth)));

    if (prevRows.length === 0) {
      return { copiedCount: 0 };
    }

    let copiedCount = 0;
    for (const row of prevRows) {
      const exists = (
        await tx
          .select({ id: budgets.id })
          .from(budgets)
          .where(
            and(
              eq(budgets.userId, userId),
              eq(budgets.month, targetMonth),
              row.categoryId
                ? eq(budgets.categoryId, row.categoryId)
                : isNull(budgets.categoryId),
            ),
          )
          .limit(1)
      )[0];

      if (exists) continue;

      const [created] = await tx
        .insert(budgets)
        .values({
          userId,
          month: targetMonth,
          categoryId: row.categoryId,
          limitMinor: row.limitMinor,
        })
        .returning();

      if (created) {
        copiedCount += 1;
        await tx.insert(auditLog).values({
          userId,
          entityType: "budget",
          entityId: created.id,
          action: "create",
          beforeJson: null,
          afterJson: created,
        });
      }
    }

    return { copiedCount };
  }, user);
}
