import { describe, expect, it } from "vitest";
import {
  formatDhakaDate,
  getDhakaDateString,
  getDhakaDayBoundsUtc,
  getDhakaMonthBounds,
  getDhakaYearMonth,
} from "@/domain/timezone";

describe("Asia/Dhaka timezone boundaries", () => {
  it("distinguishes 11:59 PM and 12:01 AM Dhaka time at month end", () => {
    // 2026-01-31 23:59:00 +06:00 == 2026-01-31 17:59:00 UTC
    const beforeMidnight = new Date("2026-01-31T17:59:00.000Z");
    // 2026-02-01 00:01:00 +06:00 == 2026-01-31 18:01:00 UTC
    const afterMidnight = new Date("2026-01-31T18:01:00.000Z");

    expect(getDhakaDateString(beforeMidnight)).toBe("2026-01-31");
    expect(getDhakaYearMonth(beforeMidnight)).toBe("2026-01");

    expect(getDhakaDateString(afterMidnight)).toBe("2026-02-01");
    expect(getDhakaYearMonth(afterMidnight)).toBe("2026-02");
  });

  it("distinguishes 11:59 PM and 12:01 AM Dhaka time at year end", () => {
    const dec31Late = new Date("2026-12-31T17:59:59.000Z");
    const jan1Early = new Date("2026-12-31T18:00:01.000Z");

    expect(getDhakaDateString(dec31Late)).toBe("2026-12-31");
    expect(getDhakaDateString(jan1Early)).toBe("2027-01-01");
  });

  it("formats dates as DD/MM/YYYY in Bangla and English digits", () => {
    expect(formatDhakaDate("2026-12-31", "bn")).toBe("৩১/১২/২০২৬");
    expect(formatDhakaDate("2026-12-31", "en")).toBe("31/12/2026");
  });

  it("computes exact UTC day and month boundaries for Asia/Dhaka", () => {
    const day = getDhakaDayBoundsUtc("2026-03-01");
    expect(day.startUtc.toISOString()).toBe("2026-02-28T18:00:00.000Z");
    expect(day.endUtc.toISOString()).toBe("2026-03-01T17:59:59.999Z");

    const feb = getDhakaMonthBounds(2026, 2, 1);
    expect(feb.startDate).toBe("2026-02-01");
    expect(feb.endDate).toBe("2026-02-28");

    const customStart = getDhakaMonthBounds(2026, 2, 10);
    expect(customStart.startDate).toBe("2026-02-10");
    expect(customStart.endDate).toBe("2026-03-09");
  });
});
