import { config } from "dotenv";
import { and, isNotNull, lte, eq } from "drizzle-orm";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../src/db/schema";
import { deletePrivateReceiptObject } from "../src/lib/storage";

config({ path: ".env.local" });
config({ path: ".env" });

/**
 * Permanently deletes accounts whose 7-day deletion grace period has expired,
 * including all their private receipt files.
 * Run via: pnpm exec tsx scripts/purge-deleted-users.ts
 */
async function main() {
  const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error("MIGRATION_DATABASE_URL or DATABASE_URL is required.");
  }

  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });
  const now = new Date();

  const expiredUsers = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(
      and(
        isNotNull(schema.users.deletedAt),
        isNotNull(schema.users.purgeAfter),
        lte(schema.users.purgeAfter, now),
      ),
    );

  let purgedCount = 0;
  for (const u of expiredUsers) {
    const userAttachments = await db
      .select({ storageKey: schema.attachments.storageKey })
      .from(schema.attachments)
      .where(eq(schema.attachments.userId, u.id));

    for (const att of userAttachments) {
      await deletePrivateReceiptObject(att.storageKey);
    }

    // ON DELETE CASCADE removes all user-owned financial records, sessions, audit_log, etc.
    await db.delete(schema.users).where(eq(schema.users.id, u.id));
    purgedCount += 1;
  }

  console.info(`Purged ${purgedCount} expired user account(s).`);
  await pool.end();
}

main().catch((err) => {
  console.error("Purge failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
