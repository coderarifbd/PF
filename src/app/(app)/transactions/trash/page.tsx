import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listTrashTransactions } from "@/dal/transactions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TrashListClient } from "@/components/transactions/trash-list-client";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.transactions.trashTitle,
  robots: { index: false, follow: false },
};

export default async function TrashPage() {
  const user = await requireActiveUser();
  const [userSettings, items] = await Promise.all([
    getOrCreateUserSettings(user),
    listTrashTransactions(user),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon" aria-label={BN.app.back}>
          <Link href="/transactions">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {BN.transactions.trashTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            {BN.transactions.trashSubtitle}
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {BN.transactions.emptyTrash}
          </CardContent>
        </Card>
      ) : (
        <TrashListClient items={items} digitStyle={userSettings.digitStyle} />
      )}
    </div>
  );
}
