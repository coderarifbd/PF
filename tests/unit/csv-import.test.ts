import { describe, expect, it } from "vitest";
import {
  mapCsvRowsToTransactions,
  normalizeCsvDate,
  parseCsvText,
} from "@/domain/csv-import";

describe("CSV import parser & mapper", () => {
  it("parses quoted commas and UTF-8 BOM cleanly", () => {
    const csv = `\uFEFFDate,Amount,Type,Note\r\n31/12/2026,"১,২৫০.৫০",expense,"বাজার, চাল ও ডাল"\r\n2026-12-30,50000,income,বেতন`;
    const rows = parseCsvText(csv);
    expect(rows.length).toBe(3);
    expect(rows[1]).toEqual([
      "31/12/2026",
      "১,২৫০.৫০",
      "expense",
      "বাজার, চাল ও ডাল",
    ]);

    const mapped = mapCsvRowsToTransactions({
      dataRows: rows.slice(1),
      dateCol: 0,
      amountCol: 1,
      typeCol: 2,
      noteCol: 3,
    });

    expect(mapped.skippedInvalid).toBe(0);
    expect(mapped.valid).toEqual([
      {
        dhakaDate: "2026-12-31",
        type: "expense",
        amountMinor: 125_050,
        note: "বাজার, চাল ও ডাল",
      },
      {
        dhakaDate: "2026-12-30",
        type: "income",
        amountMinor: 5_000_000,
        note: "বেতন",
      },
    ]);
  });

  it("normalizes Bangla & English DD/MM/YYYY and YYYY-MM-DD dates", () => {
    expect(normalizeCsvDate("৩১/১২/২০২৬")).toBe("2026-12-31");
    expect(normalizeCsvDate("2026-01-05")).toBe("2026-01-05");
    expect(normalizeCsvDate("invalid")).toBeNull();
  });
});
