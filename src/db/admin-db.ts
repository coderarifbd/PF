import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as authSchema from "./schema/auth";

export type AdminDb = NodePgDatabase<typeof authSchema>;

declare global {
  var __amarHisabAdminPool: Pool | undefined;
}

function normalizeSslMode(connectionString: string): string {
  return connectionString.replace(
    /([?&])sslmode=(prefer|require|verify-ca)(?=&|$)/i,
    "$1sslmode=verify-full",
  );
}

function createAdminPool(): Pool {
  const connectionString =
    process.env.ADMIN_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "ADMIN_DATABASE_URL environment variable is not configured.",
    );
  }
  return new Pool({
    connectionString: normalizeSslMode(connectionString),
    max: 5,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });
}

export function getAdminPool(): Pool {
  if (!globalThis.__amarHisabAdminPool) {
    globalThis.__amarHisabAdminPool = createAdminPool();
  }
  return globalThis.__amarHisabAdminPool;
}

/**
 * Admin Drizzle client bound ONLY to non-financial auth/admin tables.
 * In production, backed by PostgreSQL role `admin_user` which has ZERO grants
 * on any financial table.
 */
export function getAdminDb(): AdminDb {
  return drizzle(getAdminPool(), { schema: authSchema });
}
