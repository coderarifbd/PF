import { config } from "dotenv";
import { getPool } from "../src/db";
import { purgeExpiredUsers } from "../src/dal/purge";

config({ path: ".env.local" });
config({ path: ".env" });

/**
 * Permanently deletes accounts whose 7-day deletion grace period has expired,
 * including all their private receipt files. Same code as the daily cron job.
 * Run via: pnpm exec tsx scripts/purge-deleted-users.ts
 */
async function main() {
  const { purgedCount, failedCount } = await purgeExpiredUsers();
  console.info(`Purged ${purgedCount} expired user account(s).`);
  await getPool().end();
  if (failedCount > 0) {
    throw new Error(`${failedCount} account(s) could not be purged.`);
  }
}

main().catch((err) => {
  console.error("Purge failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
