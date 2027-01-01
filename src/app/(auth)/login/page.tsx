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
import { LoginForm } from "@/components/auth/login-form";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.auth.loginTitle,
  robots: { index: false, follow: false },
};

export default async function LoginPage() {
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
        <CardTitle>{BN.auth.loginTitle}</CardTitle>
        <CardDescription>{BN.auth.loginSubtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        <LoginForm googleEnabled={googleEnabled} />
      </CardContent>
    </Card>
  );
}
