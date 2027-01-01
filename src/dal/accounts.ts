import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { accounts, auditLog, settings, transactions } from "@/db/schema";
import {
  calculateReconciliationAdjustment,
  convertToBaseMinor,
  RATE_SCALE,
  type AccountType,
} from "@/domain/money";
import type { CurrencyCode } from "@/domain/format";
import { getDhakaDateString } from "@/domain/timezone";
import {
  withUserDb,
  type AuthenticatedUser,
  type UserScopedTx,
} from "./context";

export type AccountRecord = typeof accounts.$inferSelect;

export interface AccountWithBalance extends AccountRecord {
  currentBalanceMinor: number;
}

export interface CreateAccountInput {
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  openingBalanceMinor: number;
  openingDate: string;
  icon?: string;
  color?: string;
}

export interface UpdateAccountInput {
  name: string;
  type: AccountType;
  openingBalanceMinor: number;
  openingDate: string;
  icon?: string;
  color?: string;
}

async function fetchAccountBalanceInTx(
  tx: UserScopedTx,
  userId: string,
  accountId: string,
): Promise<AccountWithBalance | null> {
  const rows = await tx
    .select({
      account: accounts,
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

  const row = rows[0];
  if (!row) return null;

  return {
    ...row.account,
    currentBalanceMinor: row.account.openingBalanceMinor + Number(row.txSum),
  };
}

export async function listAccountsWithBalances(
  user?: AuthenticatedUser,
): Promise<AccountWithBalance[]> {
  return withUserDb(async (tx, userId) => {
    const rows = await tx
      .select({
        account: accounts,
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
      .where(eq(accounts.userId, userId))
      .groupBy(accounts.id)
      .orderBy(
        asc(accounts.isArchived),
        asc(accounts.sortOrder),
        asc(accounts.createdAt),
      );

    return rows.map((row) => ({
      ...row.account,
      currentBalanceMinor: row.account.openingBalanceMinor + Number(row.txSum),
    }));
  }, user);
}

export async function getAccountWithBalanceById(
  accountId: string,
  user?: AuthenticatedUser,
): Promise<AccountWithBalance | null> {
  return withUserDb(
    async (tx, userId) => fetchAccountBalanceInTx(tx, userId, accountId),
    user,
  );
}

export async function createAccount(
  input: CreateAccountInput,
  user?: AuthenticatedUser,
): Promise<AccountRecord> {
  return withUserDb(async (tx, userId) => {
    const [created] = await tx
      .insert(accounts)
      .values({
        userId,
        name: input.name.trim(),
        type: input.type,
        currency: input.currency,
        openingBalanceMinor: input.openingBalanceMinor,
        openingDate: input.openingDate,
        icon: input.icon ?? "wallet",
        color: input.color ?? "#0f766e",
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create account.");
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "account",
      entityId: created.id,
      action: "create",
      beforeJson: null,
      afterJson: created,
    });

    return created;
  }, user);
}

export async function updateAccount(
  accountId: string,
  input: UpdateAccountInput,
  user?: AuthenticatedUser,
): Promise<AccountRecord | null> {
  return withUserDb(async (tx, userId) => {
    const existingRows = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.id, accountId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) return null;

    const [updated] = await tx
      .update(accounts)
      .set({
        name: input.name.trim(),
        type: input.type,
        openingBalanceMinor: input.openingBalanceMinor,
        openingDate: input.openingDate,
        icon: input.icon ?? existing.icon,
        color: input.color ?? existing.color,
        updatedAt: new Date(),
      })
      .where(and(eq(accounts.userId, userId), eq(accounts.id, accountId)))
      .returning();

    if (!updated) return null;

    await tx.insert(auditLog).values({
      userId,
      entityType: "account",
      entityId: updated.id,
      action: "update",
      beforeJson: existing,
      afterJson: updated,
    });

    return updated;
  }, user);
}

export async function setAccountArchived(
  accountId: string,
  isArchived: boolean,
  user?: AuthenticatedUser,
): Promise<AccountRecord | null> {
  return withUserDb(async (tx, userId) => {
    const existingRows = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.id, accountId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) return null;

    const [updated] = await tx
      .update(accounts)
      .set({ isArchived, updatedAt: new Date() })
      .where(and(eq(accounts.userId, userId), eq(accounts.id, accountId)))
      .returning();

    if (!updated) return null;

    await tx.insert(auditLog).values({
      userId,
      entityType: "account",
      entityId: updated.id,
      action: "update",
      beforeJson: existing,
      afterJson: updated,
    });

    return updated;
  }, user);
}

export interface ReconcileResult {
  found: boolean;
  adjusted: boolean;
  diffMinor: number;
  transactionId?: string;
}

/**
 * Reconciles an account ("ব্যালেন্স মিলান") by creating a visible `adjustment`
 * transaction for the exact difference between the derived balance and the real balance.
 */
export async function reconcileAccountBalance(
  input: {
    accountId: string;
    realBalanceMinor: number;
    note?: string;
  },
  user?: AuthenticatedUser,
): Promise<ReconcileResult> {
  return withUserDb(async (tx, userId) => {
    const account = await fetchAccountBalanceInTx(tx, userId, input.accountId);
    if (!account) {
      return { found: false, adjusted: false, diffMinor: 0 };
    }

    const diffMinor = calculateReconciliationAdjustment(
      account.currentBalanceMinor,
      input.realBalanceMinor,
    );

    if (diffMinor === 0) {
      return { found: true, adjusted: false, diffMinor: 0 };
    }

    const userSettingsRows = await tx
      .select()
      .from(settings)
      .where(eq(settings.userId, userId))
      .limit(1);

    const mainCurrency = userSettingsRows[0]?.mainCurrency ?? "BDT";
    const usdRateMicros =
      userSettingsRows[0]?.defaultUsdRateMicros ?? 120_000_000;

    let exchangeRateMicros = RATE_SCALE;
    if (account.currency !== mainCurrency) {
      if (account.currency === "USD" && mainCurrency === "BDT") {
        exchangeRateMicros = usdRateMicros;
      } else {
        // BDT -> USD inverse rate in micros
        exchangeRateMicros = Math.max(
          1,
          Math.round((RATE_SCALE * RATE_SCALE) / usdRateMicros),
        );
      }
    }

    const baseAmountMinor = convertToBaseMinor(diffMinor, exchangeRateMicros);
    const now = new Date();
    const dhakaDate = getDhakaDateString(now);

    const [createdTx] = await tx
      .insert(transactions)
      .values({
        userId,
        type: "adjustment",
        accountId: account.id,
        signedAmountMinor: diffMinor,
        currency: account.currency,
        exchangeRateMicros,
        baseAmountMinor,
        occurredAt: now,
        dhakaDate,
        note: input.note?.trim() || "ব্যালেন্স মেলানো (অ্যাডজাস্টমেন্ট)",
      })
      .returning();

    if (!createdTx) {
      throw new Error("Failed to create reconciliation adjustment.");
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "transaction",
      entityId: createdTx.id,
      action: "create",
      beforeJson: null,
      afterJson: createdTx,
    });

    return {
      found: true,
      adjusted: true,
      diffMinor,
      transactionId: createdTx.id,
    };
  }, user);
}

/**
 * Helper to fetch recent non-deleted transactions for a single account (for Account detail).
 */
export async function listRecentAccountTransactions(
  accountId: string,
  limit = 20,
  user?: AuthenticatedUser,
) {
  return withUserDb(async (tx, userId) => {
    return tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, accountId),
          isNull(transactions.deletedAt),
        ),
      )
      .orderBy(sql`${transactions.occurredAt} DESC`)
      .limit(limit);
  }, user);
}
