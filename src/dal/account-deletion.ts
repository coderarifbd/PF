import { and, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { authAccounts, sessions, users } from "@/db/schema/auth";
import { USER_LIMITS } from "@/domain/limits";

/** What the person must still do before deletion can be requested. */
export type DeletionCheck = "password" | "google" | "confirmed";

/**
 * Accounts with a password are checked with it. The rest can only sign in with
 * Google, so there a recent session proves a fresh Google login.
 */
export async function getDeletionCheck(
  userId: string,
  sessionCreatedAt: Date,
  now = new Date(),
): Promise<DeletionCheck> {
  const withPassword = await getDb()
    .select({ id: authAccounts.id })
    .from(authAccounts)
    .where(
      and(eq(authAccounts.userId, userId), isNotNull(authAccounts.password)),
    )
    .limit(1);
  if (withPassword.length > 0) return "password";

  const ageSeconds = (now.getTime() - sessionCreatedAt.getTime()) / 1000;
  return ageSeconds <= USER_LIMITS.freshLoginSeconds ? "confirmed" : "google";
}

/** Starts the grace period and signs the account out everywhere. */
export async function scheduleAccountDeletion(userId: string): Promise<void> {
  const now = new Date();
  const purgeAfter = new Date(
    now.getTime() + USER_LIMITS.accountDeletionGraceDays * 24 * 60 * 60 * 1000,
  );
  await getDb().transaction(async (tx) => {
    await tx
      .update(users)
      .set({ deletedAt: now, purgeAfter, updatedAt: now })
      .where(eq(users.id, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
  });
}

/** The date after which the account is purged, or null if not scheduled. */
export async function getPurgeDate(userId: string): Promise<Date | null> {
  const [row] = await getDb()
    .select({ purgeAfter: users.purgeAfter })
    .from(users)
    .where(and(eq(users.id, userId), isNotNull(users.deletedAt)))
    .limit(1);
  return row?.purgeAfter ?? null;
}

/**
 * Keeps the account. This also works after the grace period for as long as the
 * purge job has not run; the job locks the row and checks it again.
 * Returns false when the account is already gone.
 */
export async function cancelAccountDeletion(userId: string): Promise<boolean> {
  const kept = await getDb()
    .update(users)
    .set({ deletedAt: null, purgeAfter: null, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return kept.length > 0;
}
