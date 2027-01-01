"use client";

import { useState } from "react";
import {
  NumberField,
  ResultRow,
  SelectField,
} from "@/components/calculators/calculator-parts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { calculateZakat } from "@/domain/calculators";
import {
  formatMoney,
  parseMoneyInputToMinor,
  type CurrencyCode,
  type DigitStyle,
} from "@/domain/format";
import { BN } from "@/i18n/bn";

const toInput = (minor: number) => (minor > 0 ? (minor / 100).toFixed(2) : "");

export function ZakatCalculator({
  currency,
  digitStyle,
  cashMinor,
  receivablesMinor,
  debtsMinor,
}: {
  currency: CurrencyCode;
  digitStyle: DigitStyle;
  cashMinor: number;
  receivablesMinor: number;
  debtsMinor: number;
}) {
  const T = BN.calculators;
  const [cash, setCash] = useState(toInput(cashMinor));
  const [receivables, setReceivables] = useState(toInput(receivablesMinor));
  const [metals, setMetals] = useState("");
  const [goods, setGoods] = useState("");
  const [debts, setDebts] = useState(toInput(debtsMinor));
  const [basis, setBasis] = useState<"silver" | "gold">("silver");
  const [price, setPrice] = useState("");

  const read = (raw: string) =>
    raw.trim() ? parseMoneyInputToMinor(raw) : 0;
  const assets = [cash, receivables, metals, goods].map(read);
  const debt = read(debts);
  const pricePerBhori = read(price);

  const numbers = [...assets, debt, pricePerBhori];
  const isValid = numbers.every(
    (n): n is number => n !== null && n >= 0 && n <= 1_000_000_000_000,
  );
  const result =
    isValid && pricePerBhori
      ? calculateZakat({
          assetsMinor: assets.reduce<number>((s, n) => s + (n ?? 0), 0),
          debtsMinor: debt ?? 0,
          basis,
          pricePerBhoriMinor: pricePerBhori,
        })
      : null;
  const fmt = (minor: number) => formatMoney(minor, { currency, digitStyle });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{T.zakatTitle}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{T.zakatPrefilled}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="zakat-cash"
            label={T.zakatCash}
            value={cash}
            onChange={setCash}
          />
          <NumberField
            id="zakat-receivables"
            label={T.zakatReceivables}
            value={receivables}
            onChange={setReceivables}
          />
          <NumberField
            id="zakat-metals"
            label={T.zakatMetals}
            value={metals}
            onChange={setMetals}
          />
          <NumberField
            id="zakat-goods"
            label={T.zakatGoods}
            value={goods}
            onChange={setGoods}
          />
          <NumberField
            id="zakat-debts"
            label={T.zakatDebts}
            value={debts}
            onChange={setDebts}
          />
          <SelectField
            id="zakat-basis"
            label={T.zakatBasis}
            value={basis}
            onChange={setBasis}
            options={[
              { value: "silver", label: T.silverBasis },
              { value: "gold", label: T.goldBasis },
            ]}
          />
          <NumberField
            id="zakat-price"
            label={basis === "silver" ? T.silverPrice : T.goldPrice}
            hint={T.priceHint}
            value={price}
            onChange={setPrice}
          />
        </div>

        <div aria-live="polite">
          {result ? (
            <dl className="space-y-2 rounded-lg bg-muted/40 p-4 text-sm">
              <ResultRow label={T.zakatNet} value={fmt(result.netMinor)} />
              <ResultRow label={T.nisab} value={fmt(result.nisabMinor)} />
              <ResultRow
                label={T.zakatDue}
                value={result.isDue ? fmt(result.zakatMinor) : T.zakatNotDue}
                strong
              />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              {isValid ? T.zakatEmpty : T.invalidNumber}
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{T.zakatNote}</p>
      </CardContent>
    </Card>
  );
}
