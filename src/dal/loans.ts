import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import {
  accounts,
  auditLog,
  loans,
  people,
  settings,
  transactions,
} from "@/db/schema";
import type { CurrencyCode } from "@/domain/format";
import {
  convertToBaseMinor,
  RATE_SCALE,
  validateLoanPrincipalRepayment,
} from "@/domain/money";
import { getDhakaDateString } from "@/domain/timezone";
import {
  withUserDb,
  type AuthenticatedUser,
  type UserScopedTx,
} from "./context";

export type PersonRecord = typeof people.$inferSelect;
export type LoanRecord = typeof loans.$inferSelect;

export interface LoanWithProgress extends LoanRecord {
  personName: string;
  repaidMinor: number;
  remainingMinor: number;
  isOverdue: boolean;
}

export interface PersonLoanSummary extends PersonRecord {
  receivableBaseMinor: number;
  payableBaseMinor: number;
  openLoansCount: number;
  overdueCount: number;
}

export interface LoansOverviewData {
  mainCurrency: CurrencyCode;
  totalReceivableBaseMinor: number;
  totalPayableBaseMinor: number;
  overdueLoans: LoanWithProgress[];
  peopleSummaries: PersonLoanSummary[];
}

export interface PersonLedgerData {
  person: PersonRecord;
  loans: LoanWithProgress[];
  history: Array<{
    id: string;
    type: typeof transactions.$inferSelect.type;
    accountName: string;
    signedAmountMinor: number;
    currency: CurrencyCode;
    dhakaDate: string;
    note: string | null;
  }>;
  receivableBaseMinor: number;
  payableBaseMinor: number;
}

/**
 * A loan is open exactly while principal remains. Read this, not loans.status:
 * deleting or restoring a repayment changes what remains but not that column.
 */
function deriveLoanStatus(remainingMinor: number): LoanRecord["status"] {
  return remainingMinor > 0 ? "open" : "settled";
}

async function getUserCurrencySettings(tx: UserScopedTx, userId: string) {
  const rows = await tx
    .select()
    .from(settings)
    .where(eq(settings.userId, userId))
    .limit(1);
  return {
    mainCurrency: (rows[0]?.mainCurrency ?? "BDT") as CurrencyCode,
    usdRateMicros: rows[0]?.defaultUsdRateMicros ?? 120_000_000,
  };
}

function convertToMain(
  amountMinor: number,
  currency: CurrencyCode,
  mainCurrency: CurrencyCode,
  usdRateMicros: number,
): { exchangeRateMicros: number; baseAmountMinor: number } {
  if (currency === mainCurrency) {
    return { exchangeRateMicros: RATE_SCALE, baseAmountMinor: amountMinor };
  }
  if (currency === "USD" && mainCurrency === "BDT") {
    return {
      exchangeRateMicros: usdRateMicros,
      baseAmountMinor: convertToBaseMinor(amountMinor, usdRateMicros),
    };
  }
  const invRate = Math.max(
    1,
    Math.round((RATE_SCALE * RATE_SCALE) / usdRateMicros),
  );
  return {
    exchangeRateMicros: invRate,
    baseAmountMinor: convertToBaseMinor(amountMinor, invRate),
  };
}

export async function createPerson(
  input: { name: string; phone?: string; note?: string },
  user?: AuthenticatedUser,
): Promise<PersonRecord> {
  return withUserDb(async (tx, userId) => {
    const [created] = await tx
      .insert(people)
      .values({
        userId,
        name: input.name.trim(),
        phone: input.phone?.trim() || null,
        note: input.note?.trim() || null,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create person.");
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "person",
      entityId: created.id,
      action: "create",
      beforeJson: null,
      afterJson: created,
    });

    return created;
  }, user);
}

export async function getLoansOverview(
  user?: AuthenticatedUser,
): Promise<LoansOverviewData> {
  const todayDhaka = getDhakaDateString();

  return withUserDb(async (tx, userId) => {
    const { mainCurrency, usdRateMicros } = await getUserCurrencySettings(
      tx,
      userId,
    );

    const allPeople = await tx
      .select()
      .from(people)
      .where(and(eq(people.userId, userId), eq(people.isArchived, false)))
      .orderBy(asc(people.name));

    const loanRows = await tx
      .select({
        loan: loans,
        personName: people.name,
        repaidSum: sql<string>`COALESCE(SUM(ABS(${transactions.signedAmountMinor})) FILTER (WHERE ${transactions.deletedAt} IS NULL AND ${transactions.type} IN ('loan_repayment_in', 'loan_repayment_out')), 0)`,
      })
      .from(loans)
      .innerJoin(
        people,
        and(eq(people.userId, loans.userId), eq(people.id, loans.personId)),
      )
      .leftJoin(
        transactions,
        and(
          eq(transactions.userId, loans.userId),
          eq(transactions.loanId, loans.id),
        ),
      )
      .where(eq(loans.userId, userId))
      .groupBy(loans.id, people.name)
      .orderBy(asc(loans.dueDate), desc(loans.createdAt));

    const summaryByPerson = new Map<
      string,
      {
        receivableBaseMinor: number;
        payableBaseMinor: number;
        openLoansCount: number;
        overdueCount: number;
      }
    >();

    let totalReceivableBaseMinor = 0;
    let totalPayableBaseMinor = 0;
    const overdueLoans: LoanWithProgress[] = [];

    for (const row of loanRows) {
      const repaidMinor = Number(row.repaidSum);
      const remainingMinor = Math.max(0, row.loan.principalMinor - repaidMinor);
      const isOverdue =
        remainingMinor > 0 &&
        Boolean(row.loan.dueDate && row.loan.dueDate < todayDhaka);

      if (remainingMinor > 0) {
        const { baseAmountMinor } = convertToMain(
          remainingMinor,
          row.loan.currency,
          mainCurrency,
          usdRateMicros,
        );

        const entry = summaryByPerson.get(row.loan.personId) ?? {
          receivableBaseMinor: 0,
          payableBaseMinor: 0,
          openLoansCount: 0,
          overdueCount: 0,
        };

        entry.openLoansCount += 1;
        if (row.loan.direction === "receivable") {
          entry.receivableBaseMinor += baseAmountMinor;
          totalReceivableBaseMinor += baseAmountMinor;
        } else {
          entry.payableBaseMinor += baseAmountMinor;
          totalPayableBaseMinor += baseAmountMinor;
        }

        if (isOverdue) {
          entry.overdueCount += 1;
          overdueLoans.push({
            ...row.loan,
            status: deriveLoanStatus(remainingMinor),
            personName: row.personName,
            repaidMinor,
            remainingMinor,
            isOverdue,
          });
        }

        summaryByPerson.set(row.loan.personId, entry);
      }
    }

    const peopleSummaries: PersonLoanSummary[] = allPeople.map((p) => {
      const s = summaryByPerson.get(p.id);
      return {
        ...p,
        receivableBaseMinor: s?.receivableBaseMinor ?? 0,
        payableBaseMinor: s?.payableBaseMinor ?? 0,
        openLoansCount: s?.openLoansCount ?? 0,
        overdueCount: s?.overdueCount ?? 0,
      };
    });

    return {
      mainCurrency,
      totalReceivableBaseMinor,
      totalPayableBaseMinor,
      overdueLoans,
      peopleSummaries,
    };
  }, user);
}

export async function getPersonLedger(
  personId: string,
  user?: AuthenticatedUser,
): Promise<PersonLedgerData | null> {
  const todayDhaka = getDhakaDateString();

  return withUserDb(async (tx, userId) => {
    const person = (
      await tx
        .select()
        .from(people)
        .where(and(eq(people.userId, userId), eq(people.id, personId)))
        .limit(1)
    )[0];

    if (!person) return null;

    const { mainCurrency, usdRateMicros } = await getUserCurrencySettings(
      tx,
      userId,
    );

    const loanRows = await tx
      .select({
        loan: loans,
        repaidSum: sql<string>`COALESCE(SUM(ABS(${transactions.signedAmountMinor})) FILTER (WHERE ${transactions.deletedAt} IS NULL AND ${transactions.type} IN ('loan_repayment_in', 'loan_repayment_out')), 0)`,
      })
      .from(loans)
      .leftJoin(
        transactions,
        and(
          eq(transactions.userId, loans.userId),
          eq(transactions.loanId, loans.id),
        ),
      )
      .where(and(eq(loans.userId, userId), eq(loans.personId, person.id)))
      .groupBy(loans.id)
      .orderBy(desc(loans.createdAt));

    let receivableBaseMinor = 0;
    let payableBaseMinor = 0;

    const personLoans: LoanWithProgress[] = loanRows.map((row) => {
      const repaidMinor = Number(row.repaidSum);
      const remainingMinor = Math.max(0, row.loan.principalMinor - repaidMinor);
      const isOverdue =
        remainingMinor > 0 &&
        Boolean(row.loan.dueDate && row.loan.dueDate < todayDhaka);

      if (remainingMinor > 0) {
        const { baseAmountMinor } = convertToMain(
          remainingMinor,
          row.loan.currency,
          mainCurrency,
          usdRateMicros,
        );
        if (row.loan.direction === "receivable") {
          receivableBaseMinor += baseAmountMinor;
        } else {
          payableBaseMinor += baseAmountMinor;
        }
      }

      return {
        ...row.loan,
        status: deriveLoanStatus(remainingMinor),
        personName: person.name,
        repaidMinor,
        remainingMinor,
        isOverdue,
      };
    });
    // Open loans first; the sort is stable, so newest stays first within each group.
    personLoans.sort(
      (a, b) => Number(a.status === "settled") - Number(b.status === "settled"),
    );

    const txRows = await tx
      .select({
        tx: transactions,
        accountName: accounts.name,
      })
      .from(transactions)
      .innerJoin(
        accounts,
        and(
          eq(accounts.userId, transactions.userId),
          eq(accounts.id, transactions.accountId),
        ),
      )
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.personId, person.id),
          isNull(transactions.deletedAt),
        ),
      )
      .orderBy(desc(transactions.dhakaDate), desc(transactions.occurredAt))
      .limit(100);

    return {
      person,
      loans: personLoans,
      history: txRows.map((r) => ({
        id: r.tx.id,
        type: r.tx.type,
        accountName: r.accountName,
        signedAmountMinor: r.tx.signedAmountMinor,
        currency: r.tx.currency,
        dhakaDate: r.tx.dhakaDate,
        note: r.tx.note,
      })),
      receivableBaseMinor,
      payableBaseMinor,
    };
  }, user);
}

export async function createLoan(
  input: {
    personId: string;
    direction: "receivable" | "payable";
    currency: CurrencyCode;
    principalMinor: number;
    isOpeningDue: boolean;
    accountId?: string | null;
    dhakaDate: string;
    dueDate?: string | null;
    note?: string;
    idempotencyKey?: string;
  },
  user?: AuthenticatedUser,
): Promise<
  | { ok: true; loan: LoanRecord }
  | { ok: false; reason: "PERSON_NOT_FOUND" | "ACCOUNT_NOT_FOUND" | "CURRENCY_MISMATCH" }
> {
  if (!Number.isSafeInteger(input.principalMinor) || input.principalMinor <= 0) {
    throw new Error("Principal must be a positive integer.");
  }

  return withUserDb(async (tx, userId) => {
    const person = (
      await tx
        .select()
        .from(people)
        .where(and(eq(people.userId, userId), eq(people.id, input.personId)))
        .limit(1)
    )[0];

    if (!person) {
      return { ok: false, reason: "PERSON_NOT_FOUND" };
    }

    let account: typeof accounts.$inferSelect | undefined;
    if (!input.isOpeningDue) {
      if (!input.accountId) {
        return { ok: false, reason: "ACCOUNT_NOT_FOUND" };
      }
      account = (
        await tx
          .select()
          .from(accounts)
          .where(
            and(eq(accounts.userId, userId), eq(accounts.id, input.accountId)),
          )
          .limit(1)
      )[0];

      if (!account) {
        return { ok: false, reason: "ACCOUNT_NOT_FOUND" };
      }
      if (account.currency !== input.currency) {
        return { ok: false, reason: "CURRENCY_MISMATCH" };
      }
    }

    const [createdLoan] = await tx
      .insert(loans)
      .values({
        userId,
        personId: person.id,
        direction: input.direction,
        currency: input.currency,
        principalMinor: input.principalMinor,
        isOpeningDue: input.isOpeningDue,
        dueDate: input.dueDate || null,
        note: input.note?.trim() || null,
        status: "open",
      })
      .returning();

    if (!createdLoan) {
      throw new Error("Failed to create loan.");
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "loan",
      entityId: createdLoan.id,
      action: "create",
      beforeJson: null,
      afterJson: createdLoan,
    });

    // Opening due does NOT create a transaction and does NOT affect account balances
    if (!input.isOpeningDue && account) {
      const { mainCurrency, usdRateMicros } = await getUserCurrencySettings(
        tx,
        userId,
      );

      const txType =
        input.direction === "receivable" ? "loan_given" : "loan_taken";
      const signedAmountMinor =
        input.direction === "receivable"
          ? -input.principalMinor
          : input.principalMinor;

      const { exchangeRateMicros, baseAmountMinor } = convertToMain(
        signedAmountMinor,
        account.currency,
        mainCurrency,
        usdRateMicros,
      );

      const occurredAt =
        input.dhakaDate === getDhakaDateString()
          ? new Date()
          : new Date(`${input.dhakaDate}T12:00:00+06:00`);

      const [createdTx] = await tx
        .insert(transactions)
        .values({
          userId,
          type: txType,
          accountId: account.id,
          personId: person.id,
          loanId: createdLoan.id,
          signedAmountMinor,
          currency: account.currency,
          exchangeRateMicros,
          baseAmountMinor,
          occurredAt,
          dhakaDate: input.dhakaDate,
          note:
            input.note?.trim() ||
            (input.direction === "receivable"
              ? `${person.name}-কে ধার দেওয়া`
              : `${person.name} থেকে ধার নেওয়া`),
          idempotencyKey: input.idempotencyKey || null,
        })
        .returning();

      if (createdTx) {
        await tx.insert(auditLog).values({
          userId,
          entityType: "transaction",
          entityId: createdTx.id,
          action: "create",
          beforeJson: null,
          afterJson: createdTx,
        });
      }
    }

    return { ok: true, loan: createdLoan };
  }, user);
}

/**
 * Records a partial or full principal repayment against a loan.
 * Strictly blocks any principal repayment exceeding the remaining principal balance.
 * Optional interest is recorded as a separate income (receivable) or expense (payable).
 */
export async function recordLoanRepayment(
  input: {
    loanId: string;
    accountId: string;
    principalRepaymentMinor: number;
    interestMinor?: number;
    dhakaDate: string;
    note?: string;
    idempotencyKey?: string;
  },
  user?: AuthenticatedUser,
): Promise<
  | { ok: true; remainingAfterMinor: number; settled: boolean }
  | {
      ok: false;
      reason:
        | "LOAN_NOT_FOUND"
        | "ACCOUNT_NOT_FOUND"
        | "CURRENCY_MISMATCH"
        | "OVERPAYMENT";
      remainingBeforeMinor?: number;
      currency?: CurrencyCode;
    }
> {
  if (
    !Number.isSafeInteger(input.principalRepaymentMinor) ||
    input.principalRepaymentMinor <= 0
  ) {
    throw new Error("Principal repayment must be a positive integer.");
  }
  const interestMinor = input.interestMinor ?? 0;
  if (!Number.isSafeInteger(interestMinor) || interestMinor < 0) {
    throw new Error("Interest must be a non-negative integer.");
  }

  return withUserDb(async (tx, userId) => {
    const loan = (
      await tx
        .select()
        .from(loans)
        .where(and(eq(loans.userId, userId), eq(loans.id, input.loanId)))
        .limit(1)
    )[0];

    if (!loan) {
      return { ok: false, reason: "LOAN_NOT_FOUND" };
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
      return { ok: false, reason: "ACCOUNT_NOT_FOUND" };
    }
    if (account.currency !== loan.currency) {
      return { ok: false, reason: "CURRENCY_MISMATCH" };
    }

    // Calculate already repaid principal in SQL inside the same transaction
    const repaidAgg = await tx
      .select({
        repaidSum: sql<string>`COALESCE(SUM(ABS(${transactions.signedAmountMinor})) FILTER (WHERE ${transactions.deletedAt} IS NULL AND ${transactions.type} IN ('loan_repayment_in', 'loan_repayment_out')), 0)`,
      })
      .from(transactions)
      .where(
        and(eq(transactions.userId, userId), eq(transactions.loanId, loan.id)),
      );

    const alreadyRepaidMinor = Number(repaidAgg[0]?.repaidSum ?? 0);
    const validation = validateLoanPrincipalRepayment({
      principalMinor: loan.principalMinor,
      alreadyRepaidMinor,
      repaymentMinor: input.principalRepaymentMinor,
    });

    if (!validation.ok) {
      return {
        ok: false,
        reason: "OVERPAYMENT",
        remainingBeforeMinor: validation.remainingBeforeMinor,
        currency: loan.currency,
      };
    }

    const { mainCurrency, usdRateMicros } = await getUserCurrencySettings(
      tx,
      userId,
    );

    const isReceivable = loan.direction === "receivable";
    const repayType = isReceivable ? "loan_repayment_in" : "loan_repayment_out";
    const signedPrincipal = isReceivable
      ? input.principalRepaymentMinor
      : -input.principalRepaymentMinor;

    const conv = convertToMain(
      signedPrincipal,
      account.currency,
      mainCurrency,
      usdRateMicros,
    );

    const occurredAt =
      input.dhakaDate === getDhakaDateString()
        ? new Date()
        : new Date(`${input.dhakaDate}T12:00:00+06:00`);

    const [principalTx] = await tx
      .insert(transactions)
      .values({
        userId,
        type: repayType,
        accountId: account.id,
        personId: loan.personId,
        loanId: loan.id,
        signedAmountMinor: signedPrincipal,
        currency: account.currency,
        exchangeRateMicros: conv.exchangeRateMicros,
        baseAmountMinor: conv.baseAmountMinor,
        occurredAt,
        dhakaDate: input.dhakaDate,
        note:
          input.note?.trim() ||
          (isReceivable ? "পাওনা টাকা ফেরত" : "দেনা পরিশোধ"),
        idempotencyKey: input.idempotencyKey || null,
      })
      .returning();

    if (principalTx) {
      await tx.insert(auditLog).values({
        userId,
        entityType: "transaction",
        entityId: principalTx.id,
        action: "create",
        beforeJson: null,
        afterJson: principalTx,
      });
    }

    // Optional interest is recorded as real income or expense
    if (interestMinor > 0) {
      const interestType = isReceivable ? "income" : "expense";
      const signedInterest = isReceivable ? interestMinor : -interestMinor;
      const interestConv = convertToMain(
        signedInterest,
        account.currency,
        mainCurrency,
        usdRateMicros,
      );

      const [interestTx] = await tx
        .insert(transactions)
        .values({
          userId,
          type: interestType,
          accountId: account.id,
          personId: loan.personId,
          loanId: loan.id,
          signedAmountMinor: signedInterest,
          currency: account.currency,
          exchangeRateMicros: interestConv.exchangeRateMicros,
          baseAmountMinor: interestConv.baseAmountMinor,
          occurredAt,
          dhakaDate: input.dhakaDate,
          note: isReceivable ? "ঋণের সুদ/অতিরিক্ত প্রাপ্তি" : "ঋণের সুদ/অতিরিক্ত প্রদান",
        })
        .returning();

      if (interestTx) {
        await tx.insert(auditLog).values({
          userId,
          entityType: "transaction",
          entityId: interestTx.id,
          action: "create",
          beforeJson: null,
          afterJson: interestTx,
        });
      }
    }

    const settled = validation.remainingAfterMinor === 0;
    if (settled) {
      const [updatedLoan] = await tx
        .update(loans)
        .set({ status: "settled", updatedAt: new Date() })
        .where(and(eq(loans.userId, userId), eq(loans.id, loan.id)))
        .returning();

      await tx.insert(auditLog).values({
        userId,
        entityType: "loan",
        entityId: loan.id,
        action: "update",
        beforeJson: loan,
        afterJson: updatedLoan,
      });
    }

    return {
      ok: true,
      remainingAfterMinor: validation.remainingAfterMinor,
      settled,
    };
  }, user);
}

export async function updatePerson(
  personId: string,
  input: { name: string; phone?: string; note?: string },
  user?: AuthenticatedUser,
): Promise<{ ok: boolean }> {
  return withUserDb(async (tx, userId) => {
    const where = and(eq(people.userId, userId), eq(people.id, personId));
    const existing = (await tx.select().from(people).where(where).limit(1))[0];
    if (!existing) return { ok: false };

    const [updated] = await tx
      .update(people)
      .set({
        name: input.name.trim(),
        phone: input.phone?.trim() || null,
        note: input.note?.trim() || null,
        updatedAt: new Date(),
      })
      .where(where)
      .returning();

    await tx.insert(auditLog).values({
      userId,
      entityType: "person",
      entityId: existing.id,
      action: "update",
      beforeJson: existing,
      afterJson: updated,
    });
    return { ok: true };
  }, user);
}

/**
 * Deletes a person who has no loans and no live transactions.
 * Trashed transactions are kept but detached from the person.
 */
export async function deletePerson(
  personId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: true } | { ok: false; reason: "NOT_FOUND" | "IN_USE" }> {
  return withUserDb(async (tx, userId) => {
    const where = and(eq(people.userId, userId), eq(people.id, personId));
    const existing = (
      await tx.select().from(people).where(where).limit(1).for("update")
    )[0];
    if (!existing) return { ok: false, reason: "NOT_FOUND" };

    const loanRow = await tx
      .select({ id: loans.id })
      .from(loans)
      .where(and(eq(loans.userId, userId), eq(loans.personId, personId)))
      .limit(1);
    const liveTx = await tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.personId, personId),
          isNull(transactions.deletedAt),
        ),
      )
      .limit(1);
    if (loanRow[0] || liveTx[0]) return { ok: false, reason: "IN_USE" };

    await tx
      .update(transactions)
      .set({ personId: null, updatedAt: new Date() })
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.personId, personId),
        ),
      );
    await tx.delete(people).where(where);

    await tx.insert(auditLog).values({
      userId,
      entityType: "person",
      entityId: existing.id,
      action: "hard_delete",
      beforeJson: existing,
      afterJson: null,
    });
    return { ok: true };
  }, user);
}

/**
 * Corrects a loan's principal, due date and note. The linked opening
 * transaction follows the new principal at its ORIGINAL exchange rate.
 */
export async function updateLoan(
  input: {
    loanId: string;
    principalMinor: number;
    dueDate?: string | null;
    note?: string;
  },
  user?: AuthenticatedUser,
): Promise<
  | { ok: true; personId: string }
  | { ok: false; reason: "NOT_FOUND" }
  | {
      ok: false;
      reason: "BELOW_REPAID";
      repaidMinor: number;
      currency: CurrencyCode;
    }
> {
  if (!Number.isSafeInteger(input.principalMinor) || input.principalMinor <= 0) {
    throw new Error("Principal must be a positive integer.");
  }

  return withUserDb(async (tx, userId) => {
    const where = and(eq(loans.userId, userId), eq(loans.id, input.loanId));
    const existing = (
      await tx.select().from(loans).where(where).limit(1).for("update")
    )[0];
    if (!existing) return { ok: false, reason: "NOT_FOUND" };

    const linked = await tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.loanId, existing.id),
        ),
      );
    const repaidMinor = linked
      .filter(
        (t) =>
          !t.deletedAt &&
          (t.type === "loan_repayment_in" || t.type === "loan_repayment_out"),
      )
      .reduce((sum, t) => sum + Math.abs(t.signedAmountMinor), 0);

    if (input.principalMinor < repaidMinor) {
      return {
        ok: false,
        reason: "BELOW_REPAID",
        repaidMinor,
        currency: existing.currency,
      };
    }

    const note = input.note?.trim() || null;
    const now = new Date();
    const [updated] = await tx
      .update(loans)
      .set({
        principalMinor: input.principalMinor,
        dueDate: input.dueDate || null,
        note,
        status: repaidMinor >= input.principalMinor ? "settled" : "open",
        updatedAt: now,
      })
      .where(where)
      .returning();
    await tx.insert(auditLog).values({
      userId,
      entityType: "loan",
      entityId: existing.id,
      action: "update",
      beforeJson: existing,
      afterJson: updated,
    });

    // A trashed opening transaction is updated too, so restoring it stays correct.
    for (const t of linked) {
      if (t.type !== "loan_given" && t.type !== "loan_taken") continue;
      const signed =
        t.type === "loan_given" ? -input.principalMinor : input.principalMinor;
      const [updatedTx] = await tx
        .update(transactions)
        .set({
          signedAmountMinor: signed,
          baseAmountMinor: convertToBaseMinor(signed, t.exchangeRateMicros),
          // Auto-generated notes stay; a removed custom note gets a plain label.
          note:
            note ??
            (t.note && t.note !== existing.note
              ? t.note
              : t.type === "loan_given"
                ? "ধার দেওয়া"
                : "ধার নেওয়া"),
          updatedAt: now,
        })
        .where(and(eq(transactions.userId, userId), eq(transactions.id, t.id)))
        .returning();
      await tx.insert(auditLog).values({
        userId,
        entityType: "transaction",
        entityId: t.id,
        action: "update",
        beforeJson: t,
        afterJson: updatedTx,
      });
    }

    return { ok: true, personId: existing.personId };
  }, user);
}

/**
 * Deletes a loan. Its live transactions (principal, repayments, interest) go to
 * Trash so balances return to what they were without the loan. They are detached
 * from the loan; restoreTransaction refuses loan movements without a loan.
 */
export async function deleteLoan(
  loanId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: true; personId: string } | { ok: false }> {
  return withUserDb(async (tx, userId) => {
    const where = and(eq(loans.userId, userId), eq(loans.id, loanId));
    const existing = (
      await tx.select().from(loans).where(where).limit(1).for("update")
    )[0];
    if (!existing) return { ok: false };

    const linked = await tx
      .select()
      .from(transactions)
      .where(
        and(eq(transactions.userId, userId), eq(transactions.loanId, loanId)),
      );
    const now = new Date();
    for (const t of linked) {
      const [updatedTx] = await tx
        .update(transactions)
        .set({ loanId: null, deletedAt: t.deletedAt ?? now, updatedAt: now })
        .where(and(eq(transactions.userId, userId), eq(transactions.id, t.id)))
        .returning();
      await tx.insert(auditLog).values({
        userId,
        entityType: "transaction",
        entityId: t.id,
        action: t.deletedAt ? "update" : "soft_delete",
        beforeJson: t,
        afterJson: updatedTx,
      });
    }

    await tx.delete(loans).where(where);
    await tx.insert(auditLog).values({
      userId,
      entityType: "loan",
      entityId: existing.id,
      action: "hard_delete",
      beforeJson: existing,
      afterJson: null,
    });
    return { ok: true, personId: existing.personId };
  }, user);
}
