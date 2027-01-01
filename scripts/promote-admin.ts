import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { users } from "../src/db/schema/auth";

config({ path: ".env.local" });
config({ path: ".env" });

/**
 * Server-side CLI script to grant or revoke admin role.
 * Admin role can NEVER be assigned through sign-up or UI.
 *
 * Usage:
 *   pnpm exec tsx scripts/promote-admin.ts user@example.com grant
 *   pnpm exec tsx scripts/promote-admin.ts user@example.com revoke
 */
async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const action = process.argv[3]?.trim().toLowerCase();

  if (!email || (action !== "grant" && action !== "revoke")) {
    console.error(
      "Usage: pnpm exec tsx scripts/promote-admin.ts <email> <grant|revoke>",
    );
    process.exit(1);
  }

  const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error("MIGRATION_DATABASE_URL is required.");
  }

  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool);

  const nextRole = action === "grant" ? "admin" : "user";
  const updated = await db
    .update(users)
    .set({ role: nextRole, updatedAt: new Date() })
    .where(eq(users.email, email))
    .returning({ id: users.id, email: users.email, role: users.role });

  if (!updated[0]) {
    console.error("User not found.");
    await pool.end();
    process.exit(1);
  }

  console.info(`Updated role for ${updated[0].email} -> ${updated[0].role}`);
  await pool.end();
}

main().catch((err) => {
  console.error("Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
