import { describe, expect, it } from "vitest";
import {
  calculateReconciliationAdjustment,
  computeEffectiveRateMicros,
  convertToBaseMinor,
  deriveAccountBalance,
  deriveNetWorth,
  parseExchangeRateToMicros,
  RATE_SCALE,
  summarizePeriodInBaseCurrency,
  validateLoanPrincipalRepayment,
  type LedgerEntry,
} from "@/domain/money";

describe("Money & balance rules (Section 5 & 15)", () => {
  it("derives balances accurately after income, expense, transfer, fee, edit, soft-delete and restore", () => {
    const opening = 100_000; // ৳1,000.00
    const entries: LedgerEntry[] = [
      {
        accountId: "cash",
        type: "income",
        signedAmountMinor: 500_000, // +৳5,000
        baseAmountMinor: 500_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "cash",
        type: "expense",
        signedAmountMinor: -125_000, // -৳1,250
        baseAmountMinor: -125_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "cash",
        type: "transfer_out",
        signedAmountMinor: -200_000, // -৳2,000 to bank
        baseAmountMinor: -200_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "cash",
        type: "expense", // transfer fee
        signedAmountMinor: -1_500, // -৳15 fee
        baseAmountMinor: -1_500,
        currency: "BDT",
        deletedAt: null,
      },
    ];

    // 1000 + 5000 - 1250 - 2000 - 15 = 2735.00
    expect(deriveAccountBalance(opening, entries)).toBe(273_500);

    // Edit expense from -1250 to -1000
    const edited = entries.map((e, i) =>
      i === 1 ? { ...e, signedAmountMinor: -100_000, baseAmountMinor: -100_000 } : e,
    );
    expect(deriveAccountBalance(opening, edited)).toBe(298_500);

    // Soft-delete the expense
    const softDeleted = edited.map((e, i) =>
      i === 1 ? { ...e, deletedAt: new Date("2026-12-31T10:00:00Z") } : e,
    );
    expect(deriveAccountBalance(opening, softDeleted)).toBe(398_500);

    // Restore the expense
    const restored = softDeleted.map((e, i) =>
      i === 1 ? { ...e, deletedAt: null } : e,
    );
    expect(deriveAccountBalance(opening, restored)).toBe(298_500);
  });

  it("excludes transfers, loan principal, and adjustments from income/expense totals", () => {
    const entries: LedgerEntry[] = [
      {
        accountId: "bank",
        type: "income",
        signedAmountMinor: 5_000_000,
        baseAmountMinor: 5_000_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "bank",
        type: "expense",
        signedAmountMinor: -1_000_000,
        baseAmountMinor: -1_000_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "bank",
        type: "transfer_out",
        signedAmountMinor: -500_000,
        baseAmountMinor: -500_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "savings",
        type: "transfer_in",
        signedAmountMinor: 500_000,
        baseAmountMinor: 500_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "bank",
        type: "loan_given",
        signedAmountMinor: -300_000,
        baseAmountMinor: -300_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "bank",
        type: "loan_repayment_in",
        signedAmountMinor: 100_000,
        baseAmountMinor: 100_000,
        currency: "BDT",
        deletedAt: null,
      },
      {
        accountId: "cash",
        type: "adjustment",
        signedAmountMinor: -25_000,
        baseAmountMinor: -25_000,
        currency: "BDT",
        deletedAt: null,
      },
    ];

    const summary = summarizePeriodInBaseCurrency(entries);
    expect(summary.incomeMinor).toBe(5_000_000);
    expect(summary.expenseMinor).toBe(1_000_000);
    expect(summary.netMinor).toBe(4_000_000);
    expect(summary.adjustmentsMinor).toBe(-25_000);
  });

  it("handles USD income and USD -> BDT transfer with fee using exact integer math", () => {
    const rate121_5 = parseExchangeRateToMicros("১২১.৫০");
    expect(rate121_5).toBe(121_500_000);

    // $500.00 income at 121.50 BDT/USD -> ৳60,750.00 (6,075,000 paisa)
    const usdIncomeMinor = 50_000;
    const bdtValueAtTime = convertToBaseMinor(usdIncomeMinor, rate121_5!);
    expect(bdtValueAtTime).toBe(6_075_000);

    // Transfer $200.00 USD -> receive ৳24,000.00 BDT + $2.00 fee (at 120.00)
    const sentUsdMinor = 20_000;
    const receivedBdtMinor = 2_400_000;
    const effectiveRate = computeEffectiveRateMicros(
      sentUsdMinor,
      receivedBdtMinor,
    );
    expect(effectiveRate).toBe(120_000_000);

    const feeUsdMinor = -200; // -$2.00
    const feeBdtMinor = convertToBaseMinor(feeUsdMinor, effectiveRate);
    expect(feeBdtMinor).toBe(-24_000); // -৳240.00

    const usdBalance = deriveAccountBalance(0, [
      { signedAmountMinor: usdIncomeMinor, deletedAt: null },
      { signedAmountMinor: -sentUsdMinor, deletedAt: null },
      { signedAmountMinor: feeUsdMinor, deletedAt: null },
    ]);
    expect(usdBalance).toBe(29_800); // $298.00

    const bdtBalance = deriveAccountBalance(0, [
      { signedAmountMinor: receivedBdtMinor, deletedAt: null },
    ]);
    expect(bdtBalance).toBe(2_400_000); // ৳24,000.00

    // Base currency period summary: USD income + transfer fee only (transfer legs excluded)
    const summary = summarizePeriodInBaseCurrency([
      { type: "income", baseAmountMinor: bdtValueAtTime, deletedAt: null },
      { type: "transfer_out", baseAmountMinor: -receivedBdtMinor, deletedAt: null },
      { type: "transfer_in", baseAmountMinor: receivedBdtMinor, deletedAt: null },
      { type: "expense", baseAmountMinor: feeBdtMinor, deletedAt: null },
    ]);
    expect(summary.incomeMinor).toBe(6_075_000);
    expect(summary.expenseMinor).toBe(24_000);
    expect(summary.netMinor).toBe(6_051_000);
  });

  it("allows partial loan repayment and strictly blocks principal overpayment", () => {
    // Loan principal ৳500 (50,000 paisa)
    const partial = validateLoanPrincipalRepayment({
      principalMinor: 50_000,
      alreadyRepaidMinor: 0,
      repaymentMinor: 20_000,
    });
    expect(partial).toEqual({ ok: true, remainingAfterMinor: 30_000 });

    const exactFinal = validateLoanPrincipalRepayment({
      principalMinor: 50_000,
      alreadyRepaidMinor: 20_000,
      repaymentMinor: 30_000,
    });
    expect(exactFinal).toEqual({ ok: true, remainingAfterMinor: 0 });

    // Overpayment attempt (৳350 when only ৳300 remains) MUST be blocked
    const overpayment = validateLoanPrincipalRepayment({
      principalMinor: 50_000,
      alreadyRepaidMinor: 20_000,
      repaymentMinor: 35_000,
    });
    expect(overpayment).toEqual({ ok: false, remainingBeforeMinor: 30_000 });
  });

  it("computes Net Worth = Asset Accounts + Receivables - Payables - Credit Card Dues", () => {
    const nw = deriveNetWorth({
      assetAccountsBaseMinor: [1_000_000, 500_000], // ৳15,000
      creditCardBalancesBaseMinor: [-200_000], // ৳2,000 credit card due
      receivablesBaseMinor: 300_000, // ৳3,000 receivable
      payablesBaseMinor: 100_000, // ৳1,000 payable
    });

    expect(nw.totalAssetsMinor).toBe(1_500_000);
    expect(nw.creditCardDuesMinor).toBe(200_000);
    expect(nw.netWorthMinor).toBe(1_500_000); // 15,000 + 3,000 - 1,000 - 2,000 = 15,000
  });

  it("calculates reconciliation adjustment delta accurately", () => {
    expect(calculateReconciliationAdjustment(100_000, 125_000)).toBe(25_000);
    expect(calculateReconciliationAdjustment(100_000, 80_000)).toBe(-20_000);
    expect(calculateReconciliationAdjustment(100_000, 100_000)).toBe(0);
    expect(convertToBaseMinor(100_000, RATE_SCALE)).toBe(100_000);
  });
});
