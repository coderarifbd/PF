import { describe, expect, it } from "vitest";
import {
  addDays,
  crossedBudgetStep,
  findUnusualSpending,
  forecastMonthEnd,
  pickPushReminders,
  summarizeWeek,
  type ExpenseEntry,
  type Reminder,
} from "@/domain/insights";

const TODAY = "2027-01-20";

function spend(
  daysAgo: number,
  amountMinor: number,
  category: string | null = "food",
  isRecurring = false,
): ExpenseEntry {
  return {
    dhakaDate: addDays(TODAY, -daysAgo),
    amountMinor,
    categoryId: category,
    categoryName: category,
    isRecurring,
  };
}

describe("weekly summary", () => {
  it("compares seven days including today with the seven before", () => {
    expect(
      summarizeWeek(
        [
          spend(0, 100_00),
          spend(6, 50_00, "travel"),
          spend(7, 100_00),
          spend(13, 100_00),
          spend(14, 999_00),
          spend(-1, 999_00),
        ],
        TODAY,
      ),
    ).toEqual({
      spentMinor: 150_00,
      previousMinor: 200_00,
      changePercent: -25,
      topCategoryName: "food",
      topCategoryMinor: 100_00,
    });
  });

  it("has no percentage without an earlier week and is empty without spending", () => {
    expect(summarizeWeek([spend(1, 100)], TODAY)?.changePercent).toBeNull();
    expect(summarizeWeek([spend(20, 100)], TODAY)).toBeNull();
  });
});

describe("unusual spending", () => {
  const usual = Array.from({ length: 8 }, (_, w) => spend(7 + w * 7, 1000_00));

  it("flags a category that costs at least twice its usual week", () => {
    expect(
      findUnusualSpending([...usual, spend(1, 2500_00)], TODAY, "BDT"),
    ).toEqual([
      {
        categoryId: "food",
        categoryName: "food",
        spentMinor: 2500_00,
        usualWeeklyMinor: 1000_00,
      },
    ]);
  });

  it("stays quiet for normal weeks, small jumps, new categories and bills", () => {
    const quiet = (entries: ExpenseEntry[]) =>
      expect(findUnusualSpending(entries, TODAY, "BDT")).toEqual([]);
    quiet([...usual, spend(1, 1900_00)]);
    quiet([
      ...Array.from({ length: 8 }, (_, w) => spend(7 + w * 7, 100_00)),
      spend(1, 300_00),
    ]);
    quiet([spend(1, 50_000_00), spend(10, 100_00)]);
    quiet([...usual, spend(1, 15_000_00, "food", true)]);
  });
});

describe("month-end forecast", () => {
  const base = {
    today: TODAY,
    periodStart: "2027-01-01",
    periodEnd: "2027-01-31",
    upcomingBillsMinor: 5000_00,
    upcomingIncomeMinor: 30_000_00,
  };
  const daily = Array.from({ length: 30 }, (_, d) => spend(d, 100_00));

  it("adds usual daily spending and remaining bills to what is spent", () => {
    const result = forecastMonthEnd({
      ...base,
      entries: daily,
      firstEntryDate: addDays(TODAY, -60),
    })!;
    expect(result.dailySpendMinor).toBe(100_00);
    // 20 days spent + 11 days left + bills
    expect(result.expectedExpenseMinor).toBe(2000_00 + 1100_00 + 5000_00);
    expect(result.expectedBalanceChangeMinor).toBe(30_000_00 - 6100_00);
  });

  it("does not repeat rent or one large purchase every day", () => {
    const result = forecastMonthEnd({
      ...base,
      entries: [
        ...daily,
        spend(3, 15_000_00, "rent", true),
        spend(4, 60_000_00, "laptop"),
      ],
      firstEntryDate: addDays(TODAY, -60),
    })!;
    expect(result.dailySpendMinor).toBe(100_00);
    expect(result.expectedExpenseMinor).toBe(75_000_00 + 2000_00 + 6100_00);
  });

  it("waits for two weeks of entries", () => {
    const run = (daysAgo: number | null) =>
      forecastMonthEnd({
        ...base,
        entries: daily,
        firstEntryDate: daysAgo === null ? null : addDays(TODAY, -daysAgo),
      });
    expect(run(null)).toBeNull();
    expect(run(12)).toBeNull();
    expect(run(13)).not.toBeNull();
  });
});

describe("push reminders", () => {
  it("knows when new spending passes 80% or 100%", () => {
    expect(crossedBudgetStep(85, 10, 100)).toBe(true);
    expect(crossedBudgetStep(85, 2, 100)).toBe(false);
    expect(crossedBudgetStep(101, 5, 100)).toBe(true);
    expect(crossedBudgetStep(50, 50, 100)).toBe(false);
  });

  it("notifies on chosen days only", () => {
    const bill = (daysUntil: number): Reminder => ({
      kind: "bill",
      id: String(daysUntil),
      title: "Rent",
      amountMinor: 1,
      currency: "BDT",
      dueDate: addDays(TODAY, daysUntil),
      daysUntil,
      href: "/recurring",
    });
    expect(
      pickPushReminders([3, 2, 1, 0, -1, -2, -7, -8].map(bill)).map((r) => r.id),
    ).toEqual(["1", "0", "-1", "-7"]);
  });
});
