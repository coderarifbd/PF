import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { getDashboardData } from "@/dal/dashboard";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.nav.home,
  robots: { index: false, follow: false },
};

export default async function DashboardPage() {
  const user = await requireActiveUser();
  const userSettings = await getOrCreateUserSettings(user);

  if (!userSettings.onboardingCompleted) {
    redirect("/onboarding");
  }

  const dashboardData = await getDashboardData(user);

  return <DashboardView userName={user.name} data={dashboardData} />;
}
