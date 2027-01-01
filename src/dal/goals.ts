import { and, asc, eq, sql } from "drizzle-orm";
import {
  accounts,
  auditLog,
  goalAllocations,
  savingsGoals,
  transactions,
} from "@/db/schema";
import type { CurrencyCode } from "@/domain/format";
import { getDhakaDateString } from "@/domain/timezone";
import {
  withUserDb,
  type AuthenticatedUser,
  type UserScopedTx,
} from "./context";

export interface SavingsGoalView {
  id: string;
  name: string;
  accountId: string;
  accountName: string;
  currency: CurrencyCode;
  targetMinor: number;
  targetDate: string | null;
  allocatedMinor: number;
  remainingMinor: number;
  percentComplete: number;
  monthlyNeededMinor: number | null;
  accountBalanceMinor: number;
  accountUnallocatedMinor: number;
  isArchived: boolean;
}

async function getAccountBalanceInTx(
  tx: UserScopedTx,
  userId: string,
  accountId: string,
): Promise<{ balanceMinor: number; currency: CurrencyCode } | null> {
  const rows = await tx
    .select({
      opening: accounts.openingBalanceMinor,
      currency: accounts.currency,
      txSum: sql<string>`COALESCE(SUM(${transactions.signedAmountMinor}) FILTER (WHERE ${transactions.deletedAt} IS NULL), 0)`,
    })
    .from(accounts)
    .leftJoin(
      transactions,
      and(
        eq(transactions.userId, accounts.userId),
        eq(transactions.accountId, accounts.id),
      ),
    )
    .where(and(eq(accounts.userId, userId), eq(accounts.id, accountId)))
    .groupBy(accounts.id)
    .limit(1);

  if (!rows[0]) return null;
  return {
    balanceMinor: rows[0].opening + Number(rows[0].txSum),
    currency: rows[0].currency,
  };
}

function computeMonthlyNeeded(
  remainingMinor: number,
  targetDate: string | null,
  todayIso: string,
): number | null {
  if (!targetDate || remainingMinor <= 0) return null;
  if (targetDate <= todayIso) return remainingMinor;

  const [ty, tm] = todayIso.split("-").map(Number);
  const [gy, gm] = targetDate.split("-").map(Number);
  const months = Math.max(1, (gy! - ty!) * 12 + (gm! - tm!) + 1);
  return Math.ceil(remainingMinor / months);
}

export async function listSavingsGoals(
  user?: AuthenticatedUser,
): Promise<SavingsGoalView[]> {
  const todayDhaka = getDhakaDateString();

  return withUserDb(async (tx, userId) => {
    const goalRows = await tx
      .select({
        goal: savingsGoals,
        accountName: accounts.name,
        currency: accounts.currency,
        allocatedSum: sql<string>`COALESCE(SUM(${goalAllocations.allocatedMinor}), 0)`,
      })
      .from(savingsGoals)
      .innerJoin(
        accounts,
        and(
          eq(accounts.userId, savingsGoals.userId),
          eq(accounts.id, savingsGoals.accountId),
        ),
      )
      .leftJoin(
        goalAllocations,
        and(
          eq(goalAllocations.userId, savingsGoals.userId),
          eq(goalAllocations.goalId, savingsGoals.id),
        ),
      )
      .where(eq(savingsGoals.userId, userId))
      .groupBy(savingsGoals.id, accounts.name, accounts.currency)
      .orderBy(asc(savingsGoals.isArchived), asc(savingsGoals.createdAt));

    // Derive balance & total allocated per shared account
    const accountIds = Array.from(
      new Set(goalRows.map((r) => r.goal.accountId)),
    );
    const balanceByAcc = new Map<string, number>();
    for (const accId of accountIds) {
      const info = await getAccountBalanceInTx(tx, userId, accId);
      balanceByAcc.set(accId, info?.balanceMinor ?? 0);
    }

    const totalAllocatedByAcc = new Map<string, number>();
    for (const row of goalRows) {
      if (row.goal.isArchived) continue;
      totalAllocatedByAcc.set(
        row.goal.accountId,
        (totalAllocatedByAcc.get(row.goal.accountId) ?? 0) +
          Number(row.allocatedSum),
      );
    }

    return goalRows.map((row) => {
      const allocatedMinor = Number(row.allocatedSum);
      const remainingMinor = Math.max(0, row.goal.targetMinor - allocatedMinor);
      const percentComplete =
        row.goal.targetMinor > 0
          ? Math.min(
              100,
              Math.round((allocatedMinor / row.goal.targetMinor) * 100),
            )
          : 0;
      const accountBalanceMinor = balanceByAcc.get(row.goal.accountId) ?? 0;
      const totalAccAlloc = totalAllocatedByAcc.get(row.goal.accountId) ?? 0;
      const accountUnallocatedMinor = Math.max(
        0,
        accountBalanceMinor - totalAccAlloc,
      );

      return {
        id: row.goal.id,
        name: row.goal.name,
        accountId: row.goal.accountId,
        accountName: row.accountName,
        currency: row.currency,
        targetMinor: row.goal.targetMinor,
        targetDate: row.goal.targetDate,
        allocatedMinor,
        remainingMinor,
        percentComplete,
        monthlyNeededMinor: computeMonthlyNeeded(
          remainingMinor,
          row.goal.targetDate,
          todayDhaka,
        ),
        accountBalanceMinor,
        accountUnallocatedMinor,
        isArchived: row.goal.isArchived,
      };
    });
  }, user);
}

export async function createSavingsGoal(
  input: {
    name: string;
    accountId: string;
    targetMinor: number;
    targetDate?: string | null;
  },
  user?: AuthenticatedUser,
): Promise<{ ok: true; goalId: string } | { ok: false }> {
  if (!Number.isSafeInteger(input.targetMinor) || input.targetMinor <= 0) {
    throw new Error("Target amount must be positive.");
  }

  return withUserDb(async (tx, userId) => {
    const acc = (
      await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(
          and(eq(accounts.userId, userId), eq(accounts.id, input.accountId)),
        )
        .limit(1)
    )[0];
    if (!acc) return { ok: false };

    const [created] = await tx
      .insert(savingsGoals)
      .values({
        userId,
        name: input.name.trim(),
        accountId: acc.id,
        targetMinor: input.targetMinor,
        targetDate: input.targetDate || null,
      })
      .returning();

    if (!created) return { ok: false };

    await tx.insert(auditLog).values({
      userId,
      entityType: "savings_goal",
      entityId: created.id,
      action: "create",
      beforeJson: null,
      afterJson: created,
    });

    return { ok: true, goalId: created.id };
  }, user);
}

/**
 * Sets the exact allocated amount for a savings goal.
 * Strictly enforces Section 8.7: total allocated across ALL active goals sharing
 * an account CANNOT exceed that account's current derived balance.
 */
export async function setGoalAllocation(
  input: { goalId: string; allocatedMinor: number; note?: string },
  user?: AuthenticatedUser,
): Promise<
  | { ok: true }
  | {
      ok: false;
      reason: "NOT_FOUND" | "EXCEEDS_ACCOUNT_BALANCE";
      availableMinor?: number;
      currency?: CurrencyCode;
    }
> {
  if (!Number.isSafeInteger(input.allocatedMinor) || input.allocatedMinor < 0) {
    throw new Error("Allocated amount must be non-negative.");
  }

  return withUserDb(async (tx, userId) => {
    const goal = (
      await tx
        .select()
        .from(savingsGoals)
        .where(
          and(eq(savingsGoals.userId, userId), eq(savingsGoals.id, input.goalId)),
        )
        .limit(1)
    )[0];

    if (!goal) return { ok: false, reason: "NOT_FOUND" };

    const accInfo = await getAccountBalanceInTx(tx, userId, goal.accountId);
    if (!accInfo) return { ok: false, reason: "NOT_FOUND" };

    // Sum allocations of OTHER active goals on the same account
    const otherAllocRows = await tx
      .select({
        totalOther: sql<string>`COALESCE(SUM(${goalAllocations.allocatedMinor}), 0)`,
      })
      .from(goalAllocations)
      .innerJoin(
        savingsGoals,
        and(
          eq(savingsGoals.userId, goalAllocations.userId),
          eq(savingsGoals.id, goalAllocations.goalId),
        ),
      )
      .where(
        and(
          eq(goalAllocations.userId, userId),
          eq(savingsGoals.accountId, goal.accountId),
          eq(savingsGoals.isArchived, false),
          sql`${savingsGoals.id} <> ${goal.id}`,
        ),
      );

    const otherAllocatedMinor = Number(otherAllocRows[0]?.totalOther ?? 0);
    const maxAllowedForThisGoal = Math.max(
      0,
      accInfo.balanceMinor - otherAllocatedMinor,
    );

    if (input.allocatedMinor > maxAllowedForThisGoal) {
      return {
        ok: false,
        reason: "EXCEEDS_ACCOUNT_BALANCE",
        availableMinor: maxAllowedForThisGoal,
        currency: accInfo.currency,
      };
    }

    // Replace goal's allocation row atomically
    await tx
      .delete(goalAllocations)
      .where(
        and(
          eq(goalAllocations.userId, userId),
          eq(goalAllocations.goalId, goal.id),
        ),
      );

    if (input.allocatedMinor > 0) {
      await tx.insert(goalAllocations).values({
        userId,
        goalId: goal.id,
        allocatedMinor: input.allocatedMinor,
        note: input.note?.trim() || null,
      });
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "savings_goal",
      entityId: goal.id,
      action: "update",
      beforeJson: null,
      afterJson: { goalId: goal.id, allocatedMinor: input.allocatedMinor },
    });

    return { ok: true };
  }, user);
}

export async function updateSavingsGoal(
  input: {
    goalId: string;
    name: string;
    accountId: string;
    targetMinor: number;
    targetDate?: string | null;
  },
  user?: AuthenticatedUser,
): Promise<
  | { ok: true }
  | { ok: false; reason: "NOT_FOUND" | "ACCOUNT_NOT_FOUND" | "HAS_ALLOCATION" }
> {
  if (!Number.isSafeInteger(input.targetMinor) || input.targetMinor <= 0) {
    throw new Error("Target amount must be positive.");
  }

  return withUserDb(async (tx, userId) => {
    const where = and(
      eq(savingsGoals.userId, userId),
      eq(savingsGoals.id, input.goalId),
    );
    const existing = (
      await tx.select().from(savingsGoals).where(where).limit(1).for("update")
    )[0];
    if (!existing) return { ok: false, reason: "NOT_FOUND" };

    if (input.accountId !== existing.accountId) {
      const acc = await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(
          and(eq(accounts.userId, userId), eq(accounts.id, input.accountId)),
        )
        .limit(1);
      if (!acc[0]) return { ok: false, reason: "ACCOUNT_NOT_FOUND" };

      // Allocated money belongs to the old account's balance and currency.
      const alloc = await tx
        .select({ id: goalAllocations.id })
        .from(goalAllocations)
        .where(
          and(
            eq(goalAllocations.userId, userId),
            eq(goalAllocations.goalId, existing.id),
            sql`${goalAllocations.allocatedMinor} > 0`,
          ),
        )
        .limit(1);
      if (alloc[0]) return { ok: false, reason: "HAS_ALLOCATION" };
    }

    const [updated] = await tx
      .update(savingsGoals)
      .set({
        name: input.name.trim(),
        accountId: input.accountId,
        targetMinor: input.targetMinor,
        targetDate: input.targetDate || null,
        updatedAt: new Date(),
      })
      .where(where)
      .returning();
    await tx.insert(auditLog).values({
      userId,
      entityType: "savings_goal",
      entityId: existing.id,
      action: "update",
      beforeJson: existing,
      afterJson: updated,
    });
    return { ok: true };
  }, user);
}

/** Deletes a goal and its allocation. No account balance changes. */
export async function deleteSavingsGoal(
  goalId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: boolean }> {
  return withUserDb(async (tx, userId) => {
    const [deleted] = await tx
      .delete(savingsGoals)
      .where(and(eq(savingsGoals.userId, userId), eq(savingsGoals.id, goalId)))
      .returning();
    if (!deleted) return { ok: false };

    await tx.insert(auditLog).values({
      userId,
      entityType: "savings_goal",
      entityId: deleted.id,
      action: "hard_delete",
      beforeJson: deleted,
      afterJson: null,
    });
    return { ok: true };
  }, user);
}
