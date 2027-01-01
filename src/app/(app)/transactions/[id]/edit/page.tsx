import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listAccountsWithBalances } from "@/dal/accounts";
import { listCategoriesWithUsage } from "@/dal/categories";
import { getTransactionById } from "@/dal/transactions";
import { listTransactionAttachments } from "@/dal/attachments";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EditTransactionForm } from "@/components/transactions/edit-transaction-form";
import { ReceiptUploader } from "@/components/transactions/receipt-uploader";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.transactions.editTitle,
  robots: { index: false, follow: false },
};

export default async function EditTransactionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    notFound();
  }

  const user = await requireActiveUser();
  const [userSettings, tx, allAccounts, allCategories, receipts] =
    await Promise.all([
      getOrCreateUserSettings(user),
      getTransactionById(id, user),
      listAccountsWithBalances(user),
      listCategoriesWithUsage(user),
      listTransactionAttachments(id, user),
    ]);

  if (!tx || tx.deletedAt !== null) {
    notFound();
  }
  if (tx.type !== "income" && tx.type !== "expense") {
    notFound();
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
          {BN.transactions.editTitle}
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {tx.type === "income"
              ? BN.transactions.typeIncome
              : BN.transactions.typeExpense}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EditTransactionForm
            tx={{
              id: tx.id,
              type: tx.type,
              accountId: tx.accountId,
              categoryId: tx.categoryId,
              signedAmountMinor: tx.signedAmountMinor,
              exchangeRateMicros: tx.exchangeRateMicros,
              dhakaDate: tx.dhakaDate,
              note: tx.note,
              tagNames: tx.tagNames,
            }}
            accounts={allAccounts.map((a) => ({
              id: a.id,
              name: a.name,
              currency: a.currency,
              type: a.type,
            }))}
            categories={allCategories.map((c) => ({
              id: c.id,
              name: c.name,
              kind: c.kind,
              parentId: c.parentId,
              color: c.color,
            }))}
            mainCurrency={userSettings.mainCurrency}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5">
          <ReceiptUploader
            transactionId={tx.id}
            initialReceipts={receipts.map((r) => ({
              id: r.id,
              mimeType: r.mimeType,
              sizeBytes: r.sizeBytes,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
