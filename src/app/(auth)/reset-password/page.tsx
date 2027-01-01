import type { Metadata } from "next";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.auth.resetTitle,
  robots: { index: false, follow: false },
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  const token = params.token ?? "";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{BN.auth.resetTitle}</CardTitle>
        <CardDescription>{BN.auth.resetSubtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        {!token || params.error ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {BN.auth.resetInvalidOrExpired}
            </div>
            <Button asChild variant="outline" className="w-full">
              <Link href="/forgot-password">{BN.auth.forgotTitle}</Link>
            </Button>
          </div>
        ) : (
          <ResetPasswordForm token={token} />
        )}
      </CardContent>
    </Card>
  );
}
