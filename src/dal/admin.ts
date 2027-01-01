import { desc, eq, gte, sql } from "drizzle-orm";
import { getAdminDb } from "@/db/admin-db";
import { adminLog, appConfig, sessions, users } from "@/db/schema/auth";

export interface AdminUserMetadata {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin";
  status: "active" | "suspended";
  emailVerified: boolean;
  createdAt: Date;
  lastLoginAt: Date | null;
  deletedAt: Date | null;
}

export interface AdminOverviewData {
  totalUsers: number;
  newSignupsLast7Days: number;
  registrationEnabled: boolean;
  users: AdminUserMetadata[];
  logs: Array<{
    id: string;
    adminUserId: string;
    action: string;
    targetUserId: string | null;
    metadata: unknown;
    createdAt: Date;
  }>;
}

/**
 * Admin metadata-only overview.
 * Uses `admin_user` DB role which has ZERO privileges on any financial table.
 */
export async function getAdminOverview(): Promise<AdminOverviewData> {
  const db = getAdminDb();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const totalRow = (
    await db.select({ count: sql<string>`count(*)` }).from(users)
  )[0];
  const recentRow = (
    await db
      .select({ count: sql<string>`count(*)` })
      .from(users)
      .where(gte(users.createdAt, sevenDaysAgo))
  )[0];

  const regConfig = (
    await db
      .select()
      .from(appConfig)
      .where(eq(appConfig.key, "registration_enabled"))
      .limit(1)
  )[0];

  const userRows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      status: users.status,
      emailVerified: users.emailVerified,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt))
    .limit(100);

  const logRows = await db
    .select()
    .from(adminLog)
    .orderBy(desc(adminLog.createdAt))
    .limit(50);

  return {
    totalUsers: Number(totalRow?.count ?? 0),
    newSignupsLast7Days: Number(recentRow?.count ?? 0),
    registrationEnabled: regConfig ? regConfig.value !== false : true,
    users: userRows,
    logs: logRows,
  };
}

export async function setUserStatusAsAdmin(params: {
  adminUserId: string;
  targetUserId: string;
  status: "active" | "suspended";
}): Promise<{ ok: boolean }> {
  if (params.adminUserId === params.targetUserId) {
    return { ok: false };
  }

  const db = getAdminDb();
  const updated = await db
    .update(users)
    .set({ status: params.status, updatedAt: new Date() })
    .where(eq(users.id, params.targetUserId))
    .returning({ id: users.id });

  if (updated.length === 0) return { ok: false };

  if (params.status === "suspended") {
    // Immediately revoke all sessions for the suspended user
    await db.delete(sessions).where(eq(sessions.userId, params.targetUserId));
  }

  await db.insert(adminLog).values({
    adminUserId: params.adminUserId,
    action:
      params.status === "suspended" ? "suspend_user" : "reactivate_user",
    targetUserId: params.targetUserId,
    metadata: { status: params.status },
  });

  return { ok: true };
}

export async function setRegistrationEnabledAsAdmin(params: {
  adminUserId: string;
  enabled: boolean;
}): Promise<void> {
  const db = getAdminDb();
  await db
    .insert(appConfig)
    .values({
      key: "registration_enabled",
      value: params.enabled,
    })
    .onConflictDoUpdate({
      target: appConfig.key,
      set: { value: params.enabled, updatedAt: new Date() },
    });

  await db.insert(adminLog).values({
    adminUserId: params.adminUserId,
    action: params.enabled ? "enable_registration" : "disable_registration",
    targetUserId: null,
    metadata: { registrationEnabled: params.enabled },
  });
}
