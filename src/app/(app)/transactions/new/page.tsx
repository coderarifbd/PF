import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listAccountsWithBalances } from "@/dal/accounts";
import { listCategoriesWithUsage } from "@/dal/categories";
import {
  getFrequentTemplates,
  getQuickAddDefaults,
  getTransactionById,
} from "@/dal/transactions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  QuickAddForm,
  type QuickAddInitialValues,
} from "@/components/transactions/quick-add-form";
import { getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.transactions.quickAddTitle,
  robots: { index: false, follow: false },
};

export default async function NewTransactionPage({
  searchParams,
}: {
  searchParams: Promise<{ duplicate?: string }>;
}) {
  const user = await requireActiveUser();
  const params = await searchParams;

  const [userSettings, allAccounts, allCategories, quickDefaults, templates] =
    await Promise.all([
      getOrCreateUserSettings(user),
      listAccountsWithBalances(user),
      listCategoriesWithUsage(user),
      getQuickAddDefaults(user),
      getFrequentTemplates(user),
    ]);

  const activeAccounts = allAccounts.filter((a) => !a.isArchived);
  const activeCategories = allCategories.filter((c) => !c.isArchived);

  let initial: QuickAddInitialValues | undefined;
  if (params.duplicate && z.string().uuid().safeParse(params.duplicate).success) {
    const dupTx = await getTransactionById(params.duplicate, user);
    if (dupTx && (dupTx.type === "expense" || dupTx.type === "income")) {
      initial = {
        mode: dupTx.type,
        amount: (Math.abs(dupTx.signedAmountMinor) / 100).toFixed(2),
        accountId: dupTx.accountId,
        categoryId: dupTx.categoryId ?? "",
        note: dupTx.note ?? "",
        tags: dupTx.tagNames.join(", "),
      };
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon" aria-label={BN.app.back}>
          <Link href="/transactions">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.transactions.quickAddTitle}
        </h1>
      </div>

      {activeAccounts.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">
              {BN.transactions.needAccountFirst}
            </p>
            <Button asChild>
              <Link href="/accounts">{BN.accounts.addAccount}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <QuickAddForm
          userId={user.id}
          templates={templates}
          accounts={activeAccounts.map((a) => ({
            id: a.id,
            name: a.name,
            currency: a.currency,
            type: a.type,
          }))}
          categories={activeCategories.map((c) => ({
            id: c.id,
            name: c.name,
            kind: c.kind,
            parentId: c.parentId,
            color: c.color,
          }))}
          recentCategoryIds={quickDefaults.recentCategoryIds}
          defaultAccountId={
            quickDefaults.lastAccountId ?? activeAccounts[0]!.id
          }
          defaultDate={getDhakaDateString()}
          mainCurrency={userSettings.mainCurrency}
          defaultUsdRateMicros={userSettings.defaultUsdRateMicros}
          digitStyle={userSettings.digitStyle}
          initial={initial}
        />
      )}
    </div>
  );
}
