import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { OnboardingForm } from "@/components/onboarding/onboarding-form";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.onboarding.title,
  robots: { index: false, follow: false },
};

export default async function OnboardingPage() {
  const user = await requireActiveUser();
  const userSettings = await getOrCreateUserSettings(user);

  if (userSettings.onboardingCompleted) {
    redirect("/dashboard");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{BN.onboarding.title}</CardTitle>
          <CardDescription>{BN.onboarding.subtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <OnboardingForm />
        </CardContent>
      </Card>
    </div>
  );
}
