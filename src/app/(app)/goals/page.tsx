import type { Metadata } from "next";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listAccountsWithBalances } from "@/dal/accounts";
import { listSavingsGoals } from "@/dal/goals";
import { GoalsManager } from "@/components/goals/goals-manager";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.goals.title,
  robots: { index: false, follow: false },
};

export default async function GoalsPage() {
  const user = await requireActiveUser();
  const [userSettings, goals, allAccounts] = await Promise.all([
    getOrCreateUserSettings(user),
    listSavingsGoals(user),
    listAccountsWithBalances(user),
  ]);

  const assetAccounts = allAccounts
    .filter((a) => !a.isArchived && a.type !== "credit_card")
    .map((a) => ({ id: a.id, name: a.name, currency: a.currency }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.goals.title}
        </h1>
        <p className="text-sm text-muted-foreground">{BN.goals.subtitle}</p>
      </div>

      <GoalsManager
        goals={goals}
        accounts={assetAccounts}
        digitStyle={userSettings.digitStyle}
      />
    </div>
  );
}
