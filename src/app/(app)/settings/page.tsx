import type { Metadata } from "next";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listAccountsWithBalances } from "@/dal/accounts";
import { listMySessions } from "@/actions/settings";
import { SettingsPanels } from "@/components/settings/settings-panels";
import { PushRemindersCard } from "@/components/settings/push-reminders-card";
import { BN } from "@/i18n/bn";
import { getPushPublicKey } from "@/lib/push";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.nav.settings,
  robots: { index: false, follow: false },
};

export default async function SettingsPage() {
  const user = await requireActiveUser();
  const [userSettings, sessions, allAccounts] = await Promise.all([
    getOrCreateUserSettings(user),
    listMySessions(),
    listAccountsWithBalances(user),
  ]);

  const pushPublicKey = getPushPublicKey();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.nav.settings}
        </h1>
        <p className="text-sm text-muted-foreground">
          প্রোফাইল, নিরাপত্তা, ব্যাকআপ, ইমপোর্ট ও অ্যাকাউন্ট পরিচালনা
        </p>
      </div>

      {pushPublicKey ? (
        <PushRemindersCard userId={user.id} publicKey={pushPublicKey} />
      ) : null}

      <SettingsPanels
        user={{ name: user.name, email: user.email }}
        preferences={{
          mainCurrency: userSettings.mainCurrency,
          defaultUsdRateMicros: userSettings.defaultUsdRateMicros,
          digitStyle: userSettings.digitStyle,
          monthStartDay: userSettings.monthStartDay,
          theme: userSettings.theme,
        }}
        sessions={sessions}
        accounts={allAccounts
          .filter((a) => !a.isArchived)
          .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
      />
    </div>
  );
}
