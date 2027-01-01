import { randomUUID } from "crypto";
import { and, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import {
  accounts,
  auditLog,
  categories,
  loans,
  recurringOccurrences,
  settings,
  tags,
  transactions,
  transactionTags,
} from "@/db/schema";
import {
  computeEffectiveRateMicros,
  convertToBaseMinor,
  RATE_SCALE,
} from "@/domain/money";
import { getDhakaDateString } from "@/domain/timezone";
import { USER_LIMITS } from "@/domain/limits";
import {
  withUserDb,
  type AuthenticatedUser,
  type UserScopedTx,
} from "./context";

export type TransactionRecord = typeof transactions.$inferSelect;

export interface TransactionListItem {
  id: string;
  type: TransactionRecord["type"];
  accountId: string;
  accountName: string;
  accountCurrency: "BDT" | "USD";
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  transferGroupId: string | null;
  signedAmountMinor: number;
  currency: "BDT" | "USD";
  exchangeRateMicros: number;
  baseAmountMinor: number;
  occurredAt: Date;
  dhakaDate: string;
  note: string | null;
  deletedAt: Date | null;
  tags: string[];
}

export interface TransactionFilterInput {
  search?: string;
  type?: "all" | "income" | "expense" | "transfer" | "adjustment";
  accountId?: string;
  categoryId?: string;
  fromDate?: string;
  toDate?: string;
  minAmountMinor?: number;
  maxAmountMinor?: number;
  page?: number;
  pageSize?: number;
}

export interface FilteredTransactionsResult {
  items: TransactionListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totals: {
    incomeBaseMinor: number;
    expenseBaseMinor: number;
    netBaseMinor: number;
    adjustmentsBaseMinor: number;
  };
}

async function resolveBaseConversion(
  tx: UserScopedTx,
  userId: string,
  accountCurrency: "BDT" | "USD",
  signedAmountMinor: number,
  explicitRateMicros?: number,
): Promise<{ exchangeRateMicros: number; baseAmountMinor: number }> {
  const userSettingsRows = await tx
    .select()
    .from(settings)
    .where(eq(settings.userId, userId))
    .limit(1);

  const mainCurrency = userSettingsRows[0]?.mainCurrency ?? "BDT";
  const defaultUsdRate =
    userSettingsRows[0]?.defaultUsdRateMicros ?? 120_000_000;

  if (accountCurrency === mainCurrency) {
    return {
      exchangeRateMicros: RATE_SCALE,
      baseAmountMinor: signedAmountMinor,
    };
  }

  let rateMicros = explicitRateMicros ?? defaultUsdRate;
  if (accountCurrency === "BDT" && mainCurrency === "USD") {
    rateMicros = explicitRateMicros
      ? explicitRateMicros
      : Math.max(1, Math.round((RATE_SCALE * RATE_SCALE) / defaultUsdRate));
  }

  return {
    exchangeRateMicros: rateMicros,
    baseAmountMinor: convertToBaseMinor(signedAmountMinor, rateMicros),
  };
}

async function syncTransactionTagsInTx(
  tx: UserScopedTx,
  userId: string,
  transactionId: string,
  rawTagNames: string[],
): Promise<void> {
  const cleaned = Array.from(
    new Set(
      rawTagNames
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && t.length <= 32),
    ),
  ).slice(0, 10);

  await tx
    .delete(transactionTags)
    .where(
      and(
        eq(transactionTags.userId, userId),
        eq(transactionTags.transactionId, transactionId),
      ),
    );

  for (const name of cleaned) {
    let tagRow = (
      await tx
        .select()
        .from(tags)
        .where(and(eq(tags.userId, userId), eq(tags.name, name)))
        .limit(1)
    )[0];

    if (!tagRow) {
      const inserted = await tx
        .insert(tags)
        .values({ userId, name })
        .onConflictDoNothing()
        .returning();
      tagRow = inserted[0];
      if (!tagRow) {
        tagRow = (
          await tx
            .select()
            .from(tags)
            .where(and(eq(tags.userId, userId), eq(tags.name, name)))
            .limit(1)
        )[0];
      }
    }

    if (tagRow) {
      await tx
        .insert(transactionTags)
        .values({ userId, transactionId, tagId: tagRow.id })
        .onConflictDoNothing();
    }
  }
}

export async function createSingleTransaction(
  input: {
    type: "income" | "expense";
    accountId: string;
    categoryId?: string | null;
    amountMinor: number; // positive integer; sign applied by type
    dhakaDate: string;
    exchangeRateMicros?: number;
    note?: string;
    tagNames?: string[];
    idempotencyKey?: string;
  },
  user?: AuthenticatedUser,
): Promise<{ transaction: TransactionRecord; deduplicated: boolean }> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error("Amount must be a positive integer in minor units.");
  }

  return withUserDb(async (tx, userId) => {
    // 1. Idempotency check (prevents double-tap duplicate records)
    if (input.idempotencyKey) {
      const existing = await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);

      if (existing[0]) {
        return { transaction: existing[0], deduplicated: true };
      }
    }

    // 2. Verify account ownership
    const accRows = await tx
      .select()
      .from(accounts)
      .where(
        and(eq(accounts.userId, userId), eq(accounts.id, input.accountId)),
      )
      .limit(1);

    const account = accRows[0];
    if (!account) {
      throw new Error("Account not found.");
    }

    // 3. Verify category ownership & kind match if provided
    let validCategoryId: string | null = null;
    if (input.categoryId) {
      const catRows = await tx
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.userId, userId),
            eq(categories.id, input.categoryId),
            eq(categories.kind, input.type),
          ),
        )
        .limit(1);

      if (!catRows[0]) {
        throw new Error("Category not found.");
      }
      validCategoryId = catRows[0].id;
    }

    const signedAmountMinor =
      input.type === "expense" ? -input.amountMinor : input.amountMinor;

    const { exchangeRateMicros, baseAmountMinor } = await resolveBaseConversion(
      tx,
      userId,
      account.currency,
      signedAmountMinor,
      input.exchangeRateMicros,
    );

    const occurredAt =
      input.dhakaDate === getDhakaDateString()
        ? new Date()
        : new Date(`${input.dhakaDate}T12:00:00+06:00`);

    const [created] = await tx
      .insert(transactions)
      .values({
        userId,
        type: input.type,
        accountId: account.id,
        categoryId: validCategoryId,
        signedAmountMinor,
        currency: account.currency,
        exchangeRateMicros,
        baseAmountMinor,
        occurredAt,
        dhakaDate: input.dhakaDate,
        note: input.note?.trim() || null,
        idempotencyKey: input.idempotencyKey || null,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create transaction.");
    }

    if (input.tagNames && input.tagNames.length > 0) {
      await syncTransactionTagsInTx(tx, userId, created.id, input.tagNames);
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "transaction",
      entityId: created.id,
      action: "create",
      beforeJson: null,
      afterJson: created,
    });

    return { transaction: created, deduplicated: false };
  }, user);
}

/**
 * Creates a transfer between two accounts owned by the same user in ONE DB transaction.
 * Supports same-currency and cross-currency (storing exact sent & received amounts),
 * plus an optional transfer fee recorded as a linked `expense` row.
 */
export async function createTransferTransaction(
  input: {
    fromAccountId: string;
    toAccountId: string;
    sentAmountMinor: number;
    receivedAmountMinor: number;
    feeMinor?: number;
    dhakaDate: string;
    note?: string;
    idempotencyKey?: string;
  },
  user?: AuthenticatedUser,
): Promise<{ transferGroupId: string; deduplicated: boolean }> {
  if (input.fromAccountId === input.toAccountId) {
    throw new Error("Source and destination accounts must differ.");
  }
  if (
    !Number.isSafeInteger(input.sentAmountMinor) ||
    input.sentAmountMinor <= 0 ||
    !Number.isSafeInteger(input.receivedAmountMinor) ||
    input.receivedAmountMinor <= 0
  ) {
    throw new Error("Transfer amounts must be positive integers.");
  }
  const feeMinor = input.feeMinor ?? 0;
  if (!Number.isSafeInteger(feeMinor) || feeMinor < 0) {
    throw new Error("Fee must be a non-negative integer.");
  }

  return withUserDb(async (tx, userId) => {
    if (input.idempotencyKey) {
      const existing = await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);

      if (existing[0]) {
        return {
          transferGroupId: existing[0].transferGroupId ?? existing[0].id,
          deduplicated: true,
        };
      }
    }

    const fromAcc = (
      await tx
        .select()
        .from(accounts)
        .where(
          and(
            eq(accounts.userId, userId),
            eq(accounts.id, input.fromAccountId),
          ),
        )
        .limit(1)
    )[0];

    const toAcc = (
      await tx
        .select()
        .from(accounts)
        .where(
          and(eq(accounts.userId, userId), eq(accounts.id, input.toAccountId)),
        )
        .limit(1)
    )[0];

    if (!fromAcc || !toAcc) {
      throw new Error("Account not found.");
    }

    const transferGroupId = randomUUID();
    const occurredAt =
      input.dhakaDate === getDhakaDateString()
        ? new Date()
        : new Date(`${input.dhakaDate}T12:00:00+06:00`);

    const effectiveRateMicros =
      fromAcc.currency === toAcc.currency
        ? RATE_SCALE
        : computeEffectiveRateMicros(
            input.sentAmountMinor,
            input.receivedAmountMinor,
          );

    const outConv = await resolveBaseConversion(
      tx,
      userId,
      fromAcc.currency,
      -input.sentAmountMinor,
      fromAcc.currency !== toAcc.currency && toAcc.currency === "BDT"
        ? effectiveRateMicros
        : undefined,
    );

    const inConv = await resolveBaseConversion(
      tx,
      userId,
      toAcc.currency,
      input.receivedAmountMinor,
    );

    const noteText =
      input.note?.trim() || `${fromAcc.name} → ${toAcc.name}`;

    const [outRow] = await tx
      .insert(transactions)
      .values({
        userId,
        type: "transfer_out",
        accountId: fromAcc.id,
        transferGroupId,
        signedAmountMinor: -input.sentAmountMinor,
        currency: fromAcc.currency,
        exchangeRateMicros: outConv.exchangeRateMicros,
        baseAmountMinor: outConv.baseAmountMinor,
        occurredAt,
        dhakaDate: input.dhakaDate,
        note: noteText,
        idempotencyKey: input.idempotencyKey || null,
      })
      .returning();

    const [inRow] = await tx
      .insert(transactions)
      .values({
        userId,
        type: "transfer_in",
        accountId: toAcc.id,
        transferGroupId,
        signedAmountMinor: input.receivedAmountMinor,
        currency: toAcc.currency,
        exchangeRateMicros: inConv.exchangeRateMicros,
        baseAmountMinor: inConv.baseAmountMinor,
        occurredAt,
        dhakaDate: input.dhakaDate,
        note: noteText,
      })
      .returning();

    if (outRow) {
      await tx.insert(auditLog).values({
        userId,
        entityType: "transaction",
        entityId: outRow.id,
        action: "create",
        beforeJson: null,
        afterJson: outRow,
      });
    }
    if (inRow) {
      await tx.insert(auditLog).values({
        userId,
        entityType: "transaction",
        entityId: inRow.id,
        action: "create",
        beforeJson: null,
        afterJson: inRow,
      });
    }

    // Record optional transfer fee as a separate linked `expense`
    if (feeMinor > 0) {
      const feeCat = (
        await tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.userId, userId),
              eq(categories.kind, "expense"),
              eq(categories.name, "ফি ও চার্জ"),
            ),
          )
          .limit(1)
      )[0];

      const feeConv = await resolveBaseConversion(
        tx,
        userId,
        fromAcc.currency,
        -feeMinor,
        fromAcc.currency !== toAcc.currency && toAcc.currency === "BDT"
          ? effectiveRateMicros
          : undefined,
      );

      const [feeRow] = await tx
        .insert(transactions)
        .values({
          userId,
          type: "expense",
          accountId: fromAcc.id,
          categoryId: feeCat?.id ?? null,
          transferGroupId,
          signedAmountMinor: -feeMinor,
          currency: fromAcc.currency,
          exchangeRateMicros: feeConv.exchangeRateMicros,
          baseAmountMinor: feeConv.baseAmountMinor,
          occurredAt,
          dhakaDate: input.dhakaDate,
          note: `ট্রান্সফার ফি (${fromAcc.name} → ${toAcc.name})`,
        })
        .returning();

      if (feeRow) {
        await tx.insert(auditLog).values({
          userId,
          entityType: "transaction",
          entityId: feeRow.id,
          action: "create",
          beforeJson: null,
          afterJson: feeRow,
        });
      }
    }

    return { transferGroupId, deduplicated: false };
  }, user);
}

export async function listTransactionsFiltered(
  filter: TransactionFilterInput = {},
  user?: AuthenticatedUser,
): Promise<FilteredTransactionsResult> {
  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(
    USER_LIMITS.maxPageSize,
    Math.max(1, filter.pageSize ?? USER_LIMITS.defaultPageSize),
  );
  const offset = (page - 1) * pageSize;

  return withUserDb(async (tx, userId) => {
    const conditions = [
      eq(transactions.userId, userId),
      isNull(transactions.deletedAt),
    ];

    if (filter.type && filter.type !== "all") {
      if (filter.type === "transfer") {
        conditions.push(
          or(
            eq(transactions.type, "transfer_out"),
            eq(transactions.type, "transfer_in"),
          )!,
        );
      } else {
        conditions.push(eq(transactions.type, filter.type));
      }
    }

    if (filter.accountId) {
      conditions.push(eq(transactions.accountId, filter.accountId));
    }
    if (filter.categoryId) {
      conditions.push(eq(transactions.categoryId, filter.categoryId));
    }
    if (filter.fromDate) {
      conditions.push(gte(transactions.dhakaDate, filter.fromDate));
    }
    if (filter.toDate) {
      conditions.push(lte(transactions.dhakaDate, filter.toDate));
    }
    if (filter.minAmountMinor !== undefined) {
      conditions.push(
        sql`ABS(${transactions.signedAmountMinor}) >= ${filter.minAmountMinor}`,
      );
    }
    if (filter.maxAmountMinor !== undefined) {
      conditions.push(
        sql`ABS(${transactions.signedAmountMinor}) <= ${filter.maxAmountMinor}`,
      );
    }
    if (filter.search && filter.search.trim().length > 0) {
      const pattern = `%${filter.search.trim()}%`;
      conditions.push(
        or(
          ilike(transactions.note, pattern),
          ilike(accounts.name, pattern),
          ilike(categories.name, pattern),
        )!,
      );
    }

    const whereClause = and(...conditions);

    // 1. Totals & count computed in SQL (Section 12)
    const aggRows = await tx
      .select({
        totalCount: sql<string>`count(*)`,
        incomeBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})) FILTER (WHERE ${transactions.type} = 'income'), 0)`,
        expenseBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
        adjustmentsBase: sql<string>`COALESCE(SUM(${transactions.baseAmountMinor}) FILTER (WHERE ${transactions.type} = 'adjustment'), 0)`,
      })
      .from(transactions)
      .innerJoin(
        accounts,
        and(
          eq(accounts.userId, transactions.userId),
          eq(accounts.id, transactions.accountId),
        ),
      )
      .leftJoin(
        categories,
        and(
          eq(categories.userId, transactions.userId),
          eq(categories.id, transactions.categoryId),
        ),
      )
      .where(whereClause);

    const agg = aggRows[0];
    const totalCount = Number(agg?.totalCount ?? 0);
    const incomeBaseMinor = Number(agg?.incomeBase ?? 0);
    const expenseBaseMinor = Number(agg?.expenseBase ?? 0);
    const adjustmentsBaseMinor = Number(agg?.adjustmentsBase ?? 0);

    // 2. Paginated rows
    const rows = await tx
      .select({
        tx: transactions,
        accountName: accounts.name,
        accountCurrency: accounts.currency,
        categoryName: categories.name,
        categoryColor: categories.color,
      })
      .from(transactions)
      .innerJoin(
        accounts,
        and(
          eq(accounts.userId, transactions.userId),
          eq(accounts.id, transactions.accountId),
        ),
      )
      .leftJoin(
        categories,
        and(
          eq(categories.userId, transactions.userId),
          eq(categories.id, transactions.categoryId),
        ),
      )
      .where(whereClause)
      .orderBy(desc(transactions.dhakaDate), desc(transactions.occurredAt))
      .limit(pageSize)
      .offset(offset);

    const txIds = rows.map((r) => r.tx.id);
    const tagsByTxId = new Map<string, string[]>();

    if (txIds.length > 0) {
      const tagRows = await tx
        .select({
          transactionId: transactionTags.transactionId,
          tagName: tags.name,
        })
        .from(transactionTags)
        .innerJoin(
          tags,
          and(
            eq(tags.userId, transactionTags.userId),
            eq(tags.id, transactionTags.tagId),
          ),
        )
        .where(eq(transactionTags.userId, userId));

      for (const tr of tagRows) {
        if (!txIds.includes(tr.transactionId)) continue;
        const list = tagsByTxId.get(tr.transactionId) ?? [];
        list.push(tr.tagName);
        tagsByTxId.set(tr.transactionId, list);
      }
    }

    const items: TransactionListItem[] = rows.map((r) => ({
      id: r.tx.id,
      type: r.tx.type,
      accountId: r.tx.accountId,
      accountName: r.accountName,
      accountCurrency: r.accountCurrency,
      categoryId: r.tx.categoryId,
      categoryName: r.categoryName,
      categoryColor: r.categoryColor,
      transferGroupId: r.tx.transferGroupId,
      signedAmountMinor: r.tx.signedAmountMinor,
      currency: r.tx.currency,
      exchangeRateMicros: r.tx.exchangeRateMicros,
      baseAmountMinor: r.tx.baseAmountMinor,
      occurredAt: r.tx.occurredAt,
      dhakaDate: r.tx.dhakaDate,
      note: r.tx.note,
      deletedAt: r.tx.deletedAt,
      tags: tagsByTxId.get(r.tx.id) ?? [],
    }));

    return {
      items,
      totalCount,
      page,
      pageSize,
      totals: {
        incomeBaseMinor,
        expenseBaseMinor,
        netBaseMinor: incomeBaseMinor - expenseBaseMinor,
        adjustmentsBaseMinor,
      },
    };
  }, user);
}

export async function getTransactionById(
  transactionId: string,
  user?: AuthenticatedUser,
): Promise<(TransactionRecord & { tagNames: string[] }) | null> {
  return withUserDb(async (tx, userId) => {
    const rows = await tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.id, transactionId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const tagRows = await tx
      .select({ name: tags.name })
      .from(transactionTags)
      .innerJoin(
        tags,
        and(
          eq(tags.userId, transactionTags.userId),
          eq(tags.id, transactionTags.tagId),
        ),
      )
      .where(
        and(
          eq(transactionTags.userId, userId),
          eq(transactionTags.transactionId, row.id),
        ),
      );

    return {
      ...row,
      tagNames: tagRows.map((t) => t.name),
    };
  }, user);
}

export async function updateSingleTransaction(
  transactionId: string,
  input: {
    accountId: string;
    categoryId?: string | null;
    amountMinor: number;
    dhakaDate: string;
    exchangeRateMicros?: number;
    note?: string;
    tagNames?: string[];
  },
  user?: AuthenticatedUser,
): Promise<TransactionRecord | null> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error("Amount must be a positive integer.");
  }

  return withUserDb(async (tx, userId) => {
    const existing = (
      await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.id, transactionId),
            isNull(transactions.deletedAt),
          ),
        )
        .limit(1)
    )[0];

    if (!existing) return null;
    if (existing.type !== "income" && existing.type !== "expense") {
      throw new Error("Only income and expense transactions can be edited here.");
    }

    const account = (
      await tx
        .select()
        .from(accounts)
        .where(
          and(eq(accounts.userId, userId), eq(accounts.id, input.accountId)),
        )
        .limit(1)
    )[0];

    if (!account) {
      throw new Error("Account not found.");
    }

    let validCategoryId: string | null = null;
    if (input.categoryId) {
      const cat = (
        await tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.userId, userId),
              eq(categories.id, input.categoryId),
              eq(categories.kind, existing.type),
            ),
          )
          .limit(1)
      )[0];
      if (!cat) {
        throw new Error("Category not found.");
      }
      validCategoryId = cat.id;
    }

    const signedAmountMinor =
      existing.type === "expense" ? -input.amountMinor : input.amountMinor;

    const { exchangeRateMicros, baseAmountMinor } = await resolveBaseConversion(
      tx,
      userId,
      account.currency,
      signedAmountMinor,
      input.exchangeRateMicros ?? existing.exchangeRateMicros,
    );

    const occurredAt =
      input.dhakaDate === existing.dhakaDate
        ? existing.occurredAt
        : new Date(`${input.dhakaDate}T12:00:00+06:00`);

    const [updated] = await tx
      .update(transactions)
      .set({
        accountId: account.id,
        categoryId: validCategoryId,
        signedAmountMinor,
        currency: account.currency,
        exchangeRateMicros,
        baseAmountMinor,
        dhakaDate: input.dhakaDate,
        occurredAt,
        note: input.note?.trim() || null,
        updatedAt: new Date(),
      })
      .where(
        and(eq(transactions.userId, userId), eq(transactions.id, existing.id)),
      )
      .returning();

    if (!updated) return null;

    if (input.tagNames !== undefined) {
      await syncTransactionTagsInTx(tx, userId, updated.id, input.tagNames);
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "transaction",
      entityId: updated.id,
      action: "update",
      beforeJson: existing,
      afterJson: updated,
    });

    return updated;
  }, user);
}

/**
 * Soft-deletes a transaction (or all linked rows sharing transferGroupId atomically).
 */
export async function softDeleteTransaction(
  transactionId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: boolean; deletedIds: string[] }> {
  return withUserDb(async (tx, userId) => {
    const existing = (
      await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.id, transactionId),
            isNull(transactions.deletedAt),
          ),
        )
        .limit(1)
    )[0];

    if (!existing) {
      return { ok: false, deletedIds: [] };
    }

    const now = new Date();
    const targetCondition = existing.transferGroupId
      ? and(
          eq(transactions.userId, userId),
          eq(transactions.transferGroupId, existing.transferGroupId),
          isNull(transactions.deletedAt),
        )
      : and(
          eq(transactions.userId, userId),
          eq(transactions.id, existing.id),
          isNull(transactions.deletedAt),
        );

    const updatedRows = await tx
      .update(transactions)
      .set({ deletedAt: now, updatedAt: now })
      .where(targetCondition)
      .returning();

    for (const row of updatedRows) {
      await tx.insert(auditLog).values({
        userId,
        entityType: "transaction",
        entityId: row.id,
        action: "soft_delete",
        beforeJson: { ...row, deletedAt: null },
        afterJson: row,
      });
    }

    return { ok: true, deletedIds: updatedRows.map((r) => r.id) };
  }, user);
}

/**
 * Restores a soft-deleted transaction (or its entire transferGroupId atomically).
 */
export async function restoreTransaction(
  transactionId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: boolean; restoredIds: string[]; reason?: "LOAN_DELETED" | "LOAN_OVERPAID" }> {
  return withUserDb(async (tx, userId) => {
    const existing = (
      await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.id, transactionId),
            isNotNull(transactions.deletedAt),
          ),
        )
        .limit(1)
    )[0];

    if (!existing) {
      return { ok: false, restoredIds: [] };
    }

    // The loan itself was deleted: restoring would move money with no loan behind it.
    if (
      !existing.loanId &&
      ["loan_given", "loan_taken", "loan_repayment_in", "loan_repayment_out"]
        .includes(existing.type)
    ) {
      return { ok: false, restoredIds: [], reason: "LOAN_DELETED" };
    }

    // The loan may have been repaid again since this repayment was deleted.
    if (
      existing.loanId &&
      (existing.type === "loan_repayment_in" ||
        existing.type === "loan_repayment_out")
    ) {
      const loan = (
        await tx
          .select({ principalMinor: loans.principalMinor })
          .from(loans)
          .where(and(eq(loans.userId, userId), eq(loans.id, existing.loanId)))
          .limit(1)
          .for("update")
      )[0];
      const repaid = (
        await tx
          .select({
            sum: sql<string>`COALESCE(SUM(ABS(${transactions.signedAmountMinor})), 0)`,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.loanId, existing.loanId),
              eq(transactions.type, existing.type),
              isNull(transactions.deletedAt),
            ),
          )
      )[0];
      const total =
        Number(repaid?.sum ?? 0) + Math.abs(existing.signedAmountMinor);
      if (loan && total > loan.principalMinor) {
        return { ok: false, restoredIds: [], reason: "LOAN_OVERPAID" };
      }
    }

    const now = new Date();
    const targetCondition = existing.transferGroupId
      ? and(
          eq(transactions.userId, userId),
          eq(transactions.transferGroupId, existing.transferGroupId),
          isNotNull(transactions.deletedAt),
        )
      : and(
          eq(transactions.userId, userId),
          eq(transactions.id, existing.id),
          isNotNull(transactions.deletedAt),
        );

    const restoredRows = await tx
      .update(transactions)
      .set({ deletedAt: null, updatedAt: now })
      .where(targetCondition)
      .returning();

    for (const row of restoredRows) {
      await tx.insert(auditLog).values({
        userId,
        entityType: "transaction",
        entityId: row.id,
        action: "restore",
        beforeJson: existing,
        afterJson: row,
      });
    }

    return { ok: true, restoredIds: restoredRows.map((r) => r.id) };
  }, user);
}

/**
 * Permanently deletes a soft-deleted transaction from Trash.
 */
export async function permanentlyDeleteTransaction(
  transactionId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: boolean }> {
  return withUserDb(async (tx, userId) => {
    const existing = (
      await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.id, transactionId),
            isNotNull(transactions.deletedAt),
          ),
        )
        .limit(1)
    )[0];

    if (!existing) return { ok: false };

    const targetCondition = existing.transferGroupId
      ? and(
          eq(transactions.userId, userId),
          eq(transactions.transferGroupId, existing.transferGroupId),
          isNotNull(transactions.deletedAt),
        )
      : and(
          eq(transactions.userId, userId),
          eq(transactions.id, existing.id),
          isNotNull(transactions.deletedAt),
        );

    // Detach confirmed recurring items first. The foreign key's SET NULL would
    // also clear their user_id, which is required, and block the delete.
    const targetRows = tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(targetCondition);
    await tx
      .update(recurringOccurrences)
      .set({ transactionId: null, updatedAt: new Date() })
      .where(
        and(
          eq(recurringOccurrences.userId, userId),
          inArray(recurringOccurrences.transactionId, targetRows),
        ),
      );

    const deletedRows = await tx
      .delete(transactions)
      .where(targetCondition)
      .returning();

    for (const row of deletedRows) {
      await tx.insert(auditLog).values({
        userId,
        entityType: "transaction",
        entityId: row.id,
        action: "hard_delete",
        beforeJson: row,
        afterJson: null,
      });
    }

    return { ok: true };
  }, user);
}

export async function listTrashTransactions(
  user?: AuthenticatedUser,
): Promise<TransactionListItem[]> {
  return withUserDb(async (tx, userId) => {
    const rows = await tx
      .select({
        tx: transactions,
        accountName: accounts.name,
        accountCurrency: accounts.currency,
        categoryName: categories.name,
        categoryColor: categories.color,
      })
      .from(transactions)
      .innerJoin(
        accounts,
        and(
          eq(accounts.userId, transactions.userId),
          eq(accounts.id, transactions.accountId),
        ),
      )
      .leftJoin(
        categories,
        and(
          eq(categories.userId, transactions.userId),
          eq(categories.id, transactions.categoryId),
        ),
      )
      .where(
        and(eq(transactions.userId, userId), isNotNull(transactions.deletedAt)),
      )
      .orderBy(desc(transactions.deletedAt))
      .limit(100);

    return rows.map((r) => ({
      id: r.tx.id,
      type: r.tx.type,
      accountId: r.tx.accountId,
      accountName: r.accountName,
      accountCurrency: r.accountCurrency,
      categoryId: r.tx.categoryId,
      categoryName: r.categoryName,
      categoryColor: r.categoryColor,
      transferGroupId: r.tx.transferGroupId,
      signedAmountMinor: r.tx.signedAmountMinor,
      currency: r.tx.currency,
      exchangeRateMicros: r.tx.exchangeRateMicros,
      baseAmountMinor: r.tx.baseAmountMinor,
      occurredAt: r.tx.occurredAt,
      dhakaDate: r.tx.dhakaDate,
      note: r.tx.note,
      deletedAt: r.tx.deletedAt,
      tags: [],
    }));
  }, user);
}

/**
 * Returns user's last used account ID and recently used category IDs so
 * Quick Add preselects them for sub-10-second entry.
 */
export async function getQuickAddDefaults(user?: AuthenticatedUser): Promise<{
  lastAccountId: string | null;
  recentCategoryIds: string[];
}> {
  return withUserDb(async (tx, userId) => {
    const recentRows = await tx
      .select({
        accountId: transactions.accountId,
        categoryId: transactions.categoryId,
      })
      .from(transactions)
      .where(
        and(eq(transactions.userId, userId), isNull(transactions.deletedAt)),
      )
      .orderBy(desc(transactions.createdAt))
      .limit(30);

    const lastAccountId = recentRows[0]?.accountId ?? null;
    const recentCategoryIds: string[] = [];
    for (const r of recentRows) {
      if (r.categoryId && !recentCategoryIds.includes(r.categoryId)) {
        recentCategoryIds.push(r.categoryId);
      }
    }

    return { lastAccountId, recentCategoryIds };
  }, user);
}

export interface TransactionTemplate {
  type: "income" | "expense";
  accountId: string;
  categoryId: string | null;
  categoryName: string | null;
  amountMinor: number;
  currency: "BDT" | "USD";
  note: string | null;
}

/**
 * Identical entries the user added by hand at least three times in the last 90
 * days, most frequent first. Recurring items, fees and interest are left out.
 */
export async function getFrequentTemplates(
  user?: AuthenticatedUser,
): Promise<TransactionTemplate[]> {
  const since = getDhakaDateString(new Date(Date.now() - 90 * 86_400_000));
  return withUserDb(async (tx, userId) => {
    const rows = await tx
      .select({
        type: transactions.type,
        accountId: transactions.accountId,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        signedAmountMinor: transactions.signedAmountMinor,
        currency: transactions.currency,
        note: transactions.note,
      })
      .from(transactions)
      .innerJoin(
        accounts,
        and(
          eq(accounts.userId, transactions.userId),
          eq(accounts.id, transactions.accountId),
          eq(accounts.isArchived, false),
        ),
      )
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
          inArray(transactions.type, ["income", "expense"]),
          isNull(transactions.deletedAt),
          isNull(transactions.transferGroupId),
          isNull(transactions.loanId),
          gte(transactions.dhakaDate, since),
          or(isNotNull(transactions.note), isNotNull(transactions.categoryId)),
          or(
            isNull(transactions.categoryId),
            eq(categories.isArchived, false),
          ),
          sql`NOT EXISTS (SELECT 1 FROM ${recurringOccurrences} WHERE ${recurringOccurrences.userId} = ${transactions.userId} AND ${recurringOccurrences.transactionId} = ${transactions.id})`,
        ),
      )
      .groupBy(
        transactions.type,
        transactions.accountId,
        transactions.categoryId,
        categories.name,
        transactions.signedAmountMinor,
        transactions.currency,
        transactions.note,
      )
      .having(sql`COUNT(*) >= 3`)
      .orderBy(sql`COUNT(*) DESC`, sql`MAX(${transactions.createdAt}) DESC`)
      .limit(6);

    return rows.map((r) => ({
      type: r.type === "income" ? "income" : "expense",
      accountId: r.accountId,
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      amountMinor: Math.abs(r.signedAmountMinor),
      currency: r.currency,
      note: r.note,
    }));
  }, user);
}
