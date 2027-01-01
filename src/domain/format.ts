export type CurrencyCode = "BDT" | "USD";
export type DigitStyle = "bn" | "en";

const BANGLA_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;

/**
 * Converts ASCII digits 0-9 to Bangla digits ০-৯.
 */
export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}

/**
 * Converts Bangla digits ০-৯ to ASCII digits 0-9.
 */
export function toEnglishDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => {
    const idx = BANGLA_DIGITS.indexOf(ch as (typeof BANGLA_DIGITS)[number]);
    return idx >= 0 ? String(idx) : ch;
  });
}

/**
 * Formats an integer string using Bangladeshi/Indian grouping (3, then 2, 2, ...).
 * Example: "125000" -> "1,25,000", "12345678" -> "1,23,45,678"
 */
export function groupBangladeshiInteger(intStr: string): string {
  const digits = intStr.replace(/^0+(?=\d)/, "");
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${groupedRest},${lastThree}`;
}

/**
 * Formats an integer string using international 3-digit grouping (for USD).
 * Example: "125000" -> "125,000"
 */
export function groupInternationalInteger(intStr: string): string {
  const digits = intStr.replace(/^0+(?=\d)/, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export interface FormatMoneyOptions {
  currency?: CurrencyCode;
  digitStyle?: DigitStyle;
  showPlusSign?: boolean;
  hideDecimals?: boolean;
  masked?: boolean;
}

/**
 * Formats integer minor units (paisa/cents) into display currency string.
 * Example (BDT, bn): 12500000 -> "৳১,২৫,০০০.০০"
 * Example (BDT, en): -5025 -> "-৳50.25"
 * Example (USD, en): 125050 -> "$1,250.50"
 */
export function formatMoney(
  minorAmount: number,
  options: FormatMoneyOptions = {},
): string {
  const {
    currency = "BDT",
    digitStyle = "bn",
    showPlusSign = false,
    hideDecimals = false,
    masked = false,
  } = options;

  const symbol = currency === "USD" ? "$" : "৳";

  if (masked) {
    return `${symbol}••••••`;
  }

  if (!Number.isSafeInteger(minorAmount)) {
    throw new Error("Money amount must be a safe integer in minor units.");
  }

  const isNegative = minorAmount < 0;
  const absMinor = Math.abs(minorAmount);
  const whole = Math.floor(absMinor / 100);
  const fraction = absMinor % 100;

  const groupedWhole =
    currency === "BDT"
      ? groupBangladeshiInteger(String(whole))
      : groupInternationalInteger(String(whole));

  const decimalPart = hideDecimals
    ? ""
    : `.${String(fraction).padStart(2, "0")}`;

  const sign = isNegative ? "-" : showPlusSign && minorAmount > 0 ? "+" : "";
  const formatted = `${sign}${symbol}${groupedWhole}${decimalPart}`;

  return digitStyle === "bn" ? toBanglaDigits(formatted) : formatted;
}

/**
 * Parses a user-entered money string (accepting both Bangla ০-৯ and English 0-9,
 * commas, currency symbols, and optional decimal up to 2 digits) into exact
 * integer minor units (paisa/cents) WITHOUT floating-point arithmetic.
 *
 * Returns null if the input is invalid.
 */
export function parseMoneyInputToMinor(rawInput: string): number | null {
  const trimmed = toEnglishDigits(rawInput)
    .replace(/[৳$,\s]/g, "")
    .trim();

  if (trimmed.length === 0) {
    return null;
  }

  const match = /^([+-])?(\d+)(?:\.(\d{0,2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }

  const signStr = match[1];
  const wholeStr = match[2] ?? "0";
  const fracRaw = match[3] ?? "";
  const fracPadded = fracRaw.padEnd(2, "0");

  const whole = Number(wholeStr);
  const frac = Number(fracPadded);

  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) {
    return null;
  }

  const totalMinor = whole * 100 + frac;
  if (!Number.isSafeInteger(totalMinor)) {
    return null;
  }

  if (totalMinor === 0) {
    return 0;
  }

  return signStr === "-" ? -totalMinor : totalMinor;
}
