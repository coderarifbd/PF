import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type AppDb = NodePgDatabase<typeof schema>;

declare global {
  var __amarHisabPool: Pool | undefined;
}

function normalizeSslMode(connectionString: string): string {
  // pg v8 emits a deprecation warning for sslmode=require; upgrade to explicit verify-full
  return connectionString.replace(
    /([?&])sslmode=(prefer|require|verify-ca)(?=&|$)/i,
    "$1sslmode=verify-full",
  );
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not configured.");
  }
  return new Pool({
    connectionString: normalizeSslMode(connectionString),
    max: 15,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });
}

export function getPool(): Pool {
  if (!globalThis.__amarHisabPool) {
    globalThis.__amarHisabPool = createPool();
  }
  return globalThis.__amarHisabPool;
}

/**
 * Runtime Drizzle client using the non-owner `app_user` role (NOBYPASSRLS).
 * IMPORTANT: Pages, Server Actions, and API routes must NEVER import this
 * directly for user-owned data. Always use `withUserDb` in `src/dal/context.ts`.
 */
export function getDb(): AppDb {
  return drizzle(getPool(), { schema });
}
