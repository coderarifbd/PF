import { and, asc, eq, isNotNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { attachments, users } from "@/db/schema";
import { deletePrivateReceiptObjectOrThrow } from "@/lib/storage";
import { withUserIdTransaction } from "./context";

const FILES_AT_ONCE = 10;

function graceEnded(now: Date) {
  return and(
    isNotNull(users.deletedAt),
    isNotNull(users.purgeAfter),
    lte(users.purgeAfter, now),
  );
}

/**
 * Permanently deletes one account, but only if its grace period has really
 * ended. Returns false when there was nothing to delete.
 *
 * The database rows go first and are only committed once every receipt file is
 * gone. A failed file therefore keeps the account for the next run, instead of
 * leaving a private file behind that nothing points to any more.
 */
async function purgeUserIfExpired(userId: string, now: Date): Promise<boolean> {
  return withUserIdTransaction(userId, async (tx) => {
    const [locked] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), graceEnded(now)))
      .for("update");
    if (!locked) return false;

    const files = await tx
      .select({ storageKey: attachments.storageKey })
      .from(attachments)
      .where(eq(attachments.userId, userId));

    // ON DELETE CASCADE removes everything the user owns.
    await tx.delete(users).where(eq(users.id, userId));

    for (let i = 0; i < files.length; i += FILES_AT_ONCE) {
      await Promise.all(
        files
          .slice(i, i + FILES_AT_ONCE)
          .map((f) => deletePrivateReceiptObjectOrThrow(f.storageKey)),
      );
    }
    return true;
  });
}

/**
 * For the daily purge job and the manual script only. One account failing does
 * not stop the others. Accounts left when time runs out wait for the next run.
 */
export async function purgeExpiredUsers(
  options: { now?: Date; timeBudgetMs?: number } = {},
): Promise<{ purgedCount: number; failedCount: number }> {
  const { now = new Date(), timeBudgetMs = Infinity } = options;
  const startedAt = Date.now();

  const expired = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(graceEnded(now))
    .orderBy(asc(users.purgeAfter));

  let purgedCount = 0;
  let failedCount = 0;
  for (const { id } of expired) {
    if (Date.now() - startedAt >= timeBudgetMs) break;
    try {
      if (await purgeUserIfExpired(id, now)) purgedCount += 1;
    } catch (e) {
      failedCount += 1;
      // Error messages can carry private values, so only name the kind of error.
      const error = e as Error & { cause?: { code?: string } };
      console.error("Account purge failed:", error.name, error.cause?.code);
    }
  }
  return { purgedCount, failedCount };
}
