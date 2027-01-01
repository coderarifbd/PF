import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerUser } from "@/dal/context";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SignUpForm } from "@/components/auth/signup-form";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.auth.signupTitle,
  robots: { index: false, follow: false },
};

export default async function SignUpPage() {
  const user = await getServerUser();
  if (user && user.emailVerified && user.status === "active" && !user.deletedAt) {
    redirect("/dashboard");
  }

  const googleEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{BN.auth.signupTitle}</CardTitle>
        <CardDescription>{BN.auth.signupSubtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        <SignUpForm googleEnabled={googleEnabled} />
      </CardContent>
    </Card>
  );
}
