import type { Metadata } from "next";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listAccountsWithBalances } from "@/dal/accounts";
import { listCategoriesWithUsage } from "@/dal/categories";
import { listRecurringRules } from "@/dal/recurring";
import { RecurringManager } from "@/components/recurring/recurring-manager";
import { getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.recurring.title,
  robots: { index: false, follow: false },
};

export default async function RecurringPage() {
  const user = await requireActiveUser();
  const [userSettings, rules, allAccounts, allCategories] = await Promise.all([
    getOrCreateUserSettings(user),
    listRecurringRules(user),
    listAccountsWithBalances(user),
    listCategoriesWithUsage(user),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.recurring.title}
        </h1>
        <p className="text-sm text-muted-foreground">{BN.recurring.subtitle}</p>
      </div>

      <RecurringManager
        rules={rules}
        accounts={allAccounts
          .filter((a) => !a.isArchived)
          .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        categories={allCategories
          .filter((c) => !c.isArchived)
          .map((c) => ({ id: c.id, name: c.name, kind: c.kind }))}
        defaultDate={getDhakaDateString()}
        digitStyle={userSettings.digitStyle}
      />
    </div>
  );
}
