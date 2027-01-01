import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Shield } from "lucide-react";
import { requireAdminUser } from "@/dal/context";
import { getAdminOverview } from "@/dal/admin";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  RegistrationToggleButton,
  UserStatusButton,
} from "@/components/admin/admin-controls";
import { formatDhakaDate } from "@/domain/timezone";
import { toBanglaDigits } from "@/domain/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "অ্যাডমিন প্যানেল",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  let adminUser;
  try {
    adminUser = await requireAdminUser();
  } catch {
    redirect("/dashboard");
  }

  const overview = await getAdminOverview();

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">অ্যাডমিন প্যানেল</h1>
            <p className="text-xs text-muted-foreground">
              শুধুমাত্র ব্যবহারকারীর মেটাডেটা — কোনো আর্থিক তথ্য, ব্যালেন্স বা
              রশিদ এখানে কখনোই প্রবেশযোগ্য নয়।
            </p>
          </div>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard">অ্যাপে ফিরে যান</Link>
        </Button>
      </div>

      {/* Stats + Registration Toggle */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>মোট ব্যবহারকারী</CardDescription>
            <CardTitle className="text-3xl">
              {toBanglaDigits(overview.totalUsers)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>গত ৭ দিনে নতুন সাইন-আপ</CardDescription>
            <CardTitle className="text-3xl">
              {toBanglaDigits(overview.newSignupsLast7Days)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>নতুন রেজিস্ট্রেশন</CardDescription>
            <CardTitle className="text-lg">
              {overview.registrationEnabled ? "চালু আছে" : "বন্ধ আছে"}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <RegistrationToggleButton enabled={overview.registrationEnabled} />
          </CardContent>
        </Card>
      </div>

      {/* Users Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">ব্যবহারকারী তালিকা</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">নাম</th>
                <th className="py-2 pr-3">ইমেইল</th>
                <th className="py-2 pr-3">যোগদান</th>
                <th className="py-2 pr-3">শেষ লগইন</th>
                <th className="py-2 pr-3">স্ট্যাটাস</th>
                <th className="py-2 text-right">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {overview.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3 font-medium">
                    {u.name}
                    {u.role === "admin" ? " (অ্যাডমিন)" : ""}
                  </td>
                  <td className="py-2.5 pr-3 text-muted-foreground">
                    {u.email}
                  </td>
                  <td className="py-2.5 pr-3">
                    {formatDhakaDate(u.createdAt, "bn")}
                  </td>
                  <td className="py-2.5 pr-3">
                    {u.lastLoginAt ? formatDhakaDate(u.lastLoginAt, "bn") : "—"}
                  </td>
                  <td className="py-2.5 pr-3">
                    {u.status === "active" ? "সক্রিয়" : "স্থগিত"}
                  </td>
                  <td className="py-2.5 text-right">
                    <UserStatusButton
                      userId={u.id}
                      status={u.status}
                      disabled={u.id === adminUser.id}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Admin Audit Log */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">অ্যাডমিন অ্যাকশন লগ</CardTitle>
        </CardHeader>
        <CardContent>
          {overview.logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">কোনো লগ নেই।</p>
          ) : (
            <div className="divide-y divide-border text-sm">
              {overview.logs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between py-2"
                >
                  <span className="font-medium">{log.action}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDhakaDate(log.createdAt, "bn")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
