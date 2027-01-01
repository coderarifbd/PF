import type { Metadata } from "next";
import { requireActiveUser } from "@/dal/context";
import { getDashboardData } from "@/dal/dashboard";
import { SavingsCalculator } from "@/components/calculators/savings-calculator";
import { ZakatCalculator } from "@/components/calculators/zakat-calculator";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.calculators.title,
  robots: { index: false, follow: false },
};

export default async function CalculatorsPage() {
  const user = await requireActiveUser();
  const { netWorth, mainCurrency, digitStyle } = await getDashboardData(user);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.calculators.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {BN.calculators.subtitle}
        </p>
      </div>
      <SavingsCalculator currency={mainCurrency} digitStyle={digitStyle} />
      <ZakatCalculator
        currency={mainCurrency}
        digitStyle={digitStyle}
        cashMinor={Math.max(0, netWorth.totalAssetsMinor)}
        receivablesMinor={netWorth.receivablesMinor}
        debtsMinor={netWorth.payablesMinor + netWorth.creditCardDuesMinor}
      />
    </div>
  );
}
