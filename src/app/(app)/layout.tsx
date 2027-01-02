import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AuthAccessError, requireActiveUser } from "@/dal/context";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  let user;
  try {
    user = await requireActiveUser();
  } catch (error) {
    if (error instanceof AuthAccessError) {
      if (error.code === "EMAIL_UNVERIFIED") {
        redirect("/verify-email");
      }
      if (error.code === "ACCOUNT_DELETED") {
        redirect("/cancel-deletion");
      }
    }
    redirect("/login");
  }

  return (
    <AppShell userId={user.id} userName={user.name} userEmail={user.email}>
      {children}
    </AppShell>
  );
}
