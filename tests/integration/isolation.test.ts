import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  accounts,
  categories,
  pushSubscriptions,
  transactions,
  users,
} from "@/db/schema";
import { getPool } from "@/db";
import {
  withUserIdTransaction,
  type AuthenticatedUser,
} from "@/dal/context";
import {
  createAccount,
  getAccountWithBalanceById,
  listAccountsWithBalances,
  reconcileAccountBalance,
  setAccountArchived,
  updateAccount,
} from "@/dal/accounts";
import {
  createCategory,
  deleteCategoryIfUnused,
  listCategoriesWithUsage,
  mergeCategories,
  setCategoryArchived,
  updateCategory,
} from "@/dal/categories";
import { completeOnboarding } from "@/dal/onboarding";
import {
  createSingleTransaction,
  createTransferTransaction,
  getFrequentTemplates,
  getTransactionById,
  listTransactionsFiltered,
  permanentlyDeleteTransaction,
  restoreTransaction,
  softDeleteTransaction,
  updateSingleTransaction,
} from "@/dal/transactions";
import { getDashboardData } from "@/dal/dashboard";
import { getInsights } from "@/dal/insights";
import {
  listPushSubscriptions,
  removePushSubscriptions,
  savePushSubscription,
} from "@/dal/push";
import { addDays } from "@/domain/insights";
import { getDhakaDateString } from "@/domain/timezone";
import {
  createLoan,
  createPerson,
  deleteLoan,
  deletePerson,
  getLoansOverview,
  getPersonLedger,
  recordLoanRepayment,
  updateLoan,
  updatePerson,
} from "@/dal/loans";
import {
  copyBudgetsFromLastMonth,
  getMonthlyBudgets,
  upsertBudget,
} from "@/dal/budgets";
import {
  createRecurringRule,
  deleteRecurringRule,
  listRecurringRules,
  processRecurringOccurrence,
  updateRecurringRule,
} from "@/dal/recurring";
import {
  createSavingsGoal,
  deleteSavingsGoal,
  listSavingsGoals,
  setGoalAllocation,
  updateSavingsGoal,
} from "@/dal/goals";
import {
  getAccountStatement,
  getPeriodReport,
  listTransactionsForCsvExport,
} from "@/dal/reports";
import { exportUserBackupJson, restoreUserBackupJson } from "@/dal/backup";
import {
  deleteAttachmentById,
  getAttachmentById,
  uploadTransactionReceipt,
} from "@/dal/attachments";

import {
  cancelAccountDeletion,
  getDeletionCheck,
  getPurgeDate,
  scheduleAccountDeletion,
} from "@/dal/account-deletion";
import { purgeExpiredUsers } from "@/dal/purge";
import * as storage from "@/lib/storage";
import { GET as purgeCron } from "@/app/api/cron/purge/route";
import { NextRequest } from "next/server";

config({ path: ".env.local" });
config({ path: ".env" });

const hasDbUrl = Boolean(process.env.DATABASE_URL);

async function canConnectToDb(): Promise<boolean> {
  if (!hasDbUrl) return false;
  try {
    const client = await getPool().connect();
    await client.query("SELECT 1");
    client.release();
    return true;
  } catch {
    return false;
  }
}

const dbReady = await canConnectToDb();

describe.runIf(dbReady)(
  "Two-user isolation & PostgreSQL RLS (Phase 2: Accounts & Categories)",
  () => {

  let userA: AuthenticatedUser;
  let userB: AuthenticatedUser;
  let userAAccountId: string;
  let userACategoryId: string;
  let userBCategoryId: string;

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const pool = getPool();

    const resA = await pool.query<{ id: string; name: string; email: string }>(
      `INSERT INTO "users" ("name", "email", "email_verified", "role", "status")
       VALUES ($1, $2, true, 'user', 'active')
       RETURNING "id", "name", "email"`,
      ["Test User A", `isolation-a-${suffix}@test.local`],
    );
    const resB = await pool.query<{ id: string; name: string; email: string }>(
      `INSERT INTO "users" ("name", "email", "email_verified", "role", "status")
       VALUES ($1, $2, true, 'user', 'active')
       RETURNING "id", "name", "email"`,
      ["Test User B", `isolation-b-${suffix}@test.local`],
    );

    const rowA = resA.rows[0]!;
    const rowB = resB.rows[0]!;

    userA = {
      id: rowA.id,
      name: rowA.name,
      email: rowA.email,
      emailVerified: true,
      role: "user",
      status: "active",
      deletedAt: null,
    };
    userB = {
      id: rowB.id,
      name: rowB.name,
      email: rowB.email,
      emailVerified: true,
      role: "user",
      status: "active",
      deletedAt: null,
    };

    await completeOnboarding(
      {
        mainCurrency: "BDT",
        defaultUsdRateMicros: 120_000_000,
        digitStyle: "bn",
        initialAccounts: [
          {
            name: "User A Cash",
            type: "cash",
            currency: "BDT",
            openingBalanceMinor: 500_000,
          },
        ],
      },
      userA,
    );

    const accA = await createAccount(
      {
        name: "User A Bank",
        type: "bank",
        currency: "BDT",
        openingBalanceMinor: 1_000_000,
        openingDate: "2026-12-31",
      },
      userA,
    );
    userAAccountId = accA.id;

    const catA = await createCategory(
      { name: "User A Secret Cat", kind: "expense" },
      userA,
    );
    userACategoryId = catA.id;

    const catB = await createCategory(
      { name: "User B Cat", kind: "expense" },
      userB,
    );
    userBCategoryId = catB.id;
  }, 30_000);

  afterAll(async () => {
    const pool = getPool();
    if (userA?.id) {
      await pool.query(`DELETE FROM "users" WHERE "id" = $1`, [userA.id]);
    }
    if (userB?.id) {
      await pool.query(`DELETE FROM "users" WHERE "id" = $1`, [userB.id]);
    }
  }, 30_000);

  it("blocks User B from reading, editing, archiving, or reconciling User A's account", async () => {
    const foundByB = await getAccountWithBalanceById(userAAccountId, userB);
    expect(foundByB).toBeNull();

    const updatedByB = await updateAccount(
      userAAccountId,
      {
        name: "Hacked Name",
        type: "bank",
        openingBalanceMinor: 0,
        openingDate: "2026-12-31",
      },
      userB,
    );
    expect(updatedByB).toBeNull();

    const archivedByB = await setAccountArchived(userAAccountId, true, userB);
    expect(archivedByB).toBeNull();

    const reconciledByB = await reconcileAccountBalance(
      { accountId: userAAccountId, realBalanceMinor: 9_999_999 },
      userB,
    );
    expect(reconciledByB.found).toBe(false);

    // Verify User A's account is completely untouched
    const stillA = await getAccountWithBalanceById(userAAccountId, userA);
    expect(stillA?.name).toBe("User A Bank");
    expect(stillA?.currentBalanceMinor).toBe(1_000_000);
    expect(stillA?.isArchived).toBe(false);
  });

  it("blocks User B from editing, archiving, merging, or deleting User A's category", async () => {
    const upd = await updateCategory(
      userACategoryId,
      { name: "Hacked Cat" },
      userB,
    );
    expect(upd).toBeNull();

    const arch = await setCategoryArchived(userACategoryId, true, userB);
    expect(arch).toBeNull();

    const del = await deleteCategoryIfUnused(userACategoryId, userB);
    expect(del).toEqual({ ok: false, reason: "NOT_FOUND" });

    const merge = await mergeCategories(
      userACategoryId,
      userBCategoryId,
      userB,
    );
    expect(merge).toEqual({ ok: false, reason: "NOT_FOUND" });
  });

  it("enforces PostgreSQL RLS even when a query forgets the WHERE user_id filter", async () => {
    const accountsSeenByB = await withUserIdTransaction(userB.id, async (tx) =>
      // Intentionally NO WHERE clause — RLS MUST filter out all of User A's rows!
      tx.select().from(accounts),
    );
    expect(accountsSeenByB.some((a) => a.userId === userA.id)).toBe(false);

    const categoriesSeenByB = await withUserIdTransaction(
      userB.id,
      async (tx) => tx.select().from(categories),
    );
    expect(categoriesSeenByB.some((c) => c.userId === userA.id)).toBe(false);
  });

  it("enforces database composite FK against linking User B's record to User A's account/category", async () => {
    await expect(
      withUserIdTransaction(userB.id, async (tx) => {
        await tx.insert(transactions).values({
          userId: userB.id,
          type: "expense",
          accountId: userAAccountId, // Belongs to User A!
          signedAmountMinor: -10_000,
          currency: "BDT",
          exchangeRateMicros: 1_000_000,
          baseAmountMinor: -10_000,
          occurredAt: new Date(),
          dhakaDate: "2026-12-31",
        });
      }),
    ).rejects.toThrow();

    await expect(
      withUserIdTransaction(userB.id, async (tx) => {
        await tx.insert(categories).values({
          userId: userB.id,
          parentId: userACategoryId, // Belongs to User A!
          name: "Cross User Sub",
          kind: "expense",
        });
      }),
    ).rejects.toThrow();
  });

  it("isolates concurrent requests from User A and User B on the same pool", async () => {
    const [listA, listB, catsA, catsB] = await Promise.all([
      listAccountsWithBalances(userA),
      listAccountsWithBalances(userB),
      listCategoriesWithUsage(userA),
      listCategoriesWithUsage(userB),
    ]);

    expect(listA.length).toBeGreaterThanOrEqual(2);
    expect(listA.every((a) => a.userId === userA.id)).toBe(true);
    expect(listB.every((a) => a.userId === userB.id)).toBe(true);
    expect(listB.some((a) => a.id === userAAccountId)).toBe(false);

    expect(catsA.every((c) => c.userId === userA.id)).toBe(true);
    expect(catsB.every((c) => c.userId === userB.id)).toBe(true);
    expect(catsB.some((c) => c.id === userACategoryId)).toBe(false);
  });

  it("reconciles User A's account and updates derived balance accurately", async () => {
    const res = await reconcileAccountBalance(
      {
        accountId: userAAccountId,
        realBalanceMinor: 1_150_000,
        note: "Test reconcile",
      },
      userA,
    );
    expect(res.found).toBe(true);
    expect(res.adjusted).toBe(true);
    expect(res.diffMinor).toBe(150_000);

    const updated = await getAccountWithBalanceById(userAAccountId, userA);
    expect(updated?.currentBalanceMinor).toBe(1_150_000);
  });

  it("Phase 3: prevents double-submit duplicates via idempotencyKey and isolates transactions between users", async () => {
    const idemKey = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const first = await createSingleTransaction(
      {
        type: "expense",
        accountId: userAAccountId,
        categoryId: userACategoryId,
        amountMinor: 50_000,
        dhakaDate: "2026-12-31",
        note: "Double tap test",
        idempotencyKey: idemKey,
      },
      userA,
    );
    const second = await createSingleTransaction(
      {
        type: "expense",
        accountId: userAAccountId,
        categoryId: userACategoryId,
        amountMinor: 50_000,
        dhakaDate: "2026-12-31",
        note: "Double tap test",
        idempotencyKey: idemKey,
      },
      userA,
    );

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.transaction.id).toBe(first.transaction.id);

    // User B cannot read, edit, soft-delete, restore, or purge User A's transaction
    expect(await getTransactionById(first.transaction.id, userB)).toBeNull();
    expect(
      await updateSingleTransaction(
        first.transaction.id,
        {
          accountId: userAAccountId,
          amountMinor: 100,
          dhakaDate: "2026-12-31",
        },
        userB,
      ),
    ).toBeNull();
    expect(
      (await softDeleteTransaction(first.transaction.id, userB)).ok,
    ).toBe(false);
    expect(
      (await restoreTransaction(first.transaction.id, userB)).ok,
    ).toBe(false);
    expect(
      (await permanentlyDeleteTransaction(first.transaction.id, userB)).ok,
    ).toBe(false);

    // Soft-delete & restore for User A works cleanly and updates derived balance
    const balBefore = (await getAccountWithBalanceById(userAAccountId, userA))!
      .currentBalanceMinor;
    await softDeleteTransaction(first.transaction.id, userA);
    const balDeleted = (await getAccountWithBalanceById(userAAccountId, userA))!
      .currentBalanceMinor;
    expect(balDeleted).toBe(balBefore + 50_000);

    await restoreTransaction(first.transaction.id, userA);
    const balRestored = (await getAccountWithBalanceById(userAAccountId, userA))!
      .currentBalanceMinor;
    expect(balRestored).toBe(balBefore);
  });

  it("Phase 3: USD -> BDT transfer with fee updates both accounts and counts only fee as expense", async () => {
    const usdAcc = await createAccount(
      {
        name: "User A Payoneer",
        type: "payoneer",
        currency: "USD",
        openingBalanceMinor: 50_000, // $500.00
        openingDate: "2026-12-31",
      },
      userA,
    );

    const bdtBefore = (await getAccountWithBalanceById(userAAccountId, userA))!
      .currentBalanceMinor;

    await createTransferTransaction(
      {
        fromAccountId: usdAcc.id,
        toAccountId: userAAccountId,
        sentAmountMinor: 10_000, // $100.00
        receivedAmountMinor: 1_200_000, // ৳12,000.00
        feeMinor: 200, // $2.00 fee -> ৳240.00 expense
        dhakaDate: "2026-12-31",
      },
      userA,
    );

    const usdAfter = (await getAccountWithBalanceById(usdAcc.id, userA))!
      .currentBalanceMinor;
    const bdtAfter = (await getAccountWithBalanceById(userAAccountId, userA))!
      .currentBalanceMinor;

    // $500 - $100 - $2 fee = $398.00 (39,800 cents)
    expect(usdAfter).toBe(39_800);
    // BDT increased by exact received ৳12,000.00
    expect(bdtAfter).toBe(bdtBefore + 1_200_000);

    const filtered = await listTransactionsFiltered(
      { accountId: usdAcc.id },
      userA,
    );
    // Only the $2.00 fee (৳240.00 = 24,000 paisa) is counted as expense; transfer legs excluded!
    expect(filtered.totals.incomeBaseMinor).toBe(0);
    expect(filtered.totals.expenseBaseMinor).toBe(24_000);
  });

  it("Phase 4: isolates Dashboard totals between User A and User B and matches filtered period totals", async () => {
    const [dashA, dashB] = await Promise.all([
      getDashboardData(userA),
      getDashboardData(userB),
    ]);

    // User B must see zero of User A's accounts, balances, or transactions
    expect(dashB.accounts.some((a) => a.id === userAAccountId)).toBe(false);
    expect(dashB.latestTransactions.length).toBe(0);
    expect(dashB.thisMonth.incomeBaseMinor).toBe(0);
    expect(dashB.thisMonth.expenseBaseMinor).toBe(0);

    // User A's Dashboard this-month totals MUST exactly equal filtered list totals for the same period
    const filteredSamePeriod = await listTransactionsFiltered(
      {
        fromDate: dashA.currentPeriodStart,
        toDate: dashA.currentPeriodEnd,
      },
      userA,
    );
    expect(dashA.thisMonth.incomeBaseMinor).toBe(
      filteredSamePeriod.totals.incomeBaseMinor,
    );
    expect(dashA.thisMonth.expenseBaseMinor).toBe(
      filteredSamePeriod.totals.expenseBaseMinor,
    );
    expect(dashA.thisMonth.netBaseMinor).toBe(
      filteredSamePeriod.totals.netBaseMinor,
    );
  });

  it("Phase 5: enforces opening due, partial repayment, strict overpayment block, interest as income, and two-user loan isolation", async () => {
    const personA = await createPerson({ name: "Karim Bhai" }, userA);

    // 1. Opening due does NOT change account balance
    const balBeforeOpening = (await getAccountWithBalanceById(
      userAAccountId,
      userA,
    ))!.currentBalanceMinor;

    const openingLoanRes = await createLoan(
      {
        personId: personA.id,
        direction: "receivable",
        currency: "BDT",
        principalMinor: 50_000, // ৳500
        isOpeningDue: true,
        dhakaDate: "2026-12-31",
      },
      userA,
    );
    expect(openingLoanRes.ok).toBe(true);
    const balAfterOpening = (await getAccountWithBalanceById(
      userAAccountId,
      userA,
    ))!.currentBalanceMinor;
    expect(balAfterOpening).toBe(balBeforeOpening);

    // 2. Partial repayment (৳200) + Overpayment attempt (৳350 > ৳300 remaining) strictly blocked!
    const loanId = openingLoanRes.ok ? openingLoanRes.loan.id : "";
    const partialRes = await recordLoanRepayment(
      {
        loanId,
        accountId: userAAccountId,
        principalRepaymentMinor: 20_000,
        dhakaDate: "2026-12-31",
      },
      userA,
    );
    expect(partialRes).toEqual({
      ok: true,
      remainingAfterMinor: 30_000,
      settled: false,
    });

    const overpayRes = await recordLoanRepayment(
      {
        loanId,
        accountId: userAAccountId,
        principalRepaymentMinor: 35_000,
        dhakaDate: "2026-12-31",
      },
      userA,
    );
    expect(overpayRes.ok).toBe(false);
    if (!overpayRes.ok) {
      expect(overpayRes.reason).toBe("OVERPAYMENT");
      expect(overpayRes.remainingBeforeMinor).toBe(30_000);
    }

    // 3. Final repayment (৳300) + interest (৳25) settles loan
    const finalRes = await recordLoanRepayment(
      {
        loanId,
        accountId: userAAccountId,
        principalRepaymentMinor: 30_000,
        interestMinor: 2_500,
        dhakaDate: "2026-12-31",
      },
      userA,
    );
    expect(finalRes).toEqual({
      ok: true,
      remainingAfterMinor: 0,
      settled: true,
    });

    // 4. Two-user isolation: User B cannot see User A's person ledger, create a loan on User A's person, or repay User A's loan
    expect(await getPersonLedger(personA.id, userB)).toBeNull();
    const crossLoan = await createLoan(
      {
        personId: personA.id,
        direction: "receivable",
        currency: "BDT",
        principalMinor: 10_000,
        isOpeningDue: true,
        dhakaDate: "2026-12-31",
      },
      userB,
    );
    expect(crossLoan.ok).toBe(false);

    const crossRepay = await recordLoanRepayment(
      {
        loanId,
        accountId: userAAccountId,
        principalRepaymentMinor: 1_000,
        dhakaDate: "2026-12-31",
      },
      userB,
    );
    expect(crossRepay.ok).toBe(false);
  });

  it("Phase 6: enforces recurring double-confirm block, shared savings goal balance cap, budgets copy, and two-user isolation", async () => {
    // 1. Budgets + copy from previous month + two-user isolation
    await upsertBudget(
      { month: "2026-11", categoryId: null, limitMinor: 2_000_000 },
      userA,
    );
    const copied = await copyBudgetsFromLastMonth("2026-12", userA);
    expect(copied.copiedCount).toBe(1);

    const bBudgets = await getMonthlyBudgets("2026-12", userB);
    expect(bBudgets.overall).toBeNull();

    // 2. Recurring: same dueDate confirmed twice MUST fail on 2nd attempt
    const ruleRes = await createRecurringRule(
      {
        title: "Internet Bill",
        type: "expense",
        accountId: userAAccountId,
        amountMinor: 100_000,
        frequency: "monthly",
        nextDueDate: "2026-12-15",
      },
      userA,
    );
    expect(ruleRes.ok).toBe(true);
    const ruleId = ruleRes.ok ? ruleRes.rule.id : "";

    const firstConfirm = await processRecurringOccurrence(
      { ruleId, dueDate: "2026-12-15", action: "confirm" },
      userA,
    );
    expect(firstConfirm.ok).toBe(true);

    const secondConfirm = await processRecurringOccurrence(
      { ruleId, dueDate: "2026-12-15", action: "confirm" },
      userA,
    );
    expect(secondConfirm).toEqual({ ok: false, reason: "ALREADY_PROCESSED" });

    // User B cannot confirm/skip User A's recurring rule
    const crossConfirm = await processRecurringOccurrence(
      { ruleId, dueDate: "2027-01-15", action: "confirm" },
      userB,
    );
    expect(crossConfirm).toEqual({ ok: false, reason: "NOT_FOUND" });

    // 3. Savings goals sharing one account cannot allocate more than account balance
    const savAcc = await createAccount(
      {
        name: "User A Savings",
        type: "savings",
        currency: "BDT",
        openingBalanceMinor: 100_000, // ৳1,000
        openingDate: "2026-12-31",
      },
      userA,
    );

    const g1 = await createSavingsGoal(
      { name: "Goal 1", accountId: savAcc.id, targetMinor: 200_000 },
      userA,
    );
    const g2 = await createSavingsGoal(
      { name: "Goal 2", accountId: savAcc.id, targetMinor: 200_000 },
      userA,
    );
    expect(g1.ok && g2.ok).toBe(true);

    const alloc1 = await setGoalAllocation(
      { goalId: g1.ok ? g1.goalId : "", allocatedMinor: 70_000 },
      userA,
    );
    expect(alloc1).toEqual({ ok: true });

    // Allocating ৳400 to Goal 2 when only ৳300 remains unallocated MUST be blocked!
    const alloc2Over = await setGoalAllocation(
      { goalId: g2.ok ? g2.goalId : "", allocatedMinor: 40_000 },
      userA,
    );
    expect(alloc2Over.ok).toBe(false);
    if (!alloc2Over.ok) {
      expect(alloc2Over.reason).toBe("EXCEEDS_ACCOUNT_BALANCE");
      expect(alloc2Over.availableMinor).toBe(30_000);
    }

    // User B cannot allocate to User A's goal
    const crossAlloc = await setGoalAllocation(
      { goalId: g1.ok ? g1.goalId : "", allocatedMinor: 10_000 },
      userB,
    );
    expect(crossAlloc).toEqual({ ok: false, reason: "NOT_FOUND" });
  });

  it("Phase 7: Report totals match Dashboard totals, statement running balance matches derived balance, and User B is isolated", async () => {
    const dashA = await getDashboardData(userA);
    const reportA = await getPeriodReport(
      {
        mode: "custom",
        fromDate: dashA.currentPeriodStart,
        toDate: dashA.currentPeriodEnd,
      },
      userA,
    );

    expect(reportA.current.incomeBaseMinor).toBe(
      dashA.thisMonth.incomeBaseMinor,
    );
    expect(reportA.current.expenseBaseMinor).toBe(
      dashA.thisMonth.expenseBaseMinor,
    );
    expect(reportA.current.netBaseMinor).toBe(dashA.thisMonth.netBaseMinor);

    const accA = await getAccountWithBalanceById(userAAccountId, userA);
    const stmtA = await getAccountStatement(
      {
        accountId: userAAccountId,
        fromDate: "2026-01-01",
        toDate: "2027-12-31",
      },
      userA,
    );
    expect(stmtA).not.toBeNull();
    expect(stmtA?.closingBalanceMinor).toBe(accA?.currentBalanceMinor);

    // User B cannot access User A's account statement or CSV rows
    const stmtCross = await getAccountStatement(
      {
        accountId: userAAccountId,
        fromDate: "2026-01-01",
        toDate: "2027-12-31",
      },
      userB,
    );
    expect(stmtCross).toBeNull();

    const csvB = await listTransactionsForCsvExport(
      { accountId: userAAccountId },
      userB,
    );
    expect(csvB.length).toBe(0);
  });

  it("Phase 8: receipt isolation + JSON export then restore into empty account gives identical totals", async () => {
    // 1. Receipt attachment isolation
    const txRes = await createSingleTransaction(
      {
        type: "expense",
        accountId: userAAccountId,
        amountMinor: 15_000,
        dhakaDate: "2026-12-31",
        note: "Receipt test",
      },
      userA,
    );

    const uploadRes = await uploadTransactionReceipt(
      {
        transactionId: txRes.transaction.id,
        mimeType: "image/png",
        bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      },
      userA,
    );
    expect(uploadRes.ok).toBe(true);
    const attId = uploadRes.ok ? uploadRes.attachment.id : "";

    // User B cannot view or delete User A's receipt
    expect(await getAttachmentById(attId, userB)).toBeNull();
    expect(await deleteAttachmentById(attId, userB)).toEqual({ ok: false });

    // Cleanup receipt as User A
    expect(await deleteAttachmentById(attId, userA)).toEqual({ ok: true });

    // 2. Export User A's backup and restore into a brand-new empty User C
    const dashBefore = await getDashboardData(userA);
    const backup = await exportUserBackupJson(userA);

    const pool = getPool();
    const resC = await pool.query<{ id: string; name: string; email: string }>(
      `INSERT INTO "users" ("name", "email", "email_verified", "role", "status")
       VALUES ($1, $2, true, 'user', 'active')
       RETURNING "id", "name", "email"`,
      ["Restore User C", `restore-c-${Date.now()}@test.local`],
    );
    const rowC = resC.rows[0]!;
    const userC: AuthenticatedUser = {
      id: rowC.id,
      name: rowC.name,
      email: rowC.email,
      emailVerified: true,
      role: "user",
      status: "active",
      deletedAt: null,
    };

    try {
      const restored = await restoreUserBackupJson(backup, userC);
      expect(restored.ok).toBe(true);

      const dashRestored = await getDashboardData(userC);
      expect(dashRestored.totalBalanceBaseMinor).toBe(
        dashBefore.totalBalanceBaseMinor,
      );
      expect(dashRestored.netWorth.netWorthMinor).toBe(
        dashBefore.netWorth.netWorthMinor,
      );
      expect(dashRestored.thisMonth.incomeBaseMinor).toBe(
        dashBefore.thisMonth.incomeBaseMinor,
      );
      expect(dashRestored.thisMonth.expenseBaseMinor).toBe(
        dashBefore.thisMonth.expenseBaseMinor,
      );
    } finally {
      await pool.query(`DELETE FROM "users" WHERE "id" = $1`, [userC.id]);
    }
  });

  it("edits and deletes loans and people, keeping balances right and users isolated", async () => {
    const balance = async () =>
      (await getAccountWithBalanceById(userAAccountId, userA))!
        .currentBalanceMinor;
    const start = await balance();
    const person = await createPerson({ name: "Rafiq" }, userA);
    const created = await createLoan(
      {
        personId: person.id,
        direction: "receivable",
        currency: "BDT",
        principalMinor: 100_000,
        isOpeningDue: false,
        accountId: userAAccountId,
        dhakaDate: "2026-12-30",
      },
      userA,
    );
    if (!created.ok) throw new Error("loan not created");
    const loanId = created.loan.id;
    expect(await balance()).toBe(start - 100_000);

    // User B can change nothing
    expect(
      await updateLoan({ loanId, principalMinor: 1 }, userB),
    ).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(await deleteLoan(loanId, userB)).toEqual({ ok: false });
    expect(await updatePerson(person.id, { name: "X" }, userB)).toEqual({
      ok: false,
    });
    expect(await deletePerson(person.id, userB)).toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });

    // Editing the principal moves the balance with it
    const edited = await updateLoan({ loanId, principalMinor: 60_000 }, userA);
    expect(edited.ok).toBe(true);
    expect(await balance()).toBe(start - 60_000);

    await recordLoanRepayment(
      {
        loanId,
        accountId: userAAccountId,
        principalRepaymentMinor: 20_000,
        interestMinor: 1_000,
        dhakaDate: "2026-12-31",
      },
      userA,
    );
    expect(
      await updateLoan({ loanId, principalMinor: 19_999 }, userA),
    ).toMatchObject({ ok: false, reason: "BELOW_REPAID", repaidMinor: 20_000 });

    // Status follows the corrected principal in both directions
    await updateLoan({ loanId, principalMinor: 20_000 }, userA);
    expect((await getPersonLedger(person.id, userA))!.loans[0]!.status).toBe(
      "settled",
    );
    await updateLoan({ loanId, principalMinor: 50_000 }, userA);
    const ledger = (await getPersonLedger(person.id, userA))!;
    expect(ledger.loans[0]).toMatchObject({
      status: "open",
      remainingMinor: 30_000,
    });

    expect(await deletePerson(person.id, userA)).toEqual({
      ok: false,
      reason: "IN_USE",
    });
    const principalTx = ledger.history.find((h) => h.type === "loan_given")!;

    // Deleting the loan removes its whole effect, and it cannot half come back
    expect((await deleteLoan(loanId, userA)).ok).toBe(true);
    expect(await balance()).toBe(start);
    expect(await restoreTransaction(principalTx.id, userA)).toMatchObject({
      ok: false,
      reason: "LOAN_DELETED",
    });
    expect(await balance()).toBe(start);

    expect(await deletePerson(person.id, userA)).toEqual({ ok: true });
    expect(await getPersonLedger(person.id, userA)).toBeNull();
  });

  it("keeps the original exchange rate when a USD loan is corrected", async () => {
    const usd = await createAccount(
      {
        name: "User A USD",
        type: "payoneer",
        currency: "USD",
        openingBalanceMinor: 100_000,
        openingDate: "2026-12-01",
      },
      userA,
    );
    const person = await createPerson({ name: "Sumon" }, userA);
    const created = await createLoan(
      {
        personId: person.id,
        direction: "payable",
        currency: "USD",
        principalMinor: 10_000,
        isOpeningDue: false,
        accountId: usd.id,
        dhakaDate: "2026-12-30",
      },
      userA,
    );
    if (!created.ok) throw new Error("loan not created");
    const txId = (await getPersonLedger(person.id, userA))!.history[0]!.id;
    const readTx = () =>
      withUserIdTransaction(userA.id, async (tx) =>
        (await tx.select().from(transactions).where(eq(transactions.id, txId)))[0]!,
      );
    const before = await readTx();
    await updateLoan(
      { loanId: created.loan.id, principalMinor: 20_000 },
      userA,
    );
    const after = await readTx();
    expect(after.exchangeRateMicros).toBe(before.exchangeRateMicros);
    expect(after.signedAmountMinor).toBe(20_000);
    expect(after.baseAmountMinor).toBe(before.baseAmountMinor * 2);
    await deleteLoan(created.loan.id, userA);
    await deletePerson(person.id, userA);
  });

  it("edits and deletes recurring items and goals, isolated per user", async () => {
    const ruleInput = {
      title: "Rent",
      type: "expense" as const,
      accountId: userAAccountId,
      amountMinor: 50_000,
      frequency: "monthly" as const,
      nextDueDate: "2026-10-31",
    };
    const rule = await createRecurringRule(ruleInput, userA);
    if (!rule.ok) throw new Error("rule not created");
    const ruleId = rule.rule.id;
    const confirmed = await processRecurringOccurrence(
      { ruleId, dueDate: "2026-10-31", action: "confirm" },
      userA,
    );
    const readRule = async () =>
      (await listRecurringRules(userA)).find((r) => r.id === ruleId);
    expect((await readRule())!.nextDueDate).toBe("2026-11-30");

    expect(await updateRecurringRule(ruleId, ruleInput, userB)).toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });
    expect(await deleteRecurringRule(ruleId, userB)).toEqual({ ok: false });
    expect(
      await updateRecurringRule(
        ruleId,
        { ...ruleInput, categoryId: userBCategoryId },
        userA,
      ),
    ).toEqual({ ok: false, reason: "INVALID_REFS" });
    expect(await updateRecurringRule(ruleId, ruleInput, userA)).toEqual({
      ok: false,
      reason: "DATE_ALREADY_PROCESSED",
    });

    // An amount-only edit keeps the 31st as the schedule day
    expect(
      await updateRecurringRule(
        ruleId,
        { ...ruleInput, amountMinor: 55_000, nextDueDate: "2026-11-30" },
        userA,
      ),
    ).toEqual({ ok: true });
    expect(await readRule()).toMatchObject({
      amountMinor: 55_000,
      dayOfMonth: 31,
    });

    // Confirmed transactions survive deleting the rule
    expect(await deleteRecurringRule(ruleId, userA)).toEqual({ ok: true });
    expect(await readRule()).toBeUndefined();
    const txId = confirmed.ok ? confirmed.transactionId! : "";
    expect(await getTransactionById(txId, userA)).not.toBeNull();

    const goal = await createSavingsGoal(
      { name: "Laptop", accountId: userAAccountId, targetMinor: 90_000 },
      userA,
    );
    if (!goal.ok) throw new Error("goal not created");
    const { goalId } = goal;
    await setGoalAllocation({ goalId, allocatedMinor: 1_000 }, userA);
    const other = await createAccount(
      {
        name: "User A Other",
        type: "savings",
        currency: "BDT",
        openingBalanceMinor: 0,
        openingDate: "2026-12-01",
      },
      userA,
    );
    const goalInput = {
      goalId,
      name: "Phone",
      accountId: other.id,
      targetMinor: 80_000,
    };
    expect(await updateSavingsGoal(goalInput, userB)).toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });
    expect(await deleteSavingsGoal(goalId, userB)).toEqual({ ok: false });
    expect(await updateSavingsGoal(goalInput, userA)).toEqual({
      ok: false,
      reason: "HAS_ALLOCATION",
    });
    await setGoalAllocation({ goalId, allocatedMinor: 0 }, userA);
    expect(await updateSavingsGoal(goalInput, userA)).toEqual({ ok: true });
    const goals = await listSavingsGoals(userA);
    expect(goals.find((g) => g.id === goalId)).toMatchObject({
      name: "Phone",
      accountId: other.id,
      targetMinor: 80_000,
    });
    await setGoalAllocation({ goalId, allocatedMinor: 0 }, userA);
    expect(await deleteSavingsGoal(goalId, userA)).toEqual({ ok: true });
  });

  it("reopens a settled loan when its repayment is deleted, and blocks restoring into overpayment", async () => {
    const before = (await getDashboardData(userA)).dues;
    const person = await createPerson({ name: "Jamal" }, userA);
    const created = await createLoan(
      {
        personId: person.id,
        direction: "receivable",
        currency: "BDT",
        principalMinor: 40_000,
        isOpeningDue: true,
        dhakaDate: "2026-12-01",
        dueDate: "2026-12-10",
      },
      userA,
    );
    if (!created.ok) throw new Error("loan not created");
    const repay = () =>
      recordLoanRepayment(
        {
          loanId: created.loan.id,
          accountId: userAAccountId,
          principalRepaymentMinor: 40_000,
          dhakaDate: "2026-12-05",
        },
        userA,
      );
    const ledger = async () => (await getPersonLedger(person.id, userA))!;
    const due = async () =>
      (await getDashboardData(userA)).dues.receivablesBaseMinor -
      before.receivablesBaseMinor;

    expect(await repay()).toMatchObject({ ok: true, settled: true });
    expect(await due()).toBe(0);
    const repaymentId = (await ledger()).history[0]!.id;

    await softDeleteTransaction(repaymentId, userA);
    expect((await ledger()).loans[0]).toMatchObject({
      status: "open",
      remainingMinor: 40_000,
      isOverdue: true,
    });
    expect((await ledger()).receivableBaseMinor).toBe(40_000);
    expect(await due()).toBe(40_000);
    const overview = await getLoansOverview(userA);
    expect(overview.overdueLoans.some((l) => l.id === created.loan.id)).toBe(
      true,
    );

    // Restoring settles it again
    expect((await restoreTransaction(repaymentId, userA)).ok).toBe(true);
    expect((await ledger()).loans[0]!.status).toBe("settled");
    expect(await due()).toBe(0);

    // Repaid again after deletion: the old repayment cannot come back on top
    await softDeleteTransaction(repaymentId, userA);
    expect(await repay()).toMatchObject({ ok: true, settled: true });
    expect(await restoreTransaction(repaymentId, userA)).toMatchObject({
      ok: false,
      reason: "LOAN_OVERPAID",
    });
    await deleteLoan(created.loan.id, userA);
    await deletePerson(person.id, userA);
  });

  it("permanently deletes transactions that came from recurring items", async () => {
    const other = await createAccount(
      {
        name: "User A Transfer Target",
        type: "savings",
        currency: "BDT",
        openingBalanceMinor: 0,
        openingDate: "2026-12-01",
      },
      userA,
    );
    for (const type of ["expense", "transfer"] as const) {
      const rule = await createRecurringRule(
        {
          title: `Purge ${type}`,
          type,
          accountId: userAAccountId,
          toAccountId: type === "transfer" ? other.id : null,
          amountMinor: 5_000,
          frequency: "monthly",
          nextDueDate: "2026-11-05",
        },
        userA,
      );
      if (!rule.ok) throw new Error("rule not created");
      const occurrence = {
        ruleId: rule.rule.id,
        dueDate: "2026-11-05",
        action: "confirm" as const,
      };
      const done = await processRecurringOccurrence(occurrence, userA);
      const txId = done.ok ? done.transactionId! : "";

      await softDeleteTransaction(txId, userA);
      expect(await permanentlyDeleteTransaction(txId, userB)).toEqual({
        ok: false,
      });
      expect(await permanentlyDeleteTransaction(txId, userA)).toEqual({
        ok: true,
      });
      // The date still counts as processed, so it cannot be posted twice
      expect(await processRecurringOccurrence(occurrence, userA)).toEqual({
        ok: false,
        reason: "ALREADY_PROCESSED",
      });
    }
  });

  it("adds an SMS once, even as another type, and keeps SMS keys per user", async () => {
    const today = getDhakaDateString();
    const makeAccount = (user: AuthenticatedUser, name: string) =>
      createAccount(
        {
          name,
          type: "bkash",
          currency: "BDT",
          openingBalanceMinor: 1_000_000,
          openingDate: today,
          icon: "wallet",
          color: "#0f766e",
        },
        user,
      );
    const a1 = await makeAccount(userA, "SMS A1");
    const a2 = await makeAccount(userA, "SMS A2");
    const b1 = await makeAccount(userB, "SMS B1");
    const key = `trx:SMS${Date.now()}`;
    const expense = {
      type: "expense" as const,
      amountMinor: 5_000,
      dhakaDate: today,
      idempotencyKey: key,
    };

    const first = await createSingleTransaction(
      { ...expense, accountId: a1.id },
      userA,
    );
    const second = await createSingleTransaction(
      { ...expense, accountId: a1.id },
      userA,
    );
    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);

    const asTransfer = await createTransferTransaction(
      {
        fromAccountId: a1.id,
        toAccountId: a2.id,
        sentAmountMinor: 5_000,
        receivedAmountMinor: 5_000,
        dhakaDate: today,
        idempotencyKey: key,
      },
      userA,
    );
    expect(asTransfer.deduplicated).toBe(true);
    expect(
      (await getAccountWithBalanceById(a1.id, userA))?.currentBalanceMinor,
    ).toBe(995_000);

    const other = await createSingleTransaction(
      { ...expense, accountId: b1.id },
      userB,
    );
    expect(other.deduplicated).toBe(false);
  });

  it("suggests only the user's own repeated entries as templates", async () => {
    const today = getDhakaDateString();
    const acc = await createAccount(
      {
        name: "Template account",
        type: "cash",
        currency: "BDT",
        openingBalanceMinor: 1_000_000,
        openingDate: today,
        icon: "wallet",
        color: "#0f766e",
      },
      userA,
    );
    const note = `রিকশা ${Date.now()}`;
    const add = () =>
      createSingleTransaction(
        {
          type: "expense",
          accountId: acc.id,
          amountMinor: 6_000,
          dhakaDate: today,
          note,
        },
        userA,
      );
    const mine = async (user: AuthenticatedUser) =>
      (await getFrequentTemplates(user)).filter((t) => t.note === note);

    await add();
    await add();
    expect(await mine(userA)).toHaveLength(0);
    const third = await add();
    expect(await mine(userA)).toMatchObject([
      { type: "expense", accountId: acc.id, amountMinor: 6_000 },
    ]);
    expect(await mine(userB)).toHaveLength(0);

    await softDeleteTransaction(third.transaction.id, userA);
    expect(await mine(userA)).toHaveLength(0);
    await restoreTransaction(third.transaction.id, userA);
    await setAccountArchived(acc.id, true, userA);
    expect(await mine(userA)).toHaveLength(0);
  });

  it("reminds about bills, dues and budgets, per user", async () => {
    const today = getDhakaDateString();
    const acc = await createAccount(
      {
        name: "Reminder account",
        type: "cash",
        currency: "BDT",
        openingBalanceMinor: 10_000_000,
        openingDate: today,
        icon: "wallet",
        color: "#0f766e",
      },
      userA,
    );
    const rule = (title: string, daysAhead: number) =>
      createRecurringRule(
        {
          title,
          type: "expense",
          accountId: acc.id,
          amountMinor: 50_000,
          frequency: "monthly",
          nextDueDate: addDays(today, daysAhead),
        },
        userA,
      );
    await rule("Near bill", 2);
    await rule("Far bill", 5);

    const person = await createPerson({ name: "Reminder person" }, userA);
    const loan = await createLoan(
      {
        personId: person.id,
        direction: "receivable",
        currency: "BDT",
        principalMinor: 100_000,
        isOpeningDue: false,
        accountId: acc.id,
        dhakaDate: addDays(today, -10),
        dueDate: addDays(today, -1),
      },
      userA,
    );
    if (!loan.ok) throw new Error("Loan was not created.");
    const loanId = loan.loan.id;

    const category = await createCategory(
      { name: `Budget ${Date.now()}`, kind: "expense", icon: "tag", color: "#0f766e" },
      userA,
    );
    await upsertBudget(
      {
        month: today.slice(0, 7),
        categoryId: category.id,
        limitMinor: 10_000,
      },
      userA,
    );
    await createSingleTransaction(
      {
        type: "expense",
        accountId: acc.id,
        categoryId: category.id,
        amountMinor: 8_500,
        dhakaDate: today,
      },
      userA,
    );

    const find = async (user: AuthenticatedUser, title: string) =>
      (await getInsights(user)).reminders.find((r) => r.title === title);

    expect(await find(userA, "Near bill")).toMatchObject({
      kind: "bill",
      daysUntil: 2,
      amountMinor: 50_000,
    });
    expect(await find(userA, "Far bill")).toBeUndefined();
    expect(await find(userA, "Reminder person")).toMatchObject({
      kind: "receivable",
      daysUntil: -1,
      amountMinor: 100_000,
    });
    expect(await find(userA, category.name)).toMatchObject({
      kind: "budget",
      percentUsed: 85,
      crossedRecently: true,
    });
    for (const title of ["Near bill", "Reminder person", category.name]) {
      expect(await find(userB, title)).toBeUndefined();
    }

    // Repaid in full: nothing left to remind about
    await recordLoanRepayment(
      {
        loanId,
        accountId: acc.id,
        principalRepaymentMinor: 100_000,
        dhakaDate: today,
      },
      userA,
    );
    expect(await find(userA, "Reminder person")).toBeUndefined();
  });

  it("isolates notification devices between users", async () => {
    const device = (name: string) => ({
      endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
      p256dh: "key",
      auth: "auth",
    });
    await savePushSubscription(device("a"), userA);
    await savePushSubscription(device("a"), userA);
    await savePushSubscription(device("b"), userB);

    expect(await listPushSubscriptions(userA)).toEqual([device("a")]);
    await removePushSubscriptions(device("a").endpoint, userB);
    await removePushSubscriptions(undefined, userB);
    expect(await listPushSubscriptions(userA)).toEqual([device("a")]);
    expect(await listPushSubscriptions(userB)).toEqual([]);

    // Row level security holds even without a WHERE clause
    const visibleToB = await withUserIdTransaction(userB.id, (tx) =>
      tx.select().from(pushSubscriptions),
    );
    expect(visibleToB).toEqual([]);

    for (let i = 0; i < 11; i++) {
      await savePushSubscription(device(`extra-${i}`), userA);
    }
    expect(await listPushSubscriptions(userA)).toHaveLength(10);
  });

  it("schedules and cancels account deletion for one user only", async () => {
    const pool = getPool();
    const sessionCount = async (id: string) =>
      (await pool.query(`SELECT 1 FROM "sessions" WHERE "user_id" = $1`, [id]))
        .rowCount;
    for (const u of [userA, userB]) {
      await pool.query(
        `INSERT INTO "sessions" ("user_id", "token", "expires_at")
         VALUES ($1, $2, now() + interval '1 day')`,
        [u.id, `deletion-test-${u.id}`],
      );
    }

    await scheduleAccountDeletion(userA.id);
    const daysLeft =
      ((await getPurgeDate(userA.id))!.getTime() - Date.now()) / 86_400_000;
    expect(daysLeft).toBeGreaterThan(6.9);
    expect(daysLeft).toBeLessThanOrEqual(7);
    expect(await sessionCount(userA.id)).toBe(0);
    expect(await getPurgeDate(userB.id)).toBeNull();
    expect(await sessionCount(userB.id)).toBe(1);

    expect(await cancelAccountDeletion(userB.id)).toBe(true);
    expect(await getPurgeDate(userA.id)).not.toBeNull();
    expect(await cancelAccountDeletion(userA.id)).toBe(true);
    const { rows } = await pool.query(
      `SELECT "deleted_at", "purge_after" FROM "users" WHERE "id" = $1`,
      [userA.id],
    );
    expect(rows[0]).toEqual({ deleted_at: null, purge_after: null });
    expect(
      await cancelAccountDeletion("00000000-0000-4000-8000-000000000000"),
    ).toBe(false);
  });

  it("asks for a password, or a fresh login when there is none", async () => {
    const now = new Date();
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
    const add = (provider: string, password: string | null) =>
      getPool().query(
        `INSERT INTO "auth_accounts" ("user_id", "account_id", "provider_id", "password")
         VALUES ($1, $2, $3, $4)`,
        [userB.id, `deletion-${userB.id}`, provider, password],
      );

    await add("google", null);
    expect(await getDeletionCheck(userB.id, minutesAgo(9), now)).toBe("confirmed");
    expect(await getDeletionCheck(userB.id, minutesAgo(11), now)).toBe("google");

    // Once a password exists, a recent login alone is no longer enough
    await add("credential", "hash");
    expect(await getDeletionCheck(userB.id, minutesAgo(1), now)).toBe("password");
  });

  // Purging acts on every expired account, so never run it on a remote database.
  const isLocalDb = /@(127\.0\.0\.1|localhost)[:/]/.test(
    process.env.DATABASE_URL ?? "",
  );
  it.runIf(isLocalDb)(
    "purges only accounts whose grace period has ended, with their receipts",
    async () => {
      const pool = getPool();
      const day = 24 * 60 * 60 * 1000;
      const today = getDhakaDateString();

      const makeUser = async (name: string, purgeInDays: number | null) => {
        const res = await pool.query<{ id: string }>(
          `INSERT INTO "users" ("name", "email", "email_verified", "deleted_at", "purge_after")
           VALUES ($1, $2, true, $3, $4) RETURNING "id"`,
          [
            name,
            `purge-${name}-${Date.now()}@test.local`,
            purgeInDays === null ? null : new Date(),
            purgeInDays === null ? null : new Date(Date.now() + purgeInDays * day),
          ],
        );
        const user: AuthenticatedUser = {
          ...userB,
          id: res.rows[0]!.id,
          name,
        };
        // Linked records exercise every ON DELETE RESTRICT relation
        const acc = await createAccount(
          {
            name: "Cash",
            type: "cash",
            currency: "BDT",
            openingBalanceMinor: 1_000_000,
            openingDate: today,
          },
          user,
        );
        const cat = await createCategory({ name: "Food", kind: "expense" }, user);
        const person = await createPerson({ name: "Friend" }, user);
        const loan = await createLoan(
          {
            personId: person.id,
            direction: "receivable",
            principalMinor: 5_000,
            currency: "BDT",
            accountId: acc.id,
            isOpeningDue: false,
            dhakaDate: today,
          },
          user,
        );
        const rule = await createRecurringRule(
          {
            title: "Rent",
            type: "expense",
            amountMinor: 1_000,
            accountId: acc.id,
            categoryId: cat.id,
            frequency: "monthly",
            nextDueDate: today,
          },
          user,
        );
        if (!rule.ok) throw new Error("rule failed");
        const paid = await processRecurringOccurrence(
          { ruleId: rule.rule.id, dueDate: today, action: "confirm" },
          user,
        );
        const goal = await createSavingsGoal(
          { name: "Goal", targetMinor: 10_000, accountId: acc.id },
          user,
        );
        expect([loan.ok, paid.ok, goal.ok]).toEqual([true, true, true]);
        const txn = await createSingleTransaction(
          {
            type: "expense",
            amountMinor: 1_000,
            accountId: acc.id,
            categoryId: cat.id,
            dhakaDate: today,
          },
          user,
        );
        const receipt = await uploadTransactionReceipt(
          {
            transactionId: txn.transaction.id,
            mimeType: "image/png",
            bytes: Buffer.from(name),
          },
          user,
        );
        if (!receipt.ok) throw new Error("receipt upload failed");
        return { id: user.id, key: receipt.attachment.storageKey };
      };
      const exists = async (u: { id: string; key: string }) => ({
        row:
          (await pool.query(`SELECT 1 FROM "users" WHERE "id" = $1`, [u.id]))
            .rowCount === 1,
        file: (await storage.readPrivateReceiptObject(u.key)) !== null,
      });
      const kept = { row: true, file: true };
      const gone = { row: false, file: false };

      const expired = await makeUser("expired", -1);
      const stuck = await makeUser("stuck", -2);
      const waiting = await makeUser("waiting", 3);
      const active = await makeUser("active", null);

      // A receipt that cannot be deleted keeps that account for the next run
      const realDelete = storage.deletePrivateReceiptObjectOrThrow;
      const spy = vi
        .spyOn(storage, "deletePrivateReceiptObjectOrThrow")
        .mockImplementation(async (key) => {
          if (key === stuck.key) throw new Error("storage down");
          await realDelete(key);
        });
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        expect(await purgeExpiredUsers()).toEqual({
          purgedCount: 1,
          failedCount: 1,
        });
      } finally {
        spy.mockRestore();
        log.mockRestore();
      }
      expect(await exists(expired)).toEqual(gone);
      expect(await exists(stuck)).toEqual(kept);
      expect(await exists(waiting)).toEqual(kept);
      expect(await exists(active)).toEqual(kept);

      // The next run goes through the route, the way Vercel Cron calls it
      vi.stubEnv("CRON_SECRET", "test-secret");
      try {
        const call = (secret: string) =>
          purgeCron(
            new NextRequest("http://localhost/api/cron/purge", {
              headers: { authorization: `Bearer ${secret}` },
            }),
          );
        expect((await call("wrong")).status).toBe(401);
        expect(await exists(stuck)).toEqual(kept);

        const res = await call("test-secret");
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
          ok: true,
          purgedCount: 1,
          failedCount: 0,
        });
      } finally {
        vi.unstubAllEnvs();
      }
      expect(await exists(stuck)).toEqual(gone);
      expect(await exists(waiting)).toEqual(kept);
      expect(await exists(active)).toEqual(kept);

      // Clean up the accounts that were rightly kept
      for (const u of [waiting, active]) {
        await pool.query(`DELETE FROM "users" WHERE "id" = $1`, [u.id]);
        await storage.deletePrivateReceiptObject(u.key);
      }
    },
  );

  it("deletes User A cleanly without affecting User B's data", async () => {
    const pool = getPool();
    await pool.query(`DELETE FROM "users" WHERE "id" = $1`, [userA.id]);
    userA = { ...userA, id: "" };

    const bCats = await listCategoriesWithUsage(userB);
    expect(bCats.some((c) => c.id === userBCategoryId)).toBe(true);

    const checkUserA = await pool.query(
      `SELECT id FROM "users" WHERE "id" = $1`,
      [userB.id],
    );
    expect(checkUserA.rows.length).toBe(1);
    expect(eq(users.id, userB.id)).toBeDefined();
  });
},
);
