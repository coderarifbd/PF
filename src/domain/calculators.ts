/** Savings and zakat arithmetic in integer minor units. */

const BP = 10_000n; // 100% in basis points

const divRound = (a: bigint, b: bigint) => (a + b / 2n) / b;

export interface SavingsInput {
  /** Paid once at the start (FDR) */
  initialMinor: number;
  /** Paid at the start of every month (DPS) */
  monthlyMinor: number;
  /** 9.5% = 950 */
  annualRateBp: number;
  months: number;
  /** Months between adding profit to the balance; 0 = only at the end */
  compoundEveryMonths: number;
  /** Tax the bank takes from profit; 10% = 1000 */
  taxOnProfitBp: number;
}

export interface SavingsResult {
  depositedMinor: number;
  profitMinor: number;
  taxMinor: number;
  maturityMinor: number;
}

export function projectSavings(input: SavingsInput): SavingsResult {
  const rate = BigInt(input.annualRateBp);
  let balance = BigInt(input.initialMinor);
  let deposited = balance;
  let profit = 0n;
  let tax = 0n;
  let accrued = 0n; // profit not yet added, times 12 * BP

  for (let month = 1; month <= input.months; month++) {
    balance += BigInt(input.monthlyMinor);
    deposited += BigInt(input.monthlyMinor);
    accrued += balance * rate;

    const isLast = month === input.months;
    const isPayout =
      input.compoundEveryMonths > 0 && month % input.compoundEveryMonths === 0;
    if (isLast || isPayout) {
      const gross = divRound(accrued, 12n * BP);
      const cut = divRound(gross * BigInt(input.taxOnProfitBp), BP);
      accrued = 0n;
      profit += gross;
      tax += cut;
      balance += gross - cut;
    }
  }

  return {
    depositedMinor: Number(deposited),
    profitMinor: Number(profit),
    taxMinor: Number(tax),
    maturityMinor: Number(balance),
  };
}

/** Nisab: 7.5 bhori of gold or 52.5 bhori of silver, kept here in tenths. */
const NISAB_BHORI_TENTHS = { gold: 75, silver: 525 } as const;

export interface ZakatResult {
  netMinor: number;
  nisabMinor: number;
  isDue: boolean;
  zakatMinor: number;
}

export function calculateZakat(input: {
  assetsMinor: number;
  debtsMinor: number;
  basis: "gold" | "silver";
  pricePerBhoriMinor: number;
}): ZakatResult {
  const netMinor = Math.max(0, input.assetsMinor - input.debtsMinor);
  const nisabMinor = Math.round(
    (input.pricePerBhoriMinor * NISAB_BHORI_TENTHS[input.basis]) / 10,
  );
  const isDue = nisabMinor > 0 && netMinor >= nisabMinor;
  return {
    netMinor,
    nisabMinor,
    isDue,
    // 2.5% is one fortieth
    zakatMinor: isDue ? Math.round(netMinor / 40) : 0,
  };
}
