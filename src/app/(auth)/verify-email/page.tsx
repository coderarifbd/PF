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
import { ResendVerificationForm } from "@/components/auth/resend-verification-form";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.auth.verifyTitle,
  robots: { index: false, follow: false },
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ verified?: string; error?: string; email?: string }>;
}) {
  const params = await searchParams;
  const isVerified = params.verified === "1";
  const hasError = Boolean(params.error);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{BN.auth.verifyTitle}</CardTitle>
        <CardDescription>{BN.auth.verifySubtitle}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isVerified ? (
          <>
            <div
              role="status"
              className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-foreground"
            >
              {BN.auth.verifySuccess}
            </div>
            <Button asChild className="w-full">
              <Link href="/login">{BN.auth.loginButton}</Link>
            </Button>
          </>
        ) : (
          <>
            {hasError ? (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {BN.auth.verifyFailed}
              </div>
            ) : null}
            <ResendVerificationForm defaultEmail={params.email ?? ""} />
            <p className="text-center text-sm text-muted-foreground">
              <Link
                href="/login"
                className="font-medium text-primary hover:underline"
              >
                {BN.auth.loginLink}
              </Link>
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
