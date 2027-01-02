import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { logoutAction } from "@/actions/auth";
import { CancelDeletionForm } from "@/components/auth/cancel-deletion-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getPurgeDate } from "@/dal/account-deletion";
import { getServerUser } from "@/dal/context";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.accountDeletion.cancelTitle,
  robots: { index: false, follow: false },
};

export default async function CancelDeletionPage() {
  const user = await getServerUser();
  if (!user || !user.emailVerified || user.status !== "active") {
    redirect("/login");
  }
  if (!user.deletedAt) redirect("/dashboard");
  const purgeDate = await getPurgeDate(user.id);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{BN.accountDeletion.cancelTitle}</CardTitle>
        <CardDescription>
          {purgeDate
            ? BN.accountDeletion.cancelBody(formatDhakaDate(purgeDate))
            : null}
        </CardDescription>
        <p className="break-all text-sm font-medium">{user.email}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <CancelDeletionForm />
        <form action={logoutAction}>
          <Button type="submit" variant="outline" className="w-full">
            {BN.accountDeletion.keepDeleting}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
