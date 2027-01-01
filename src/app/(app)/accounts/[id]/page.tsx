import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { requireActiveUser } from "@/dal/context";
import {
  getAccountWithBalanceById,
  listRecentAccountTransactions,
} from "@/dal/accounts";
import { getOrCreateUserSettings } from "@/dal/settings";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ReconcileForm } from "@/components/accounts/reconcile-form";
import { EditAccountForm } from "@/components/accounts/edit-account-form";
import { AccountArchiveButton } from "@/components/accounts/account-archive-button";
import { formatMoney } from "@/domain/format";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.accounts.title,
  robots: { index: false, follow: false },
};

export default async function AccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    notFound();
  }

  const user = await requireActiveUser();
  const [userSettings, account, recentTx] = await Promise.all([
    getOrCreateUserSettings(user),
    getAccountWithBalanceById(id, user),
    listRecentAccountTransactions(id, 20, user),
  ]);

  if (!account) {
    notFound();
  }

  const digitStyle = userSettings.digitStyle;
  const isCreditCard = account.type === "credit_card";
  const displayBalance = isCreditCard
    ? Math.abs(account.currentBalanceMinor)
    : account.currentBalanceMinor;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon" aria-label={BN.app.back}>
            <Link href="/accounts">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {account.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              {BN.accounts.types[account.type]} · {account.currency}
            </p>
          </div>
        </div>

        <AccountArchiveButton
          accountId={account.id}
          isArchived={account.isArchived}
        />
      </div>

      {/* Balance Card */}
      <Card>
        <CardHeader>
          <CardDescription>
            {isCreditCard
              ? BN.accounts.creditCardDue
              : BN.accounts.currentBalance}
          </CardDescription>
          <CardTitle className="text-3xl">
            {formatMoney(displayBalance, {
              currency: account.currency,
              digitStyle,
            })}
          </CardTitle>
        </CardHeader>
      </Card>

      {/* Reconcile ("ব্যালেন্স মিলান") */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{BN.accounts.reconcileTitle}</CardTitle>
          <CardDescription>{BN.accounts.reconcileSubtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <ReconcileForm
            accountId={account.id}
            accountType={account.type}
            currency={account.currency}
            currentBalanceMinor={account.currentBalanceMinor}
            digitStyle={digitStyle}
          />
        </CardContent>
      </Card>

      {/* Recent Account Activity (e.g. reconciliation adjustments) */}
      {recentTx.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">সাম্প্রতিক লেনদেন ও অ্যাডজাস্টমেন্ট</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {recentTx.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div>
                  <p className="font-medium text-foreground">
                    {tx.note || tx.type}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDhakaDate(tx.dhakaDate, digitStyle)} ·{" "}
                    {tx.type === "adjustment" ? "অ্যাডজাস্টমেন্ট" : tx.type}
                  </p>
                </div>
                <span className="font-semibold text-foreground">
                  {formatMoney(tx.signedAmountMinor, {
                    currency: tx.currency,
                    digitStyle,
                    showPlusSign: true,
                  })}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Edit Account Metadata */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{BN.accounts.editAccount}</CardTitle>
        </CardHeader>
        <CardContent>
          <EditAccountForm account={account} />
        </CardContent>
      </Card>
    </div>
  );
}
