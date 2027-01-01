import { toBanglaDigits, type DigitStyle } from "./format";

export const DHAKA_TIMEZONE = "Asia/Dhaka";
/** Asia/Dhaka is permanently UTC+06:00 (no daylight saving time) */
export const DHAKA_UTC_OFFSET_MS = 6 * 60 * 60 * 1000;

/**
 * Converts any Date into its YYYY-MM-DD calendar date in Asia/Dhaka.
 * Deterministic across any server timezone.
 */
export function getDhakaDateString(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + DHAKA_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns YYYY-MM in Asia/Dhaka for the given instant.
 */
export function getDhakaYearMonth(date: Date = new Date()): string {
  return getDhakaDateString(date).slice(0, 7);
}

/**
 * Formats a Date or YYYY-MM-DD string as DD/MM/YYYY in Asia/Dhaka.
 */
export function formatDhakaDate(
  value: Date | string,
  digitStyle: DigitStyle = "bn",
): string {
  const isoDate =
    typeof value === "string"
      ? /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? value
        : getDhakaDateString(new Date(value))
      : getDhakaDateString(value);

  const [year, month, day] = isoDate.split("-");
  const formatted = `${day}/${month}/${year}`;
  return digitStyle === "bn" ? toBanglaDigits(formatted) : formatted;
}

/**
 * Returns the exact UTC start (00:00:00.000 +06:00) and end (23:59:59.999 +06:00)
 * timestamps for a given Dhaka calendar date (YYYY-MM-DD).
 */
export function getDhakaDayBoundsUtc(dhakaDate: string): {
  startUtc: Date;
  endUtc: Date;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dhakaDate);
  if (!match) {
    throw new Error(`Invalid Dhaka date format: ${dhakaDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - DHAKA_UTC_OFFSET_MS;
  const endMs =
    Date.UTC(year, month - 1, day, 23, 59, 59, 999) - DHAKA_UTC_OFFSET_MS;

  return {
    startUtc: new Date(startMs),
    endUtc: new Date(endMs),
  };
}

/**
 * Returns exact Asia/Dhaka month boundaries for a given year & 1-indexed month.
 * Supports custom monthStartDay (1..28) from user settings.
 */
export function getDhakaMonthBounds(
  year: number,
  month: number,
  monthStartDay = 1,
): {
  startDate: string;
  endDate: string;
  startUtc: Date;
  endUtc: Date;
} {
  if (month < 1 || month > 12) {
    throw new Error("Month must be between 1 and 12.");
  }
  if (monthStartDay < 1 || monthStartDay > 28) {
    throw new Error("monthStartDay must be between 1 and 28.");
  }

  const startYear = year;
  const startMonth = month;
  const startDate = `${String(startYear).padStart(4, "0")}-${String(startMonth).padStart(2, "0")}-${String(monthStartDay).padStart(2, "0")}`;

  let endDateObj: Date;
  if (monthStartDay === 1) {
    // Last day of the same calendar month
    endDateObj = new Date(Date.UTC(year, month, 0));
  } else {
    // Day before monthStartDay of the next calendar month
    endDateObj = new Date(Date.UTC(year, month, monthStartDay - 1));
  }

  const endDate = `${String(endDateObj.getUTCFullYear()).padStart(4, "0")}-${String(endDateObj.getUTCMonth() + 1).padStart(2, "0")}-${String(endDateObj.getUTCDate()).padStart(2, "0")}`;

  return {
    startDate,
    endDate,
    startUtc: getDhakaDayBoundsUtc(startDate).startUtc,
    endUtc: getDhakaDayBoundsUtc(endDate).endUtc,
  };
}
