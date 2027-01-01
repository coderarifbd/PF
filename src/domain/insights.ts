/**
 * Plain arithmetic on the user's own entries: reminders, a weekly summary, a
 * month-end estimate and unusual-spending alerts. No AI and no outside service.
 */
import type { CurrencyCode } from "./format";

const DAY_MS = 86_400_000;

export function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) /
      DAY_MS,
  );
}

// ---------------------------------------------------------------- reminders

export type Reminder =
  | {
      kind: "bill" | "income" | "transfer" | "receivable" | "payable";
      id: string;
      title: string;
      amountMinor: number;
      currency: CurrencyCode;
      dueDate: string;
      daysUntil: number;
      href: string;
    }
  | {
      kind: "budget";
      id: string;
      /** null means the overall budget */
      title: string | null;
      percentUsed: number;
      /** Passed 80% or 100% because of something added in the last 24 hours */
      crossedRecently: boolean;
      href: string;
    };

/** Dated reminders appear this many days before they are due. */
export const REMIND_DAYS_BEFORE = 3;

/**
 * Reminders worth a phone notification today. Dated ones notify the day before,
 * on the day, one day late and a week late, so nothing nags every morning.
 */
export function pickPushReminders(reminders: Reminder[]): Reminder[] {
  return reminders.filter((r) =>
    r.kind === "budget"
      ? r.crossedRecently
      : [1, 0, -1, -7].includes(r.daysUntil),
  );
}

export function budgetPercent(spentMinor: number, limitMinor: number): number {
  return limitMinor > 0 ? Math.round((spentMinor / limitMinor) * 100) : 0;
}

/** True when the newest spending pushed a budget past 80% or 100%. */
export function crossedBudgetStep(
  spentMinor: number,
  recentMinor: number,
  limitMinor: number,
): boolean {
  const now = budgetPercent(spentMinor, limitMinor);
  const before = budgetPercent(spentMinor - recentMinor, limitMinor);
  return [80, 100].some((step) => now >= step && before < step);
}

// ----------------------------------------------------------------- spending

export interface ExpenseEntry {
  dhakaDate: string;
  amountMinor: number;
  categoryId: string | null;
  categoryName: string | null;
  /** Created by confirming a recurring item, such as rent */
  isRecurring: boolean;
}

const sum = (entries: ExpenseEntry[]) =>
  entries.reduce((total, e) => total + e.amountMinor, 0);

const within = (entries: ExpenseEntry[], from: string, to: string) =>
  entries.filter((e) => e.dhakaDate >= from && e.dhakaDate <= to);

function byCategory(entries: ExpenseEntry[]) {
  const map = new Map<string, { name: string | null; entries: ExpenseEntry[] }>();
  for (const e of entries) {
    const key = e.categoryId ?? "";
    const group = map.get(key) ?? { name: e.categoryName, entries: [] };
    group.entries.push(e);
    map.set(key, group);
  }
  return map;
}

export interface WeeklySummary {
  spentMinor: number;
  previousMinor: number;
  /** null when there was nothing to compare with */
  changePercent: number | null;
  topCategoryName: string | null;
  topCategoryMinor: number;
}

/** The last seven days including today, against the seven before them. */
export function summarizeWeek(
  entries: ExpenseEntry[],
  today: string,
): WeeklySummary | null {
  const current = within(entries, addDays(today, -6), today);
  const previousMinor = sum(
    within(entries, addDays(today, -13), addDays(today, -7)),
  );
  const spentMinor = sum(current);
  if (spentMinor === 0 && previousMinor === 0) return null;

  let topCategoryName: string | null = null;
  let topCategoryMinor = 0;
  for (const group of byCategory(current).values()) {
    const total = sum(group.entries);
    if (group.name && total > topCategoryMinor) {
      topCategoryName = group.name;
      topCategoryMinor = total;
    }
  }

  return {
    spentMinor,
    previousMinor,
    changePercent:
      previousMinor > 0
        ? Math.round(((spentMinor - previousMinor) / previousMinor) * 100)
        : null,
    topCategoryName,
    topCategoryMinor,
  };
}

export interface UnusualSpending {
  categoryId: string;
  categoryName: string;
  spentMinor: number;
  usualWeeklyMinor: number;
}

const HISTORY_WEEKS = 8;
const MIN_ACTIVE_WEEKS = 4;
const UNUSUAL_FACTOR = 2;
/** Ignore small jumps: 500 taka or 5 dollars */
const MIN_EXTRA_MINOR: Record<CurrencyCode, number> = { BDT: 50_000, USD: 500 };

/**
 * Categories where the last seven days cost at least twice the usual week. A
 * category needs spending in four of the eight weeks before, so one-off or new
 * categories stay quiet. Recurring items are expected and are left out.
 */
export function findUnusualSpending(
  entries: ExpenseEntry[],
  today: string,
  currency: CurrencyCode,
): UnusualSpending[] {
  const weekStart = addDays(today, -6);
  const historyStart = addDays(weekStart, -7 * HISTORY_WEEKS);
  const found: UnusualSpending[] = [];

  for (const [categoryId, group] of byCategory(
    entries.filter((e) => !e.isRecurring),
  )) {
    if (!categoryId || !group.name) continue;
    const spentMinor = sum(within(group.entries, weekStart, today));
    const history = within(group.entries, historyStart, addDays(weekStart, -1));
    const activeWeeks = new Set(
      history.map((e) => Math.floor(daysBetween(historyStart, e.dhakaDate) / 7)),
    );
    if (activeWeeks.size < MIN_ACTIVE_WEEKS) continue;

    const usualWeeklyMinor = Math.round(sum(history) / HISTORY_WEEKS);
    if (
      spentMinor >= usualWeeklyMinor * UNUSUAL_FACTOR &&
      spentMinor - usualWeeklyMinor >= MIN_EXTRA_MINOR[currency]
    ) {
      found.push({
        categoryId,
        categoryName: group.name,
        spentMinor,
        usualWeeklyMinor,
      });
    }
  }

  return found
    .sort(
      (a, b) =>
        b.spentMinor -
        b.usualWeeklyMinor -
        (a.spentMinor - a.usualWeeklyMinor),
    )
    .slice(0, 3);
}

// ----------------------------------------------------------------- forecast

export interface MonthForecast {
  /** Expected total expense of the whole period */
  expectedExpenseMinor: number;
  /** Expected change in balance between now and the end of the period */
  expectedBalanceChangeMinor: number;
  dailySpendMinor: number;
  upcomingBillsMinor: number;
  periodEnd: string;
}

const FORECAST_WINDOW_DAYS = 30;
const FORECAST_MIN_DAYS = 14;
/** An entry this many times the average one is treated as a one-off */
const ONE_OFF_FACTOR = 5;

/**
 * Money already spent + known bills left + usual daily spending for the days
 * left. Daily spending leaves out recurring items and large one-off purchases.
 * Returns null until there are two weeks of entries to learn from.
 */
export function forecastMonthEnd(input: {
  entries: ExpenseEntry[];
  firstEntryDate: string | null;
  today: string;
  periodStart: string;
  periodEnd: string;
  upcomingBillsMinor: number;
  upcomingIncomeMinor: number;
}): MonthForecast | null {
  const { entries, firstEntryDate, today, periodStart, periodEnd } = input;
  if (!firstEntryDate) return null;
  const daysKnown = Math.min(
    FORECAST_WINDOW_DAYS,
    daysBetween(firstEntryDate, today) + 1,
  );
  if (daysKnown < FORECAST_MIN_DAYS) return null;

  const usual = within(entries, addDays(today, 1 - daysKnown), today).filter(
    (e) => !e.isRecurring,
  );
  const oneOffAbove =
    usual.length > 0 ? (sum(usual) / usual.length) * ONE_OFF_FACTOR : 0;
  const dailySpendMinor = Math.round(
    sum(usual.filter((e) => e.amountMinor <= oneOffAbove)) / daysKnown,
  );

  const daysLeft = Math.max(0, daysBetween(today, periodEnd));
  const stillToSpend = dailySpendMinor * daysLeft + input.upcomingBillsMinor;

  return {
    expectedExpenseMinor:
      sum(within(entries, periodStart, periodEnd)) + stillToSpend,
    expectedBalanceChangeMinor: input.upcomingIncomeMinor - stillToSpend,
    dailySpendMinor,
    upcomingBillsMinor: input.upcomingBillsMinor,
    periodEnd,
  };
}
