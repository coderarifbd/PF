"use client";

import { useState } from "react";
import {
  NumberField,
  ResultRow,
  SelectField,
} from "@/components/calculators/calculator-parts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { projectSavings } from "@/domain/calculators";
import {
  formatMoney,
  parseMoneyInputToMinor,
  toEnglishDigits,
  type CurrencyCode,
  type DigitStyle,
} from "@/domain/format";
import { BN } from "@/i18n/bn";

const MAX_MONTHS = 360;
const MAX_AMOUNT_MINOR = 100_000_000_000; // 100 crore

export function SavingsCalculator({
  currency,
  digitStyle,
}: {
  currency: CurrencyCode;
  digitStyle: DigitStyle;
}) {
  const T = BN.calculators;
  const [kind, setKind] = useState<"dps" | "fdr">("dps");
  const [amount, setAmount] = useState("");
  const [rate, setRate] = useState("");
  const [months, setMonths] = useState("");
  const [every, setEvery] = useState<"1" | "3" | "6" | "12" | "0">("12");
  const [tax, setTax] = useState("");

  const amountMinor = parseMoneyInputToMinor(amount) ?? 0;
  // Two decimals of a percent are the same digits as minor units.
  const rateBp = parseMoneyInputToMinor(rate) ?? 0;
  const taxBp = tax.trim() ? parseMoneyInputToMinor(tax) : 0;
  const monthCount = Number(toEnglishDigits(months.trim()) || "0");

  const isValid =
    amountMinor > 0 &&
    amountMinor <= MAX_AMOUNT_MINOR &&
    rateBp > 0 &&
    rateBp <= 10_000 &&
    taxBp !== null &&
    taxBp >= 0 &&
    taxBp <= 10_000 &&
    Number.isInteger(monthCount) &&
    monthCount >= 1 &&
    monthCount <= MAX_MONTHS;

  const result = isValid
    ? projectSavings({
        initialMinor: kind === "fdr" ? amountMinor : 0,
        monthlyMinor: kind === "dps" ? amountMinor : 0,
        annualRateBp: rateBp,
        months: monthCount,
        compoundEveryMonths: Number(every),
        taxOnProfitBp: taxBp,
      })
    : null;
  const fmt = (minor: number) => formatMoney(minor, { currency, digitStyle });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{T.savingsTitle}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="savings-kind"
            label={T.savingsKind}
            value={kind}
            onChange={setKind}
            options={[
              { value: "dps", label: T.dps },
              { value: "fdr", label: T.fdr },
            ]}
          />
          <NumberField
            id="savings-amount"
            label={kind === "dps" ? T.monthlyDeposit : T.oneTimeDeposit}
            value={amount}
            onChange={setAmount}
          />
          <NumberField
            id="savings-rate"
            label={T.annualRate}
            value={rate}
            onChange={setRate}
          />
          <NumberField
            id="savings-months"
            label={T.months}
            value={months}
            onChange={setMonths}
          />
          <SelectField
            id="savings-every"
            label={T.compoundEvery}
            value={every}
            onChange={setEvery}
            options={[
              { value: "1", label: T.everyMonth },
              { value: "3", label: T.everyQuarter },
              { value: "6", label: T.everyHalfYear },
              { value: "12", label: T.everyYear },
              { value: "0", label: T.atMaturity },
            ]}
          />
          <NumberField
            id="savings-tax"
            label={T.taxOnProfit}
            hint={T.taxHint}
            value={tax}
            onChange={setTax}
          />
        </div>

        <div aria-live="polite">
          {result ? (
            <dl className="space-y-2 rounded-lg bg-muted/40 p-4 text-sm">
              <ResultRow
                label={T.deposited}
                value={fmt(result.depositedMinor)}
              />
              <ResultRow label={T.profit} value={fmt(result.profitMinor)} />
              {result.taxMinor > 0 ? (
                <ResultRow label={T.tax} value={fmt(result.taxMinor)} />
              ) : null}
              <ResultRow
                label={T.maturity}
                value={fmt(result.maturityMinor)}
                strong
              />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{T.savingsEmpty}</p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{T.savingsNote}</p>
      </CardContent>
    </Card>
  );
}
