import { randomUUID } from "crypto";
import { and, asc, eq } from "drizzle-orm";
import {
  accounts,
  auditLog,
  categories,
  recurringOccurrences,
  recurringRules,
  settings,
  transactions,
} from "@/db/schema";
import type { CurrencyCode } from "@/domain/format";
import { convertToBaseMinor, RATE_SCALE } from "@/domain/money";
import { getDhakaDateString } from "@/domain/timezone";
import { withUserDb, type AuthenticatedUser } from "./context";

export type RecurringRuleRecord = typeof recurringRules.$inferSelect;

export interface RecurringRuleView extends RecurringRuleRecord {
  accountName: string;
  toAccountName: string | null;
  categoryName: string | null;
  isDue: boolean;
}

export function advanceDueDate(
  currentIso: string,
  frequency: "daily" | "weekly" | "monthly" | "yearly",
  dayOfMonth?: number | null,
): string {
  const [y, m, d] = currentIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));

  if (frequency === "daily") {
    dt.setUTCDate(dt.getUTCDate() + 1);
  } else if (frequency === "weekly") {
    dt.setUTCDate(dt.getUTCDate() + 7);
  } else if (frequency === "monthly") {
    const targetDay = dayOfMonth ?? d!;
    const nextMonthIdx = dt.getUTCMonth() + 1;
    const nextYear = dt.getUTCFullYear() + Math.floor(nextMonthIdx / 12);
    const normMonth = nextMonthIdx % 12;
    const daysInNextMonth = new Date(
      Date.UTC(nextYear, normMonth + 1, 0),
    ).getUTCDate();
    return `${String(nextYear).padStart(4, "0")}-${String(normMonth + 1).padStart(2, "0")}-${String(Math.min(targetDay, daysInNextMonth)).padStart(2, "0")}`;
  } else {
    dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  }

  return `${String(dt.getUTCFullYear()).padStart(4, "0")}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export async function listRecurringRules(
  user?: AuthenticatedUser,
): Promise<RecurringRuleView[]> {
  const todayDhaka = getDhakaDateString();

  return withUserDb(async (tx, userId) => {
    const rules = await tx
      .select()
      .from(recurringRules)
      .where(eq(recurringRules.userId, userId))
      .orderBy(asc(recurringRules.isActive), asc(recurringRules.nextDueDate));

    const accRows = await tx
      .select({ id: accounts.id, name: accounts.name })
      .from(accounts)
      .where(eq(accounts.userId, userId));
    const catRows = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.userId, userId));

    const accMap = new Map(accRows.map((a) => [a.id, a.name]));
    const catMap = new Map(catRows.map((c) => [c.id, c.name]));

    return rules.map((r) => ({
      ...r,
      accountName: accMap.get(r.accountId) ?? "অ্যাকাউন্ট",
      toAccountName: r.toAccountId ? (accMap.get(r.toAccountId) ?? null) : null,
      categoryName: r.categoryId ? (catMap.get(r.categoryId) ?? null) : null,
      isDue: r.isActive && r.nextDueDate <= todayDhaka,
    }));
  }, user);
}

export async function createRecurringRule(
  input: {
    title: string;
    type: "income" | "expense" | "transfer";
    accountId: string;
    toAccountId?: string | null;
    categoryId?: string | null;
    amountMinor: number;
    frequency: "daily" | "weekly" | "monthly" | "yearly";
    nextDueDate: string;
    note?: string;
  },
  user?: AuthenticatedUser,
): Promise<{ ok: true; rule: RecurringRuleRecord } | { ok: false }> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error("Recurring amount must be positive.");
  }

  return withUserDb(async (tx, userId) => {
    const acc = (
      await tx
        .select()
        .from(accounts)
        .where(
          and(eq(accounts.userId, userId), eq(accounts.id, input.accountId)),
        )
        .limit(1)
    )[0];
    if (!acc) return { ok: false };

    let validToAccountId: string | null = null;
    if (input.type === "transfer") {
      if (!input.toAccountId || input.toAccountId === input.accountId) {
        return { ok: false };
      }
      const toAcc = (
        await tx
          .select()
          .from(accounts)
          .where(
            and(
              eq(accounts.userId, userId),
              eq(accounts.id, input.toAccountId),
            ),
          )
          .limit(1)
      )[0];
      if (!toAcc || toAcc.currency !== acc.currency) return { ok: false };
      validToAccountId = toAcc.id;
    }

    let validCategoryId: string | null = null;
    if (input.type !== "transfer" && input.categoryId) {
      const cat = (
        await tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.userId, userId),
              eq(categories.id, input.categoryId),
              eq(categories.kind, input.type),
            ),
          )
          .limit(1)
      )[0];
      if (!cat) return { ok: false };
      validCategoryId = cat.id;
    }

    const dayOfMonth =
      input.frequency === "monthly"
        ? Number(input.nextDueDate.split("-")[2])
        : null;

    const [created] = await tx
      .insert(recurringRules)
      .values({
        userId,
        title: input.title.trim(),
        type: input.type,
        accountId: acc.id,
        toAccountId: validToAccountId,
        categoryId: validCategoryId,
        amountMinor: input.amountMinor,
        currency: acc.currency,
        frequency: input.frequency,
        dayOfMonth,
        nextDueDate: input.nextDueDate,
        note: input.note?.trim() || null,
      })
      .returning();

    if (!created) return { ok: false };

    await tx.insert(auditLog).values({
      userId,
      entityType: "recurring_rule",
      entityId: created.id,
      action: "create",
      beforeJson: null,
      afterJson: created,
    });

    return { ok: true, rule: created };
  }, user);
}

/**
 * Confirms or skips a due recurring item for a specific dueDate.
 * Enforces unique (user_id, rule_id, due_date) so the same item can NEVER be
 * posted twice for the same date!
 */
export async function processRecurringOccurrence(
  input: {
    ruleId: string;
    dueDate: string;
    action: "confirm" | "skip";
    overrideAmountMinor?: number;
  },
  user?: AuthenticatedUser,
): Promise<
  | { ok: true; transactionId: string | null }
  | { ok: false; reason: "NOT_FOUND" | "ALREADY_PROCESSED" }
> {
  return withUserDb(async (tx, userId) => {
    const rule = (
      await tx
        .select()
        .from(recurringRules)
        .where(
          and(
            eq(recurringRules.userId, userId),
            eq(recurringRules.id, input.ruleId),
          ),
        )
        .limit(1)
    )[0];

    if (!rule) return { ok: false, reason: "NOT_FOUND" };

    // Duplicate check for (userId, ruleId, dueDate)
    const existingOcc = (
      await tx
        .select()
        .from(recurringOccurrences)
        .where(
          and(
            eq(recurringOccurrences.userId, userId),
            eq(recurringOccurrences.ruleId, rule.id),
            eq(recurringOccurrences.dueDate, input.dueDate),
          ),
        )
        .limit(1)
    )[0];

    if (existingOcc) {
      return { ok: false, reason: "ALREADY_PROCESSED" };
    }

    let createdTxId: string | null = null;

    if (input.action === "confirm") {
      const amountMinor = input.overrideAmountMinor ?? rule.amountMinor;
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        throw new Error("Amount must be positive.");
      }

      const userSettings = (
        await tx
          .select()
          .from(settings)
          .where(eq(settings.userId, userId))
          .limit(1)
      )[0];
      const mainCurrency = (userSettings?.mainCurrency ?? "BDT") as CurrencyCode;
      const usdRateMicros = userSettings?.defaultUsdRateMicros ?? 120_000_000;

      let rateMicros = RATE_SCALE;
      if (rule.currency !== mainCurrency) {
        rateMicros =
          rule.currency === "USD" && mainCurrency === "BDT"
            ? usdRateMicros
            : Math.max(1, Math.round((RATE_SCALE * RATE_SCALE) / usdRateMicros));
      }

      const occurredAt = new Date(`${input.dueDate}T12:00:00+06:00`);

      if (rule.type === "transfer" && rule.toAccountId) {
        const groupId = randomUUID();
        const [outTx] = await tx
          .insert(transactions)
          .values({
            userId,
            type: "transfer_out",
            accountId: rule.accountId,
            transferGroupId: groupId,
            signedAmountMinor: -amountMinor,
            currency: rule.currency,
            exchangeRateMicros: rateMicros,
            baseAmountMinor: convertToBaseMinor(-amountMinor, rateMicros),
            occurredAt,
            dhakaDate: input.dueDate,
            note: rule.note || rule.title,
          })
          .returning();

        await tx.insert(transactions).values({
          userId,
          type: "transfer_in",
          accountId: rule.toAccountId,
          transferGroupId: groupId,
          signedAmountMinor: amountMinor,
          currency: rule.currency,
          exchangeRateMicros: rateMicros,
          baseAmountMinor: convertToBaseMinor(amountMinor, rateMicros),
          occurredAt,
          dhakaDate: input.dueDate,
          note: rule.note || rule.title,
        });

        createdTxId = outTx?.id ?? null;
      } else {
        const txType = rule.type === "income" ? "income" : "expense";
        const signedMinor = txType === "expense" ? -amountMinor : amountMinor;
        const [txRow] = await tx
          .insert(transactions)
          .values({
            userId,
            type: txType,
            accountId: rule.accountId,
            categoryId: rule.categoryId,
            signedAmountMinor: signedMinor,
            currency: rule.currency,
            exchangeRateMicros: rateMicros,
            baseAmountMinor: convertToBaseMinor(signedMinor, rateMicros),
            occurredAt,
            dhakaDate: input.dueDate,
            note: rule.note || rule.title,
          })
          .returning();

        createdTxId = txRow?.id ?? null;
      }
    }

    await tx.insert(recurringOccurrences).values({
      userId,
      ruleId: rule.id,
      dueDate: input.dueDate,
      status: input.action === "confirm" ? "confirmed" : "skipped",
      transactionId: createdTxId,
    });

    const nextDate = advanceDueDate(
      input.dueDate,
      rule.frequency,
      rule.dayOfMonth,
    );
    await tx
      .update(recurringRules)
      .set({ nextDueDate: nextDate, updatedAt: new Date() })
      .where(
        and(eq(recurringRules.userId, userId), eq(recurringRules.id, rule.id)),
      );

    return { ok: true, transactionId: createdTxId };
  }, user);
}

export async function toggleRecurringRuleActive(
  ruleId: string,
  isActive: boolean,
  user?: AuthenticatedUser,
): Promise<{ ok: boolean }> {
  return withUserDb(async (tx, userId) => {
    const updated = await tx
      .update(recurringRules)
      .set({ isActive, updatedAt: new Date() })
      .where(
        and(eq(recurringRules.userId, userId), eq(recurringRules.id, ruleId)),
      )
      .returning();
    return { ok: updated.length > 0 };
  }, user);
}
