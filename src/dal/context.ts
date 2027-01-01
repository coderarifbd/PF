import { cache } from "react";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { getAuth } from "@/lib/auth";
import { getPool } from "@/db";
import * as schema from "@/db/schema";

export type UserScopedTx = NodePgDatabase<typeof schema>;

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: "user" | "admin";
  status: "active" | "suspended";
  deletedAt: Date | null;
}

export class AuthAccessError extends Error {
  readonly code:
    | "UNAUTHENTICATED"
    | "EMAIL_UNVERIFIED"
    | "ACCOUNT_SUSPENDED"
    | "ACCOUNT_DELETED"
    | "FORBIDDEN";

  constructor(code: AuthAccessError["code"], message: string) {
    super(message);
    this.name = "AuthAccessError";
    this.code = code;
  }
}

/**
 * Resolves and validates the currently logged-in user from the server session.
 * Memoized per-request via React `cache()` so layout + page + components never
 * hit the database twice for the same session within one render.
 * Never trusts any client-supplied user_id.
 */
export const getServerUser = cache(
  async (): Promise<AuthenticatedUser | null> => {
    const session = await getAuth().api.getSession({
      headers: await headers(),
    });

    if (!session?.user) {
      return null;
    }

    const user = session.user as unknown as {
      id: string;
      name: string;
      email: string;
      emailVerified: boolean;
      role?: "user" | "admin";
      status?: "active" | "suspended";
      deletedAt?: Date | string | null;
    };

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      role: user.role === "admin" ? "admin" : "user",
      status: user.status === "suspended" ? "suspended" : "active",
      deletedAt: user.deletedAt ? new Date(user.deletedAt) : null,
    };
  },
);

/**
 * Requires an active, verified, non-suspended, non-deleted user session.
 */
export async function requireActiveUser(): Promise<AuthenticatedUser> {
  const user = await getServerUser();
  if (!user) {
    throw new AuthAccessError("UNAUTHENTICATED", "Authentication required.");
  }
  if (!user.emailVerified) {
    throw new AuthAccessError(
      "EMAIL_UNVERIFIED",
      "Email verification required.",
    );
  }
  if (user.status !== "active") {
    throw new AuthAccessError("ACCOUNT_SUSPENDED", "Account is suspended.");
  }
  if (user.deletedAt) {
    throw new AuthAccessError("ACCOUNT_DELETED", "Account is pending deletion.");
  }
  return user;
}

/**
 * Requires an active admin session. Admin role can only be set by server script.
 */
export async function requireAdminUser(): Promise<AuthenticatedUser> {
  const user = await requireActiveUser();
  if (user.role !== "admin") {
    throw new AuthAccessError("FORBIDDEN", "Admin access required.");
  }
  return user;
}

/**
 * Executes a database operation inside a dedicated transaction with PostgreSQL
 * Row Level Security (RLS) bound to the authenticated user's ID via
 * `set_config('app.current_user_id', userId, true)` (transaction-local).
 *
 * Pooled connections NEVER leak user identity across requests.
 */
export async function withUserDb<T>(
  callback: (tx: UserScopedTx, userId: string) => Promise<T>,
  explicitUser?: AuthenticatedUser,
): Promise<T> {
  const user = explicitUser ?? (await requireActiveUser());
  return withUserIdTransaction(user.id, callback);
}

/**
 * Low-level transaction helper for RLS-scoped queries.
 * Exported primarily for DAL internals and two-user isolation integration tests.
 */
export async function withUserIdTransaction<T>(
  userId: string,
  callback: (tx: UserScopedTx, userId: string) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    // Transaction-local setting (is_local = true): cleared automatically on COMMIT/ROLLBACK
    await client.query(
      "SELECT set_config('app.current_user_id', $1, true)",
      [userId],
    );

    const txDb = drizzle(client, { schema });
    const result = await callback(txDb, userId);

    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection already dropped
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Helper to verify that `app.current_user_id` is active inside a transaction.
 */
export async function getCurrentRlsUserId(
  tx: UserScopedTx,
): Promise<string | null> {
  const res = await tx.execute<{ current_user_id: string | null }>(
    sql`SELECT nullif(current_setting('app.current_user_id', true), '') AS current_user_id`,
  );
  return res.rows[0]?.current_user_id ?? null;
}
