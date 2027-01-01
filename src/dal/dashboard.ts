import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import {
  accounts,
  budgets,
  categories,
  loans,
  recurringRules,
  transactions,
} from "@/db/schema";
import type { CurrencyCode, DigitStyle } from "@/domain/format";
import {
  convertToBaseMinor,
  deriveNetWorth,
  RATE_SCALE,
  type NetWorthBreakdown,
} from "@/domain/money";
import {
  getDhakaDateString,
  getDhakaMonthBounds,
} from "@/domain/timezone";
import { withUserDb, type AuthenticatedUser } from "./context";
import { getOrCreateUserSettings } from "./settings";

export interface DashboardAccountItem {
  id: string;
  name: string;
  type: typeof accounts.$inferSelect.type;
  currency: CurrencyCode;
  color: string;
  currentBalanceMinor: number;
}

export interface DashboardCategorySlice {
  categoryId: string | null;
  name: string;
  color: string;
  amountBaseMinor: number;
}

export interface DashboardMonthTrendPoint {
  yearMonth: string; // YYYY-MM
  incomeBaseMinor: number;
  expenseBaseMinor: number;
}

export interface DashboardBudgetSummary {
  hasOverallBudget: boolean;
  overallLimitMinor: number;
  overallSpentMinor: number;
  categoryBudgets: Array<{
    categoryId: string;
    categoryName: string;
    limitMinor: number;
    spentMinor: number;
  }>;
}

export interface DashboardUpcomingBill {
  id: string;
  title: string;
  type: "income" | "expense" | "transfer";
  amountMinor: number;
  currency: CurrencyCode;
  nextDueDate: string;
  isOverdue: boolean;
}

export interface DashboardDuesSummary {
  receivablesBaseMinor: number;
  payablesBaseMinor: number;
  overdueCount: number;
}

export interface DashboardLatestTx {
  id: string;
  type: typeof transactions.$inferSelect.type;
  accountName: string;
  categoryName: string | null;
  signedAmountMinor: number;
  currency: CurrencyCode;
  dhakaDate: string;
  note: string | null;
}

export interface DashboardData {
  mainCurrency: CurrencyCode;
  digitStyle: DigitStyle;
  hideAmounts: boolean;
  defaultUsdRateMicros: number;
  hasMixedCurrencies: boolean;
  todayDhaka: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  totalBalanceBaseMinor: number;
  netWorth: NetWorthBreakdown;
  accounts: DashboardAccountItem[];
  thisMonth: {
    incomeBaseMinor: number;
    expenseBaseMinor: number;
    netBaseMinor: number;
    adjustmentsBaseMinor: number;
  };
  budget: DashboardBudgetSummary;
  categoryExpenses: DashboardCategorySlice[];
  sixMonthTrend: DashboardMonthTrendPoint[];
  upcomingBills: DashboardUpcomingBill[];
  dues: DashboardDuesSummary;
  latestTransactions: DashboardLatestTx[];
}

export function convertCurrencyToMain(
  amountMinor: number,
  fromCurrency: CurrencyCode,
  mainCurrency: CurrencyCode,
  usdRateMicros: number,
): number {
  if (fromCurrency === mainCurrency) return amountMinor;
  if (fromCurrency === "USD" && mainCurrency === "BDT") {
    return convertToBaseMinor(amountMinor, usdRateMicros);
  }
  const invRate = Math.max(
    1,
    Math.round((RATE_SCALE * RATE_SCALE) / usdRateMicros),
  );
  return convertToBaseMinor(amountMinor, invRate);
}

function getLastSixYearMonths(todayDhaka: string): string[] {
  const [yStr, mStr] = todayDhaka.split("-");
  const year = Number(yStr);
  const month = Number(mStr); // 1-12
  const result: string[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(year, month - 1 - offset, 1));
    const yy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    result.push(`${yy}-${mm}`);
  }
  return result;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** The user's current month, which may start on a day other than the 1st. */
export function resolveCurrentPeriod(
  todayDhaka: string,
  monthStartDay: number,
): { month: string; startDate: string; endDate: string } {
  const [yStr, mStr, dStr] = todayDhaka.split("-");
  let year = Number(yStr);
  let month = Number(mStr);
  if (Number(dStr) < monthStartDay) {
    // Before custom month start day -> belongs to previous cycle
    const prev = new Date(Date.UTC(year, month - 2, 1));
    year = prev.getUTCFullYear();
    month = prev.getUTCMonth() + 1;
  }
  const { startDate, endDate } = getDhakaMonthBounds(
    year,
    month,
    monthStartDay,
  );
  return {
    month: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`,
    startDate,
    endDate,
  };
}

export async function getDashboardData(
  user?: AuthenticatedUser,
): Promise<DashboardData> {
  const userSettings = await getOrCreateUserSettings(user);
  const mainCurrency = userSettings.mainCurrency;
  const digitStyle = userSettings.digitStyle;
  const usdRateMicros = userSettings.defaultUsdRateMicros;
  const monthStartDay = userSettings.monthStartDay;

  const todayDhaka = getDhakaDateString();
  const periodBounds = resolveCurrentPeriod(todayDhaka, monthStartDay);
  const currentBudgetMonth = periodBounds.month;
  const lastSixMonths = getLastSixYearMonths(todayDhaka);
  const sixMonthsStart = `${lastSixMonths[0]}-01`;
  const upcomingCutoff = addDaysToIsoDate(todayDhaka, 14);

  // Execute independent read groups in parallel across pooled RLS transactions
  // to cut remote Neon latency by ~3-4x while keeping strict per-tx RLS isolation.
  const [
    accountRows,
    monthAggRows,
    catExpRows,
    trendRows,
    budgetRows,
    loanRows,
    upcomingRows,
    latestRows,
  ] = await Promise.all([
    withUserDb(
      (tx, userId) =>
        tx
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
          .where(
            and(eq(accounts.userId, userId), eq(accounts.isArchived, false)),
          )
          .groupBy(accounts.id)
          .orderBy(asc(accounts.sortOrder), asc(accounts.createdAt)),
      user,
    ),
    withUserDb(
      (tx, userId) =>
        tx
          .select({
            incomeBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})) FILTER (WHERE ${transactions.type} = 'income'), 0)`,
            expenseBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
            adjustmentsBase: sql<string>`COALESCE(SUM(${transactions.baseAmountMinor}) FILTER (WHERE ${transactions.type} = 'adjustment'), 0)`,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              isNull(transactions.deletedAt),
              gte(transactions.dhakaDate, periodBounds.startDate),
              lte(transactions.dhakaDate, periodBounds.endDate),
            ),
          ),
      user,
    ),
    withUserDb(
      (tx, userId) =>
        tx
          .select({
            categoryId: transactions.categoryId,
            categoryName: categories.name,
            categoryColor: categories.color,
            totalBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})), 0)`,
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
              isNull(transactions.deletedAt),
              eq(transactions.type, "expense"),
              gte(transactions.dhakaDate, periodBounds.startDate),
              lte(transactions.dhakaDate, periodBounds.endDate),
            ),
          )
          .groupBy(transactions.categoryId, categories.name, categories.color)
          .orderBy(sql`SUM(ABS(${transactions.baseAmountMinor})) DESC`),
      user,
    ),
    withUserDb(
      (tx, userId) =>
        tx
          .select({
            ym: sql<string>`to_char(${transactions.dhakaDate}, 'YYYY-MM')`,
            incomeBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})) FILTER (WHERE ${transactions.type} = 'income'), 0)`,
            expenseBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              isNull(transactions.deletedAt),
              gte(transactions.dhakaDate, sixMonthsStart),
            ),
          )
          .groupBy(sql`to_char(${transactions.dhakaDate}, 'YYYY-MM')`),
      user,
    ),
    withUserDb(
      (tx, userId) =>
        tx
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
          .where(
            and(
              eq(budgets.userId, userId),
              eq(budgets.month, currentBudgetMonth),
            ),
          ),
      user,
    ),
    withUserDb(
      (tx, userId) =>
        tx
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
          .where(eq(loans.userId, userId))
          .groupBy(loans.id),
      user,
    ),
    withUserDb(
      (tx, userId) =>
        tx
          .select()
          .from(recurringRules)
          .where(
            and(
              eq(recurringRules.userId, userId),
              eq(recurringRules.isActive, true),
              lte(recurringRules.nextDueDate, upcomingCutoff),
            ),
          )
          .orderBy(asc(recurringRules.nextDueDate))
          .limit(5),
      user,
    ),
    withUserDb(
      (tx, userId) =>
        tx
          .select({
            tx: transactions,
            accountName: accounts.name,
            categoryName: categories.name,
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
            and(eq(transactions.userId, userId), isNull(transactions.deletedAt)),
          )
          .orderBy(desc(transactions.dhakaDate), desc(transactions.occurredAt))
          .limit(5),
      user,
    ),
  ]);

  const dashboardAccounts: DashboardAccountItem[] = accountRows.map((r) => ({
    id: r.account.id,
    name: r.account.name,
    type: r.account.type,
    currency: r.account.currency,
    color: r.account.color,
    currentBalanceMinor: r.account.openingBalanceMinor + Number(r.txSum),
  }));

  const hasMixedCurrencies =
    dashboardAccounts.some((a) => a.currency === "BDT") &&
    dashboardAccounts.some((a) => a.currency === "USD");

  const assetAccountsBaseMinor: number[] = [];
  const creditCardBalancesBaseMinor: number[] = [];
  let totalBalanceBaseMinor = 0;

  for (const acc of dashboardAccounts) {
    const baseVal = convertCurrencyToMain(
      acc.currentBalanceMinor,
      acc.currency,
      mainCurrency,
      usdRateMicros,
    );
    totalBalanceBaseMinor += baseVal;
    if (acc.type === "credit_card") {
      creditCardBalancesBaseMinor.push(baseVal);
    } else {
      assetAccountsBaseMinor.push(baseVal);
    }
  }

  const monthAgg = monthAggRows[0];
  const thisMonthIncome = Number(monthAgg?.incomeBase ?? 0);
  const thisMonthExpense = Number(monthAgg?.expenseBase ?? 0);
  const thisMonthAdjustments = Number(monthAgg?.adjustmentsBase ?? 0);

  const categoryExpenses: DashboardCategorySlice[] = catExpRows
    .map((r) => ({
      categoryId: r.categoryId,
      name: r.categoryName ?? "ক্যাটাগরি ছাড়া",
      color: r.categoryColor ?? "#64748b",
      amountBaseMinor: Number(r.totalBase),
    }))
    .filter((r) => r.amountBaseMinor > 0);

  const trendMap = new Map<
    string,
    { incomeBaseMinor: number; expenseBaseMinor: number }
  >();
  for (const r of trendRows) {
    trendMap.set(r.ym, {
      incomeBaseMinor: Number(r.incomeBase),
      expenseBaseMinor: Number(r.expenseBase),
    });
  }

  const sixMonthTrend: DashboardMonthTrendPoint[] = lastSixMonths.map(
    (ym) => ({
      yearMonth: ym,
      incomeBaseMinor: trendMap.get(ym)?.incomeBaseMinor ?? 0,
      expenseBaseMinor: trendMap.get(ym)?.expenseBaseMinor ?? 0,
    }),
  );

  const spentByCategory = new Map<string, number>();
  for (const slice of categoryExpenses) {
    if (slice.categoryId) {
      spentByCategory.set(slice.categoryId, slice.amountBaseMinor);
    }
  }

  let hasOverallBudget = false;
  let overallLimitMinor = 0;
  const categoryBudgets: DashboardBudgetSummary["categoryBudgets"] = [];

  for (const row of budgetRows) {
    if (row.budget.categoryId === null) {
      hasOverallBudget = true;
      overallLimitMinor = row.budget.limitMinor;
    } else {
      categoryBudgets.push({
        categoryId: row.budget.categoryId,
        categoryName: row.categoryName ?? "ক্যাটাগরি",
        limitMinor: row.budget.limitMinor,
        spentMinor: spentByCategory.get(row.budget.categoryId) ?? 0,
      });
    }
  }

  let receivablesBaseMinor = 0;
  let payablesBaseMinor = 0;
  let overdueCount = 0;

  for (const r of loanRows) {
    const remaining = Math.max(0, r.loan.principalMinor - Number(r.repaidSum));
    if (remaining <= 0) continue;

    const baseVal = convertCurrencyToMain(
      remaining,
      r.loan.currency,
      mainCurrency,
      usdRateMicros,
    );
    if (r.loan.direction === "receivable") {
      receivablesBaseMinor += baseVal;
    } else {
      payablesBaseMinor += baseVal;
    }
    if (r.loan.dueDate && r.loan.dueDate < todayDhaka) {
      overdueCount += 1;
    }
  }

  const upcomingBills: DashboardUpcomingBill[] = upcomingRows.map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type,
    amountMinor: r.amountMinor,
    currency: r.currency,
    nextDueDate: r.nextDueDate,
    isOverdue: r.nextDueDate < todayDhaka,
  }));

  const latestTransactions: DashboardLatestTx[] = latestRows.map((r) => ({
    id: r.tx.id,
    type: r.tx.type,
    accountName: r.accountName,
    categoryName: r.categoryName,
    signedAmountMinor: r.tx.signedAmountMinor,
    currency: r.tx.currency,
    dhakaDate: r.tx.dhakaDate,
    note: r.tx.note,
  }));

  const netWorth = deriveNetWorth({
    assetAccountsBaseMinor,
    creditCardBalancesBaseMinor,
    receivablesBaseMinor,
    payablesBaseMinor,
  });

  return {
    mainCurrency,
    digitStyle,
    hideAmounts: userSettings.hideAmounts,
    defaultUsdRateMicros: usdRateMicros,
    hasMixedCurrencies,
    todayDhaka,
    currentPeriodStart: periodBounds.startDate,
    currentPeriodEnd: periodBounds.endDate,
    totalBalanceBaseMinor,
    netWorth,
    accounts: dashboardAccounts,
    thisMonth: {
      incomeBaseMinor: thisMonthIncome,
      expenseBaseMinor: thisMonthExpense,
      netBaseMinor: thisMonthIncome - thisMonthExpense,
      adjustmentsBaseMinor: thisMonthAdjustments,
    },
    budget: {
      hasOverallBudget,
      overallLimitMinor,
      overallSpentMinor: thisMonthExpense,
      categoryBudgets,
    },
    categoryExpenses,
    sixMonthTrend,
    upcomingBills,
    dues: {
      receivablesBaseMinor,
      payablesBaseMinor,
      overdueCount,
    },
    latestTransactions,
  };
}
