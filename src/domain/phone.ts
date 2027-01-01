import { toEnglishDigits } from "./format";

/**
 * Converts a saved phone number to the digits-only international form WhatsApp
 * needs. Local Bangladeshi numbers (01XXXXXXXXX) get the 880 country code.
 */
export function toWhatsAppNumber(phone: string | null): string | null {
  if (!phone) return null;
  const raw = toEnglishDigits(phone).trim();
  const digits = raw.replace(/\D/g, "");
  if (/^01\d{9}$/.test(digits)) return `88${digits}`;
  if (/^8801\d{9}$/.test(digits)) return digits;
  if (raw.startsWith("+") && digits.length >= 8 && digits.length <= 15) {
    return digits;
  }
  return null;
}
