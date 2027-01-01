import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { pushSubscriptions, users } from "@/db/schema";
import type { PushTarget } from "@/lib/push";
import { withUserDb, type AuthenticatedUser } from "./context";

const MAX_DEVICES_PER_USER = 10;

export async function savePushSubscription(
  input: PushTarget,
  user?: AuthenticatedUser,
): Promise<void> {
  await withUserDb(async (tx, userId) => {
    await tx
      .insert(pushSubscriptions)
      .values({ userId, ...input })
      .onConflictDoUpdate({
        target: [pushSubscriptions.userId, pushSubscriptions.endpoint],
        set: { p256dh: input.p256dh, auth: input.auth },
      });

    const extra = await tx
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .orderBy(desc(pushSubscriptions.createdAt))
      .offset(MAX_DEVICES_PER_USER);
    if (extra.length > 0) {
      await tx.delete(pushSubscriptions).where(
        and(
          eq(pushSubscriptions.userId, userId),
          inArray(
            pushSubscriptions.id,
            extra.map((e) => e.id),
          ),
        ),
      );
    }
  }, user);
}

export async function listPushSubscriptions(
  user?: AuthenticatedUser,
): Promise<PushTarget[]> {
  return withUserDb(
    (tx, userId) =>
      tx
        .select({
          endpoint: pushSubscriptions.endpoint,
          p256dh: pushSubscriptions.p256dh,
          auth: pushSubscriptions.auth,
        })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, userId)),
    user,
  );
}

/** Removes one device, or every device when no endpoint is given. */
export async function removePushSubscriptions(
  endpoint?: string,
  user?: AuthenticatedUser,
): Promise<void> {
  await withUserDb(
    (tx, userId) =>
      tx
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, userId),
            endpoint ? eq(pushSubscriptions.endpoint, endpoint) : undefined,
          ),
        ),
    user,
  );
}

/**
 * For the daily reminder job only. It reads account metadata; each user's own
 * records are still read one user at a time under row level security.
 */
export async function listActiveUsersForReminders(): Promise<
  AuthenticatedUser[]
> {
  return getDb()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      emailVerified: users.emailVerified,
      role: users.role,
      status: users.status,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(
      and(
        eq(users.status, "active"),
        eq(users.emailVerified, true),
        isNull(users.deletedAt),
      ),
    );
}
