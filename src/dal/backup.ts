import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  accounts,
  budgets,
  categories,
  goalAllocations,
  loans,
  people,
  recurringOccurrences,
  recurringRules,
  savingsGoals,
  settings,
  tags,
  transactions,
  transactionTags,
} from "@/db/schema";
import { withUserDb, type AuthenticatedUser } from "./context";

export const BACKUP_SCHEMA_VERSION = 1;

const backupSchema = z.object({
  version: z.literal(BACKUP_SCHEMA_VERSION),
  exportedAt: z.string(),
  settings: z
    .object({
      mainCurrency: z.enum(["BDT", "USD"]),
      defaultUsdRateMicros: z.number().int().positive(),
      digitStyle: z.enum(["bn", "en"]),
      monthStartDay: z.number().int().min(1).max(28),
      theme: z.enum(["light", "dark", "system"]),
    })
    .nullable()
    .optional(),
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
      type: z.enum([
        "cash",
        "bank",
        "bkash",
        "nagad",
        "rocket",
        "payoneer",
        "binance",
        "savings",
        "credit_card",
      ]),
      currency: z.enum(["BDT", "USD"]),
      openingBalanceMinor: z.number().int(),
      openingDate: z.string(),
      icon: z.string().default("wallet"),
      color: z.string().default("#0f766e"),
      isArchived: z.boolean().default(false),
      sortOrder: z.number().int().default(0),
    }),
  ),
  categories: z.array(
    z.object({
      id: z.string(),
      parentId: z.string().nullable().optional(),
      name: z.string().min(1),
      kind: z.enum(["income", "expense"]),
      icon: z.string().default("tag"),
      color: z.string().default("#0f766e"),
      isArchived: z.boolean().default(false),
      sortOrder: z.number().int().default(0),
    }),
  ),
  people: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
      phone: z.string().nullable().optional(),
      note: z.string().nullable().optional(),
      isArchived: z.boolean().default(false),
    }),
  ),
  loans: z.array(
    z.object({
      id: z.string(),
      personId: z.string(),
      direction: z.enum(["receivable", "payable"]),
      currency: z.enum(["BDT", "USD"]),
      principalMinor: z.number().int().positive(),
      isOpeningDue: z.boolean().default(false),
      dueDate: z.string().nullable().optional(),
      note: z.string().nullable().optional(),
      status: z.enum(["open", "settled"]).default("open"),
    }),
  ),
  transactions: z.array(
    z.object({
      id: z.string(),
      type: z.enum([
        "income",
        "expense",
        "transfer_out",
        "transfer_in",
        "loan_given",
        "loan_taken",
        "loan_repayment_in",
        "loan_repayment_out",
        "adjustment",
      ]),
      accountId: z.string(),
      categoryId: z.string().nullable().optional(),
      personId: z.string().nullable().optional(),
      loanId: z.string().nullable().optional(),
      transferGroupId: z.string().nullable().optional(),
      signedAmountMinor: z.number().int(),
      currency: z.enum(["BDT", "USD"]),
      exchangeRateMicros: z.number().int().positive(),
      baseAmountMinor: z.number().int(),
      occurredAt: z.string(),
      dhakaDate: z.string(),
      note: z.string().nullable().optional(),
      deletedAt: z.string().nullable().optional(),
    }),
  ),
  tags: z
    .array(z.object({ id: z.string(), name: z.string().min(1) }))
    .default([]),
  transactionTags: z
    .array(z.object({ transactionId: z.string(), tagId: z.string() }))
    .default([]),
  budgets: z
    .array(
      z.object({
        month: z.string(),
        categoryId: z.string().nullable().optional(),
        limitMinor: z.number().int().positive(),
      }),
    )
    .default([]),
  recurringRules: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().min(1),
        type: z.enum(["income", "expense", "transfer"]),
        accountId: z.string(),
        toAccountId: z.string().nullable().optional(),
        categoryId: z.string().nullable().optional(),
        amountMinor: z.number().int().positive(),
        currency: z.enum(["BDT", "USD"]),
        frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
        dayOfMonth: z.number().int().nullable().optional(),
        nextDueDate: z.string(),
        isActive: z.boolean().default(true),
        note: z.string().nullable().optional(),
      }),
    )
    .default([]),
  recurringOccurrences: z
    .array(
      z.object({
        ruleId: z.string(),
        dueDate: z.string(),
        status: z.enum(["confirmed", "skipped"]),
        transactionId: z.string().nullable().optional(),
      }),
    )
    .default([]),
  savingsGoals: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().min(1),
        accountId: z.string(),
        targetMinor: z.number().int().positive(),
        targetDate: z.string().nullable().optional(),
        isArchived: z.boolean().default(false),
      }),
    )
    .default([]),
  goalAllocations: z
    .array(
      z.object({
        goalId: z.string(),
        allocatedMinor: z.number().int().min(0),
        note: z.string().nullable().optional(),
      }),
    )
    .default([]),
});

export type UserBackupPayload = z.infer<typeof backupSchema>;

export async function exportUserBackupJson(
  user?: AuthenticatedUser,
): Promise<UserBackupPayload> {
  return withUserDb(async (tx, userId) => {
    const userSettings = (
      await tx
        .select()
        .from(settings)
        .where(eq(settings.userId, userId))
        .limit(1)
    )[0];

    const userAccounts = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.userId, userId));
    const userCategories = await tx
      .select()
      .from(categories)
      .where(eq(categories.userId, userId));
    const userPeople = await tx
      .select()
      .from(people)
      .where(eq(people.userId, userId));
    const userLoans = await tx
      .select()
      .from(loans)
      .where(eq(loans.userId, userId));
    const userTxs = await tx
      .select()
      .from(transactions)
      .where(eq(transactions.userId, userId));
    const userTags = await tx
      .select()
      .from(tags)
      .where(eq(tags.userId, userId));
    const userTxTags = await tx
      .select()
      .from(transactionTags)
      .where(eq(transactionTags.userId, userId));
    const userBudgets = await tx
      .select()
      .from(budgets)
      .where(eq(budgets.userId, userId));
    const userRules = await tx
      .select()
      .from(recurringRules)
      .where(eq(recurringRules.userId, userId));
    const userOccs = await tx
      .select()
      .from(recurringOccurrences)
      .where(eq(recurringOccurrences.userId, userId));
    const userGoals = await tx
      .select()
      .from(savingsGoals)
      .where(eq(savingsGoals.userId, userId));
    const userAllocs = await tx
      .select()
      .from(goalAllocations)
      .where(eq(goalAllocations.userId, userId));

    return {
      version: BACKUP_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      settings: userSettings
        ? {
            mainCurrency: userSettings.mainCurrency,
            defaultUsdRateMicros: userSettings.defaultUsdRateMicros,
            digitStyle: userSettings.digitStyle,
            monthStartDay: userSettings.monthStartDay,
            theme: userSettings.theme,
          }
        : null,
      accounts: userAccounts.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        currency: a.currency,
        openingBalanceMinor: a.openingBalanceMinor,
        openingDate: a.openingDate,
        icon: a.icon,
        color: a.color,
        isArchived: a.isArchived,
        sortOrder: a.sortOrder,
      })),
      categories: userCategories.map((c) => ({
        id: c.id,
        parentId: c.parentId,
        name: c.name,
        kind: c.kind,
        icon: c.icon,
        color: c.color,
        isArchived: c.isArchived,
        sortOrder: c.sortOrder,
      })),
      people: userPeople.map((p) => ({
        id: p.id,
        name: p.name,
        phone: p.phone,
        note: p.note,
        isArchived: p.isArchived,
      })),
      loans: userLoans.map((l) => ({
        id: l.id,
        personId: l.personId,
        direction: l.direction,
        currency: l.currency,
        principalMinor: l.principalMinor,
        isOpeningDue: l.isOpeningDue,
        dueDate: l.dueDate,
        note: l.note,
        status: l.status,
      })),
      transactions: userTxs.map((t) => ({
        id: t.id,
        type: t.type,
        accountId: t.accountId,
        categoryId: t.categoryId,
        personId: t.personId,
        loanId: t.loanId,
        transferGroupId: t.transferGroupId,
        signedAmountMinor: t.signedAmountMinor,
        currency: t.currency,
        exchangeRateMicros: t.exchangeRateMicros,
        baseAmountMinor: t.baseAmountMinor,
        occurredAt: t.occurredAt.toISOString(),
        dhakaDate: t.dhakaDate,
        note: t.note,
        deletedAt: t.deletedAt ? t.deletedAt.toISOString() : null,
      })),
      tags: userTags.map((t) => ({ id: t.id, name: t.name })),
      transactionTags: userTxTags.map((tt) => ({
        transactionId: tt.transactionId,
        tagId: tt.tagId,
      })),
      budgets: userBudgets.map((b) => ({
        month: b.month,
        categoryId: b.categoryId,
        limitMinor: b.limitMinor,
      })),
      recurringRules: userRules.map((r) => ({
        id: r.id,
        title: r.title,
        type: r.type,
        accountId: r.accountId,
        toAccountId: r.toAccountId,
        categoryId: r.categoryId,
        amountMinor: r.amountMinor,
        currency: r.currency,
        frequency: r.frequency,
        dayOfMonth: r.dayOfMonth,
        nextDueDate: r.nextDueDate,
        isActive: r.isActive,
        note: r.note,
      })),
      recurringOccurrences: userOccs.map((o) => ({
        ruleId: o.ruleId,
        dueDate: o.dueDate,
        status: o.status,
        transactionId: o.transactionId,
      })),
      savingsGoals: userGoals.map((g) => ({
        id: g.id,
        name: g.name,
        accountId: g.accountId,
        targetMinor: g.targetMinor,
        targetDate: g.targetDate,
        isArchived: g.isArchived,
      })),
      goalAllocations: userAllocs.map((ga) => ({
        goalId: ga.goalId,
        allocatedMinor: ga.allocatedMinor,
        note: ga.note,
      })),
    };
  }, user);
}

/**
 * Restores a validated JSON backup strictly into the logged-in user's account.
 * IGNORES every user_id and record id in the file, generating fresh UUIDs and
 * remapping all foreign keys inside ONE atomic DB transaction.
 */
export async function restoreUserBackupJson(
  rawPayload: unknown,
  user?: AuthenticatedUser,
): Promise<{
  ok: true;
  counts: { accounts: number; categories: number; transactions: number; loans: number };
}> {
  const data = backupSchema.parse(rawPayload);

  return withUserDb(async (tx, userId) => {
    if (data.settings) {
      await tx
        .insert(settings)
        .values({
          userId,
          mainCurrency: data.settings.mainCurrency,
          defaultUsdRateMicros: data.settings.defaultUsdRateMicros,
          digitStyle: data.settings.digitStyle,
          monthStartDay: data.settings.monthStartDay,
          theme: data.settings.theme,
          onboardingCompleted: true,
        })
        .onConflictDoUpdate({
          target: settings.userId,
          set: {
            mainCurrency: data.settings.mainCurrency,
            defaultUsdRateMicros: data.settings.defaultUsdRateMicros,
            digitStyle: data.settings.digitStyle,
            monthStartDay: data.settings.monthStartDay,
            theme: data.settings.theme,
            onboardingCompleted: true,
            updatedAt: new Date(),
          },
        });
    }

    const accountMap = new Map<string, string>();
    for (const a of data.accounts) {
      const [inserted] = await tx
        .insert(accounts)
        .values({
          userId,
          name: a.name,
          type: a.type,
          currency: a.currency,
          openingBalanceMinor: a.openingBalanceMinor,
          openingDate: a.openingDate,
          icon: a.icon,
          color: a.color,
          isArchived: a.isArchived,
          sortOrder: a.sortOrder,
        })
        .returning({ id: accounts.id });
      if (inserted) accountMap.set(a.id, inserted.id);
    }

    // Categories: parents first, then children
    const catMap = new Map<string, string>();
    for (const c of data.categories.filter((x) => !x.parentId)) {
      const [inserted] = await tx
        .insert(categories)
        .values({
          userId,
          parentId: null,
          name: c.name,
          kind: c.kind,
          icon: c.icon,
          color: c.color,
          isArchived: c.isArchived,
          sortOrder: c.sortOrder,
        })
        .returning({ id: categories.id });
      if (inserted) catMap.set(c.id, inserted.id);
    }
    for (const c of data.categories.filter((x) => Boolean(x.parentId))) {
      const mappedParent = c.parentId ? (catMap.get(c.parentId) ?? null) : null;
      const [inserted] = await tx
        .insert(categories)
        .values({
          userId,
          parentId: mappedParent,
          name: c.name,
          kind: c.kind,
          icon: c.icon,
          color: c.color,
          isArchived: c.isArchived,
          sortOrder: c.sortOrder,
        })
        .returning({ id: categories.id });
      if (inserted) catMap.set(c.id, inserted.id);
    }

    const personMap = new Map<string, string>();
    for (const p of data.people) {
      const [inserted] = await tx
        .insert(people)
        .values({
          userId,
          name: p.name,
          phone: p.phone ?? null,
          note: p.note ?? null,
          isArchived: p.isArchived,
        })
        .returning({ id: people.id });
      if (inserted) personMap.set(p.id, inserted.id);
    }

    const loanMap = new Map<string, string>();
    for (const l of data.loans) {
      const mappedPerson = personMap.get(l.personId);
      if (!mappedPerson) continue;
      const [inserted] = await tx
        .insert(loans)
        .values({
          userId,
          personId: mappedPerson,
          direction: l.direction,
          currency: l.currency,
          principalMinor: l.principalMinor,
          isOpeningDue: l.isOpeningDue,
          dueDate: l.dueDate ?? null,
          note: l.note ?? null,
          status: l.status,
        })
        .returning({ id: loans.id });
      if (inserted) loanMap.set(l.id, inserted.id);
    }

    const transferGroupMap = new Map<string, string>();
    const txMap = new Map<string, string>();
    for (const t of data.transactions) {
      const mappedAcc = accountMap.get(t.accountId);
      if (!mappedAcc) continue;

      let mappedGroup: string | null = null;
      if (t.transferGroupId) {
        mappedGroup = transferGroupMap.get(t.transferGroupId) ?? randomUUID();
        transferGroupMap.set(t.transferGroupId, mappedGroup);
      }

      const [inserted] = await tx
        .insert(transactions)
        .values({
          userId,
          type: t.type,
          accountId: mappedAcc,
          categoryId: t.categoryId ? (catMap.get(t.categoryId) ?? null) : null,
          personId: t.personId ? (personMap.get(t.personId) ?? null) : null,
          loanId: t.loanId ? (loanMap.get(t.loanId) ?? null) : null,
          transferGroupId: mappedGroup,
          signedAmountMinor: t.signedAmountMinor,
          currency: t.currency,
          exchangeRateMicros: t.exchangeRateMicros,
          baseAmountMinor: t.baseAmountMinor,
          occurredAt: new Date(t.occurredAt),
          dhakaDate: t.dhakaDate,
          note: t.note ?? null,
          deletedAt: t.deletedAt ? new Date(t.deletedAt) : null,
        })
        .returning({ id: transactions.id });
      if (inserted) txMap.set(t.id, inserted.id);
    }

    const tagMap = new Map<string, string>();
    for (const tg of data.tags) {
      const [inserted] = await tx
        .insert(tags)
        .values({ userId, name: tg.name })
        .onConflictDoNothing()
        .returning({ id: tags.id });
      if (inserted) tagMap.set(tg.id, inserted.id);
    }

    for (const tt of data.transactionTags) {
      const mappedTx = txMap.get(tt.transactionId);
      const mappedTag = tagMap.get(tt.tagId);
      if (!mappedTx || !mappedTag) continue;
      await tx
        .insert(transactionTags)
        .values({ userId, transactionId: mappedTx, tagId: mappedTag })
        .onConflictDoNothing();
    }

    for (const b of data.budgets) {
      const mappedCat = b.categoryId ? (catMap.get(b.categoryId) ?? null) : null;
      await tx
        .insert(budgets)
        .values({
          userId,
          month: b.month,
          categoryId: mappedCat,
          limitMinor: b.limitMinor,
        })
        .onConflictDoNothing();
    }

    const ruleMap = new Map<string, string>();
    for (const r of data.recurringRules) {
      const mappedAcc = accountMap.get(r.accountId);
      if (!mappedAcc) continue;
      const [inserted] = await tx
        .insert(recurringRules)
        .values({
          userId,
          title: r.title,
          type: r.type,
          accountId: mappedAcc,
          toAccountId: r.toAccountId
            ? (accountMap.get(r.toAccountId) ?? null)
            : null,
          categoryId: r.categoryId ? (catMap.get(r.categoryId) ?? null) : null,
          amountMinor: r.amountMinor,
          currency: r.currency,
          frequency: r.frequency,
          dayOfMonth: r.dayOfMonth ?? null,
          nextDueDate: r.nextDueDate,
          isActive: r.isActive,
          note: r.note ?? null,
        })
        .returning({ id: recurringRules.id });
      if (inserted) ruleMap.set(r.id, inserted.id);
    }

    for (const o of data.recurringOccurrences) {
      const mappedRule = ruleMap.get(o.ruleId);
      if (!mappedRule) continue;
      await tx
        .insert(recurringOccurrences)
        .values({
          userId,
          ruleId: mappedRule,
          dueDate: o.dueDate,
          status: o.status,
          transactionId: o.transactionId
            ? (txMap.get(o.transactionId) ?? null)
            : null,
        })
        .onConflictDoNothing();
    }

    const goalMap = new Map<string, string>();
    for (const g of data.savingsGoals) {
      const mappedAcc = accountMap.get(g.accountId);
      if (!mappedAcc) continue;
      const [inserted] = await tx
        .insert(savingsGoals)
        .values({
          userId,
          name: g.name,
          accountId: mappedAcc,
          targetMinor: g.targetMinor,
          targetDate: g.targetDate ?? null,
          isArchived: g.isArchived,
        })
        .returning({ id: savingsGoals.id });
      if (inserted) goalMap.set(g.id, inserted.id);
    }

    for (const ga of data.goalAllocations) {
      const mappedGoal = goalMap.get(ga.goalId);
      if (!mappedGoal) continue;
      await tx.insert(goalAllocations).values({
        userId,
        goalId: mappedGoal,
        allocatedMinor: ga.allocatedMinor,
        note: ga.note ?? null,
      });
    }

    return {
      ok: true,
      counts: {
        accounts: accountMap.size,
        categories: catMap.size,
        transactions: txMap.size,
        loans: loanMap.size,
      },
    };
  }, user);
}
