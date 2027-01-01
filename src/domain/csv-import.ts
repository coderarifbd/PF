import { parseMoneyInputToMinor, toEnglishDigits } from "./format";
import { USER_LIMITS } from "./limits";

/**
 * Lightweight RFC-4180 CSV parser (handles quoted cells and commas inside quotes).
 */
export function parseCsvText(rawText: string): string[][] {
  const clean = rawText.replace(/^\uFEFF/, "").trim();
  if (!clean) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = "";
        i += 1;
      } else if (ch === "\n") {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }

  return rows.slice(0, USER_LIMITS.maxCsvImportRows + 1);
}

/**
 * Accepts YYYY-MM-DD or DD/MM/YYYY (with Bangla or English digits) -> YYYY-MM-DD.
 */
export function normalizeCsvDate(raw: string): string | null {
  const s = toEnglishDigits(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return s;
  }
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    const dd = dmy[1]!.padStart(2, "0");
    const mm = dmy[2]!.padStart(2, "0");
    const yyyy = dmy[3]!;
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

export interface ParsedCsvTxRow {
  dhakaDate: string;
  type: "income" | "expense";
  amountMinor: number;
  note: string;
}

export function mapCsvRowsToTransactions(params: {
  dataRows: string[][];
  dateCol: number;
  amountCol: number;
  typeCol: number | null;
  noteCol: number | null;
}): { valid: ParsedCsvTxRow[]; skippedInvalid: number } {
  const valid: ParsedCsvTxRow[] = [];
  let skippedInvalid = 0;

  for (const r of params.dataRows) {
    const dateVal = normalizeCsvDate(r[params.dateCol] ?? "");
    const amountMinor = parseMoneyInputToMinor(r[params.amountCol] ?? "");
    if (!dateVal || amountMinor === null || amountMinor === 0) {
      skippedInvalid += 1;
      continue;
    }

    let type: "income" | "expense" = amountMinor > 0 ? "income" : "expense";
    if (params.typeCol !== null && r[params.typeCol]) {
      const rawType = r[params.typeCol]!.toLowerCase();
      if (rawType.includes("income") || rawType.includes("আয়")) {
        type = "income";
      } else if (rawType.includes("expense") || rawType.includes("ব্যয়")) {
        type = "expense";
      }
    }

    const note =
      params.noteCol !== null ? (r[params.noteCol] ?? "").slice(0, 250) : "";

    valid.push({
      dhakaDate: dateVal,
      type,
      amountMinor: Math.abs(amountMinor),
      note,
    });
  }

  return { valid, skippedInvalid };
}
