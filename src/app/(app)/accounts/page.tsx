import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, PlusCircle, Wallet } from "lucide-react";
import { requireActiveUser } from "@/dal/context";
import { listAccountsWithBalances } from "@/dal/accounts";
import { getOrCreateUserSettings } from "@/dal/settings";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CreateAccountForm } from "@/components/accounts/create-account-form";
import { formatMoney, toBanglaDigits } from "@/domain/format";
import { convertToBaseMinor, RATE_SCALE } from "@/domain/money";
import { getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.accounts.title,
  robots: { index: false, follow: false },
};

export default async function AccountsPage() {
  const user = await requireActiveUser();
  const [userSettings, allAccounts] = await Promise.all([
    getOrCreateUserSettings(user),
    listAccountsWithBalances(user),
  ]);

  const activeAccounts = allAccounts.filter((a) => !a.isArchived);
  const archivedAccounts = allAccounts.filter((a) => a.isArchived);

  const digitStyle = userSettings.digitStyle;
  const mainCurrency = userSettings.mainCurrency;
  const usdRateMicros = userSettings.defaultUsdRateMicros;

  // Separate totals by currency — never mix currencies without converting
  const bdtTotalMinor = activeAccounts
    .filter((a) => a.currency === "BDT")
    .reduce((sum, a) => sum + a.currentBalanceMinor, 0);

  const usdTotalMinor = activeAccounts
    .filter((a) => a.currency === "USD")
    .reduce((sum, a) => sum + a.currentBalanceMinor, 0);

  const hasUsdAccounts = activeAccounts.some((a) => a.currency === "USD");
  const hasBdtAccounts = activeAccounts.some((a) => a.currency === "BDT");

  let convertedTotalMinor = 0;
  for (const acc of activeAccounts) {
    if (acc.currency === mainCurrency) {
      convertedTotalMinor += acc.currentBalanceMinor;
    } else if (acc.currency === "USD" && mainCurrency === "BDT") {
      convertedTotalMinor += convertToBaseMinor(
        acc.currentBalanceMinor,
        usdRateMicros,
      );
    } else {
      const invRate = Math.max(
        1,
        Math.round((RATE_SCALE * RATE_SCALE) / usdRateMicros),
      );
      convertedTotalMinor += convertToBaseMinor(
        acc.currentBalanceMinor,
        invRate,
      );
    }
  }

  const rateDisplay = (usdRateMicros / RATE_SCALE).toFixed(2);
  const rateFormatted =
    digitStyle === "bn" ? toBanglaDigits(rateDisplay) : rateDisplay;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.accounts.title}
        </h1>
        <p className="text-sm text-muted-foreground">{BN.accounts.subtitle}</p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.accounts.convertedTotal}</CardDescription>
            <CardTitle className="text-2xl">
              {formatMoney(convertedTotalMinor, {
                currency: mainCurrency,
                digitStyle,
              })}
            </CardTitle>
          </CardHeader>
          {hasUsdAccounts && hasBdtAccounts ? (
            <CardContent className="pt-0 text-xs text-muted-foreground">
              {BN.accounts.rateUsed(rateFormatted)}
            </CardContent>
          ) : null}
        </Card>

        {hasBdtAccounts ? (
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{BN.accounts.totalBdt}</CardDescription>
              <CardTitle className="text-xl">
                {formatMoney(bdtTotalMinor, { currency: "BDT", digitStyle })}
              </CardTitle>
            </CardHeader>
          </Card>
        ) : null}

        {hasUsdAccounts ? (
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{BN.accounts.totalUsd}</CardDescription>
              <CardTitle className="text-xl">
                {formatMoney(usdTotalMinor, { currency: "USD", digitStyle })}
              </CardTitle>
            </CardHeader>
          </Card>
        ) : null}
      </div>

      {/* Active Accounts List */}
      {activeAccounts.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Wallet className="h-8 w-8 text-muted-foreground" />
            <p className="font-medium text-foreground">
              {BN.accounts.emptyTitle}
            </p>
            <p className="text-sm text-muted-foreground">
              {BN.accounts.emptyBody}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {activeAccounts.map((acc) => {
            const isCreditCard = acc.type === "credit_card";
            const displayAmount = isCreditCard
              ? Math.abs(acc.currentBalanceMinor)
              : acc.currentBalanceMinor;

            return (
              <Link
                key={acc.id}
                href={`/accounts/${acc.id}`}
                className="group flex min-h-[76px] items-center justify-between rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/30"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="h-10 w-10 shrink-0 rounded-lg"
                    style={{ backgroundColor: acc.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {acc.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {BN.accounts.types[acc.type]} · {acc.currency}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-right">
                  <div>
                    <p className="text-base font-bold text-foreground">
                      {formatMoney(displayAmount, {
                        currency: acc.currency,
                        digitStyle,
                      })}
                    </p>
                    {isCreditCard ? (
                      <p className="text-[11px] font-medium text-destructive">
                        {BN.accounts.creditCardDue}
                      </p>
                    ) : null}
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Add Account Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <PlusCircle className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg">{BN.accounts.addAccount}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <CreateAccountForm defaultDate={getDhakaDateString()} />
        </CardContent>
      </Card>

      {/* Archived Accounts */}
      {archivedAccounts.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {BN.accounts.archivedSection}
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {archivedAccounts.map((acc) => (
              <Link
                key={acc.id}
                href={`/accounts/${acc.id}`}
                className="flex min-h-[60px] items-center justify-between rounded-lg border border-border bg-card/60 px-4 py-3 opacity-70 hover:opacity-100"
              >
                <div>
                  <p className="font-medium text-foreground">{acc.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {BN.accounts.types[acc.type]} · {acc.currency}
                  </p>
                </div>
                <span className="text-sm font-semibold text-foreground">
                  {formatMoney(acc.currentBalanceMinor, {
                    currency: acc.currency,
                    digitStyle,
                  })}
                </span>
              </Link>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
