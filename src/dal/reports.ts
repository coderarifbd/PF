import { and, asc, eq, gte, isNull, lt, lte, sql } from "drizzle-orm";
import {
  accounts,
  categories,
  people,
  transactions,
} from "@/db/schema";
import type { CurrencyCode, DigitStyle } from "@/domain/format";
import {
  getDhakaDateString,
  getDhakaMonthBounds,
} from "@/domain/timezone";
import { withUserDb, type AuthenticatedUser } from "./context";
import { getOrCreateUserSettings } from "./settings";

export type ReportPeriodMode = "daily" | "monthly" | "yearly" | "custom";

export interface ReportCategoryRow {
  categoryId: string | null;
  name: string;
  color: string;
  amountBaseMinor: number;
  count: number;
}

export interface PeriodReportData {
  mode: ReportPeriodMode;
  fromDate: string;
  toDate: string;
  prevFromDate: string;
  prevToDate: string;
  mainCurrency: CurrencyCode;
  digitStyle: DigitStyle;
  current: {
    incomeBaseMinor: number;
    expenseBaseMinor: number;
    netBaseMinor: number;
    adjustmentsBaseMinor: number;
  };
  previous: {
    incomeBaseMinor: number;
    expenseBaseMinor: number;
    netBaseMinor: number;
  };
  incomeByCategory: ReportCategoryRow[];
  expenseByCategory: ReportCategoryRow[];
}

export interface AccountStatementData {
  accountId: string;
  accountName: string;
  currency: CurrencyCode;
  fromDate: string;
  toDate: string;
  openingBalanceBeforePeriodMinor: number;
  closingBalanceMinor: number;
  rows: Array<{
    id: string;
    dhakaDate: string;
    type: typeof transactions.$inferSelect.type;
    categoryName: string | null;
    note: string | null;
    signedAmountMinor: number;
    runningBalanceMinor: number;
  }>;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function resolveReportRange(params: {
  mode: ReportPeriodMode;
  date?: string;
  month?: string;
  year?: string;
  fromDate?: string;
  toDate?: string;
  monthStartDay: number;
}): {
  fromDate: string;
  toDate: string;
  prevFromDate: string;
  prevToDate: string;
} {
  const today = getDhakaDateString();

  if (params.mode === "daily") {
    const target =
      params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
        ? params.date
        : today;
    const prev = shiftIsoDate(target, -1);
    return {
      fromDate: target,
      toDate: target,
      prevFromDate: prev,
      prevToDate: prev,
    };
  }

  if (params.mode === "yearly") {
    const y =
      params.year && /^\d{4}$/.test(params.year)
        ? Number(params.year)
        : Number(today.slice(0, 4));
    return {
      fromDate: `${y}-01-01`,
      toDate: `${y}-12-31`,
      prevFromDate: `${y - 1}-01-01`,
      prevToDate: `${y - 1}-12-31`,
    };
  }

  if (params.mode === "custom") {
    const from =
      params.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate)
        ? params.fromDate
        : `${today.slice(0, 7)}-01`;
    const to =
      params.toDate && /^\d{4}-\d{2}-\d{2}$/.test(params.toDate)
        ? params.toDate
        : today;
    const safeFrom = from <= to ? from : to;
    const safeTo = from <= to ? to : from;
    const spanDays =
      Math.floor(
        (new Date(`${safeTo}T00:00:00Z`).getTime() -
          new Date(`${safeFrom}T00:00:00Z`).getTime()) /
          (24 * 60 * 60 * 1000),
      ) + 1;
    const prevTo = shiftIsoDate(safeFrom, -1);
    const prevFrom = shiftIsoDate(prevTo, -(spanDays - 1));
    return {
      fromDate: safeFrom,
      toDate: safeTo,
      prevFromDate: prevFrom,
      prevToDate: prevTo,
    };
  }

  // Monthly (default) — matches Dashboard monthStartDay calculation exactly
  let year: number;
  let month: number;
  if (params.month && /^\d{4}-\d{2}$/.test(params.month)) {
    const [yStr, mStr] = params.month.split("-");
    year = Number(yStr);
    month = Number(mStr);
  } else {
    const [yStr, mStr, dStr] = today.split("-");
    year = Number(yStr);
    month = Number(mStr);
    if (Number(dStr) < params.monthStartDay) {
      const prev = new Date(Date.UTC(year, month - 2, 1));
      year = prev.getUTCFullYear();
      month = prev.getUTCMonth() + 1;
    }
  }

  const curBounds = getDhakaMonthBounds(year, month, params.monthStartDay);
  const prevMonthDate = new Date(Date.UTC(year, month - 2, 1));
  const prevBounds = getDhakaMonthBounds(
    prevMonthDate.getUTCFullYear(),
    prevMonthDate.getUTCMonth() + 1,
    params.monthStartDay,
  );

  return {
    fromDate: curBounds.startDate,
    toDate: curBounds.endDate,
    prevFromDate: prevBounds.startDate,
    prevToDate: prevBounds.endDate,
  };
}

export async function getPeriodReport(
  params: {
    mode?: ReportPeriodMode;
    date?: string;
    month?: string;
    year?: string;
    fromDate?: string;
    toDate?: string;
  } = {},
  user?: AuthenticatedUser,
): Promise<PeriodReportData> {
  const userSettings = await getOrCreateUserSettings(user);
  const mode = params.mode ?? "monthly";
  const range = resolveReportRange({
    mode,
    date: params.date,
    month: params.month,
    year: params.year,
    fromDate: params.fromDate,
    toDate: params.toDate,
    monthStartDay: userSettings.monthStartDay,
  });

  return withUserDb(async (tx, userId) => {
    const curAgg = (
      await tx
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
            gte(transactions.dhakaDate, range.fromDate),
            lte(transactions.dhakaDate, range.toDate),
          ),
        )
    )[0];

    const prevAgg = (
      await tx
        .select({
          incomeBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})) FILTER (WHERE ${transactions.type} = 'income'), 0)`,
          expenseBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            isNull(transactions.deletedAt),
            gte(transactions.dhakaDate, range.prevFromDate),
            lte(transactions.dhakaDate, range.prevToDate),
          ),
        )
    )[0];

    const incomeRows = await tx
      .select({
        categoryId: transactions.categoryId,
        name: categories.name,
        color: categories.color,
        totalBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})), 0)`,
        cnt: sql<string>`count(*)`,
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
          eq(transactions.type, "income"),
          gte(transactions.dhakaDate, range.fromDate),
          lte(transactions.dhakaDate, range.toDate),
        ),
      )
      .groupBy(transactions.categoryId, categories.name, categories.color)
      .orderBy(sql`SUM(ABS(${transactions.baseAmountMinor})) DESC`);

    const expenseRows = await tx
      .select({
        categoryId: transactions.categoryId,
        name: categories.name,
        color: categories.color,
        totalBase: sql<string>`COALESCE(SUM(ABS(${transactions.baseAmountMinor})), 0)`,
        cnt: sql<string>`count(*)`,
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
          gte(transactions.dhakaDate, range.fromDate),
          lte(transactions.dhakaDate, range.toDate),
        ),
      )
      .groupBy(transactions.categoryId, categories.name, categories.color)
      .orderBy(sql`SUM(ABS(${transactions.baseAmountMinor})) DESC`);

    const curIncome = Number(curAgg?.incomeBase ?? 0);
    const curExpense = Number(curAgg?.expenseBase ?? 0);
    const curAdj = Number(curAgg?.adjustmentsBase ?? 0);
    const prevIncome = Number(prevAgg?.incomeBase ?? 0);
    const prevExpense = Number(prevAgg?.expenseBase ?? 0);

    return {
      mode,
      fromDate: range.fromDate,
      toDate: range.toDate,
      prevFromDate: range.prevFromDate,
      prevToDate: range.prevToDate,
      mainCurrency: userSettings.mainCurrency,
      digitStyle: userSettings.digitStyle,
      current: {
        incomeBaseMinor: curIncome,
        expenseBaseMinor: curExpense,
        netBaseMinor: curIncome - curExpense,
        adjustmentsBaseMinor: curAdj,
      },
      previous: {
        incomeBaseMinor: prevIncome,
        expenseBaseMinor: prevExpense,
        netBaseMinor: prevIncome - prevExpense,
      },
      incomeByCategory: incomeRows.map((r) => ({
        categoryId: r.categoryId,
        name: r.name ?? "ক্যাটাগরি ছাড়া",
        color: r.color ?? "#0f766e",
        amountBaseMinor: Number(r.totalBase),
        count: Number(r.cnt),
      })),
      expenseByCategory: expenseRows.map((r) => ({
        categoryId: r.categoryId,
        name: r.name ?? "ক্যাটাগরি ছাড়া",
        color: r.color ?? "#64748b",
        amountBaseMinor: Number(r.totalBase),
        count: Number(r.cnt),
      })),
    };
  }, user);
}

/**
 * Generates an account statement with exact SQL-derived opening balance before
 * `fromDate` and running balance after every transaction in chronological order.
 */
export async function getAccountStatement(
  input: { accountId: string; fromDate: string; toDate: string },
  user?: AuthenticatedUser,
): Promise<AccountStatementData | null> {
  return withUserDb(async (tx, userId) => {
    const account = (
      await tx
        .select()
        .from(accounts)
        .where(
          and(eq(accounts.userId, userId), eq(accounts.id, input.accountId)),
        )
        .limit(1)
    )[0];

    if (!account) return null;

    const priorAgg = (
      await tx
        .select({
          priorSum: sql<string>`COALESCE(SUM(${transactions.signedAmountMinor}), 0)`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, account.id),
            isNull(transactions.deletedAt),
            lt(transactions.dhakaDate, input.fromDate),
          ),
        )
    )[0];

    const openingBefore =
      account.openingBalanceMinor + Number(priorAgg?.priorSum ?? 0);

    const periodRows = await tx
      .select({
        tx: transactions,
        categoryName: categories.name,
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
          eq(transactions.accountId, account.id),
          isNull(transactions.deletedAt),
          gte(transactions.dhakaDate, input.fromDate),
          lte(transactions.dhakaDate, input.toDate),
        ),
      )
      .orderBy(asc(transactions.dhakaDate), asc(transactions.occurredAt));

    let running = openingBefore;
    const rows = periodRows.map((r) => {
      running += r.tx.signedAmountMinor;
      return {
        id: r.tx.id,
        dhakaDate: r.tx.dhakaDate,
        type: r.tx.type,
        categoryName: r.categoryName,
        note: r.tx.note,
        signedAmountMinor: r.tx.signedAmountMinor,
        runningBalanceMinor: running,
      };
    });

    return {
      accountId: account.id,
      accountName: account.name,
      currency: account.currency,
      fromDate: input.fromDate,
      toDate: input.toDate,
      openingBalanceBeforePeriodMinor: openingBefore,
      closingBalanceMinor: running,
      rows,
    };
  }, user);
}

/**
 * Fetches transactions for CSV export strictly scoped to the logged-in user.
 */
export async function listTransactionsForCsvExport(
  input: { fromDate?: string; toDate?: string; accountId?: string },
  user?: AuthenticatedUser,
) {
  return withUserDb(async (tx, userId) => {
    const conditions = [
      eq(transactions.userId, userId),
      isNull(transactions.deletedAt),
    ];
    if (input.fromDate) {
      conditions.push(gte(transactions.dhakaDate, input.fromDate));
    }
    if (input.toDate) {
      conditions.push(lte(transactions.dhakaDate, input.toDate));
    }
    if (input.accountId) {
      conditions.push(eq(transactions.accountId, input.accountId));
    }

    return tx
      .select({
        dhakaDate: transactions.dhakaDate,
        type: transactions.type,
        accountName: accounts.name,
        categoryName: categories.name,
        personName: people.name,
        signedAmountMinor: transactions.signedAmountMinor,
        currency: transactions.currency,
        baseAmountMinor: transactions.baseAmountMinor,
        note: transactions.note,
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
      .leftJoin(
        people,
        and(
          eq(people.userId, transactions.userId),
          eq(people.id, transactions.personId),
        ),
      )
      .where(and(...conditions))
      .orderBy(asc(transactions.dhakaDate), asc(transactions.occurredAt))
      .limit(10_000);
  }, user);
}
