import type { CurrencyCode } from "./format";

export type TransactionType =
  | "income"
  | "expense"
  | "transfer_out"
  | "transfer_in"
  | "loan_given"
  | "loan_taken"
  | "loan_repayment_in"
  | "loan_repayment_out"
  | "adjustment";

export type AccountType =
  | "cash"
  | "bank"
  | "bkash"
  | "nagad"
  | "rocket"
  | "payoneer"
  | "binance"
  | "savings"
  | "credit_card";

export const RATE_SCALE = 1_000_000;

/**
 * Converts a human-entered exchange rate (e.g. "121.50" or "১২১.৫০") into integer
 * micros (rate * 1,000,000) without floating-point drift.
 */
export function parseExchangeRateToMicros(rawRate: string): number | null {
  const normalized = rawRate
    .replace(/[০-৯]/g, (ch) => String("০১২৩৪৫৬৭৮৯".indexOf(ch)))
    .replace(/[,\s]/g, "")
    .trim();

  if (!normalized) return null;
  const match = /^(\d+)(?:\.(\d{0,6}))?$/.exec(normalized);
  if (!match) return null;

  const whole = Number(match[1] ?? "0");
  const frac = Number((match[2] ?? "").padEnd(6, "0"));
  const micros = whole * RATE_SCALE + frac;

  if (!Number.isSafeInteger(micros) || micros <= 0) {
    return null;
  }
  return micros;
}

/**
 * Converts an integer minor amount from a foreign currency to the base currency
 * using exact BigInt arithmetic with half-away-from-zero rounding.
 * Example: 10000 cents ($100.00) at 121_500_000 micros (121.50 BDT/USD) -> 1_215_000 paisa (৳12,150.00).
 */
export function convertToBaseMinor(
  amountMinor: number,
  exchangeRateMicros: number,
): number {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error("amountMinor must be a safe integer.");
  }
  if (!Number.isSafeInteger(exchangeRateMicros) || exchangeRateMicros <= 0) {
    throw new Error("exchangeRateMicros must be a positive safe integer.");
  }

  if (exchangeRateMicros === RATE_SCALE) {
    return amountMinor;
  }

  const sign = amountMinor < 0 ? -1n : 1n;
  const absAmount = BigInt(Math.abs(amountMinor));
  const rate = BigInt(exchangeRateMicros);
  const scale = BigInt(RATE_SCALE);

  // Half-away-from-zero integer rounding
  const rounded = (absAmount * rate + scale / 2n) / scale;
  const result = Number(sign * rounded);

  if (!Number.isSafeInteger(result)) {
    throw new Error("Converted amount exceeds safe integer range.");
  }
  return result;
}

/**
 * Computes the effective exchange rate in micros from a cross-currency transfer
 * where both exact sent and received amounts are known.
 */
export function computeEffectiveRateMicros(
  sentMinor: number,
  receivedMinor: number,
): number {
  if (!Number.isSafeInteger(sentMinor) || sentMinor <= 0) {
    throw new Error("sentMinor must be a positive integer.");
  }
  if (!Number.isSafeInteger(receivedMinor) || receivedMinor <= 0) {
    throw new Error("receivedMinor must be a positive integer.");
  }

  const sent = BigInt(sentMinor);
  const received = BigInt(receivedMinor);
  const scale = BigInt(RATE_SCALE);
  const micros = (received * scale + sent / 2n) / sent;
  const result = Number(micros);

  if (!Number.isSafeInteger(result) || result <= 0) {
    throw new Error("Computed exchange rate out of valid range.");
  }
  return result;
}

/**
 * Classification rules (Section 5: Money rules).
 * Transfers, loan principal, savings transfers, and adjustments are NEVER
 * counted as income or expense.
 */
export function isCountedAsIncome(type: TransactionType): boolean {
  return type === "income";
}

export function isCountedAsExpense(type: TransactionType): boolean {
  return type === "expense";
}

export function isTransferType(type: TransactionType): boolean {
  return type === "transfer_out" || type === "transfer_in";
}

export function isLoanPrincipalType(type: TransactionType): boolean {
  return (
    type === "loan_given" ||
    type === "loan_taken" ||
    type === "loan_repayment_in" ||
    type === "loan_repayment_out"
  );
}

export function isAdjustmentType(type: TransactionType): boolean {
  return type === "adjustment";
}

export interface LedgerEntry {
  accountId: string;
  type: TransactionType;
  signedAmountMinor: number;
  baseAmountMinor: number;
  currency: CurrencyCode;
  deletedAt: Date | null;
}

/**
 * Derives an account's current balance strictly from its opening balance plus
 * all non-deleted transactions belonging to that account.
 */
export function deriveAccountBalance(
  openingBalanceMinor: number,
  entries: ReadonlyArray<Pick<LedgerEntry, "signedAmountMinor" | "deletedAt">>,
): number {
  let balance = openingBalanceMinor;
  for (const entry of entries) {
    if (entry.deletedAt !== null) continue;
    balance += entry.signedAmountMinor;
  }
  return balance;
}

/**
 * Calculates the exact adjustment transaction signed amount needed to reconcile
 * an account's derived balance with the user's real-world balance ("ব্যালেন্স মিলান").
 * Returns 0 if already balanced.
 */
export function calculateReconciliationAdjustment(
  currentDerivedBalanceMinor: number,
  realBalanceMinor: number,
): number {
  if (
    !Number.isSafeInteger(currentDerivedBalanceMinor) ||
    !Number.isSafeInteger(realBalanceMinor)
  ) {
    throw new Error("Balances must be safe integers in minor units.");
  }
  return realBalanceMinor - currentDerivedBalanceMinor;
}

export interface PeriodSummary {
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
  adjustmentsMinor: number;
}

/**
 * Computes income, expense, net, and separate adjustments in the user's base currency.
 * Transfers and loan principal movements are strictly excluded from income/expense.
 */
export function summarizePeriodInBaseCurrency(
  entries: ReadonlyArray<Pick<LedgerEntry, "type" | "baseAmountMinor" | "deletedAt">>,
): PeriodSummary {
  let incomeMinor = 0;
  let expenseMinor = 0;
  let adjustmentsMinor = 0;

  for (const entry of entries) {
    if (entry.deletedAt !== null) continue;

    if (isCountedAsIncome(entry.type)) {
      incomeMinor += Math.abs(entry.baseAmountMinor);
    } else if (isCountedAsExpense(entry.type)) {
      expenseMinor += Math.abs(entry.baseAmountMinor);
    } else if (isAdjustmentType(entry.type)) {
      adjustmentsMinor += entry.baseAmountMinor;
    }
  }

  return {
    incomeMinor,
    expenseMinor,
    netMinor: incomeMinor - expenseMinor,
    adjustmentsMinor,
  };
}

export interface NetWorthInput {
  /** Asset account balances already converted to main currency (excludes credit cards) */
  assetAccountsBaseMinor: number[];
  /** Credit card balances stored as <= 0 liability in main currency */
  creditCardBalancesBaseMinor: number[];
  /** Total open receivables in main currency (>= 0) */
  receivablesBaseMinor: number;
  /** Total open payables in main currency (>= 0) */
  payablesBaseMinor: number;
}

export interface NetWorthBreakdown {
  totalAssetsMinor: number;
  creditCardDuesMinor: number;
  receivablesMinor: number;
  payablesMinor: number;
  netWorthMinor: number;
}

/**
 * Net Worth = Asset Accounts + Receivables - Payables - Credit Card Dues.
 */
export function deriveNetWorth(input: NetWorthInput): NetWorthBreakdown {
  const totalAssetsMinor = input.assetAccountsBaseMinor.reduce(
    (sum, v) => sum + v,
    0,
  );
  // Credit card balances are negative when owed; dues are shown as positive liability
  const creditCardDuesMinor = input.creditCardBalancesBaseMinor.reduce(
    (sum, v) => sum + (v < 0 ? Math.abs(v) : 0),
    0,
  );
  const creditCardSurplusMinor = input.creditCardBalancesBaseMinor.reduce(
    (sum, v) => sum + (v > 0 ? v : 0),
    0,
  );

  const netWorthMinor =
    totalAssetsMinor +
    creditCardSurplusMinor +
    input.receivablesBaseMinor -
    input.payablesBaseMinor -
    creditCardDuesMinor;

  return {
    totalAssetsMinor: totalAssetsMinor + creditCardSurplusMinor,
    creditCardDuesMinor,
    receivablesMinor: input.receivablesBaseMinor,
    payablesMinor: input.payablesBaseMinor,
    netWorthMinor,
  };
}

/**
 * Validates a loan principal repayment against the remaining principal.
 * Per confirmed rule: strictly blocks any principal repayment exceeding remaining balance.
 */
export function validateLoanPrincipalRepayment(params: {
  principalMinor: number;
  alreadyRepaidMinor: number;
  repaymentMinor: number;
}): { ok: true; remainingAfterMinor: number } | { ok: false; remainingBeforeMinor: number } {
  const { principalMinor, alreadyRepaidMinor, repaymentMinor } = params;
  const remainingBeforeMinor = Math.max(0, principalMinor - alreadyRepaidMinor);

  if (
    !Number.isSafeInteger(repaymentMinor) ||
    repaymentMinor <= 0 ||
    repaymentMinor > remainingBeforeMinor
  ) {
    return { ok: false, remainingBeforeMinor };
  }

  return {
    ok: true,
    remainingAfterMinor: remainingBeforeMinor - repaymentMinor,
  };
}
