import { createHash } from "crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export interface RateLimitPolicy {
  /** Logical action name, e.g. 'auth:login', 'auth:signup', 'auth:reset' */
  action: string;
  /** Maximum attempts allowed within windowSeconds */
  maxAttempts: number;
  /** Window duration in seconds */
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export const AUTH_RATE_LIMITS = {
  login: { action: "auth:login", maxAttempts: 10, windowSeconds: 15 * 60 },
  signup: { action: "auth:signup", maxAttempts: 5, windowSeconds: 15 * 60 },
  forgotPassword: {
    action: "auth:forgot",
    maxAttempts: 5,
    windowSeconds: 15 * 60,
  },
  resendVerification: {
    action: "auth:resend-verify",
    maxAttempts: 1,
    windowSeconds: 60,
  },
  confirmDeletion: {
    action: "auth:confirm-deletion",
    maxAttempts: 5,
    windowSeconds: 15 * 60,
  },
} as const satisfies Record<string, RateLimitPolicy>;

/**
 * Produces a deterministic, non-reversible rate-limit key so raw emails/IPs
 * are never stored in plaintext inside the rate_limits table.
 */
export function buildRateLimitKey(action: string, identifier: string): string {
  const normalized = identifier.trim().toLowerCase();
  const hash = createHash("sha256")
    .update(`${action}:${normalized}`)
    .digest("hex");
  return `${action}:${hash.slice(0, 32)}`;
}

/**
 * Pure helper to compute the next rate-limit state (unit-tested in Vitest).
 */
export function evaluateRateLimitWindow(params: {
  existingCount: number;
  existingExpiresAt: Date | null;
  now: Date;
  maxAttempts: number;
  windowSeconds: number;
}): {
  nextCount: number;
  nextWindowStart: Date;
  nextExpiresAt: Date;
  result: RateLimitResult;
} {
  const { existingCount, existingExpiresAt, now, maxAttempts, windowSeconds } =
    params;

  const isExpired =
    !existingExpiresAt || existingExpiresAt.getTime() <= now.getTime();

  if (isExpired) {
    const nextExpiresAt = new Date(now.getTime() + windowSeconds * 1000);
    return {
      nextCount: 1,
      nextWindowStart: now,
      nextExpiresAt,
      result: {
        allowed: 1 <= maxAttempts,
        remaining: Math.max(0, maxAttempts - 1),
        retryAfterSeconds: 0,
      },
    };
  }

  const nextCount = existingCount + 1;
  const allowed = nextCount <= maxAttempts;
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(
        1,
        Math.ceil((existingExpiresAt.getTime() - now.getTime()) / 1000),
      );

  return {
    nextCount,
    nextWindowStart: now,
    nextExpiresAt: existingExpiresAt,
    result: {
      allowed,
      remaining: Math.max(0, maxAttempts - nextCount),
      retryAfterSeconds,
    },
  };
}

/**
 * Database-backed fixed-window rate limiter using PostgreSQL atomic upsert.
 */
export async function consumeRateLimit(
  policy: RateLimitPolicy,
  identifier: string,
): Promise<RateLimitResult> {
  const db = getDb();
  const key = buildRateLimitKey(policy.action, identifier);
  const now = new Date();
  const windowEnd = new Date(now.getTime() + policy.windowSeconds * 1000);
  const nowIso = now.toISOString();
  const windowEndIso = windowEnd.toISOString();

  const rows = await db.execute<{
    count: number;
    expires_at: Date;
  }>(sql`
    INSERT INTO "rate_limits" ("key", "count", "window_start", "expires_at", "created_at", "updated_at")
    VALUES (${key}, 1, ${nowIso}::timestamptz, ${windowEndIso}::timestamptz, ${nowIso}::timestamptz, ${nowIso}::timestamptz)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN "rate_limits"."expires_at" <= ${nowIso}::timestamptz THEN 1
        ELSE "rate_limits"."count" + 1
      END,
      "window_start" = CASE
        WHEN "rate_limits"."expires_at" <= ${nowIso}::timestamptz THEN ${nowIso}::timestamptz
        ELSE "rate_limits"."window_start"
      END,
      "expires_at" = CASE
        WHEN "rate_limits"."expires_at" <= ${nowIso}::timestamptz THEN ${windowEndIso}::timestamptz
        ELSE "rate_limits"."expires_at"
      END,
      "updated_at" = ${nowIso}::timestamptz
    RETURNING "count", "expires_at"
  `);

  const row = rows.rows[0];
  if (!row) {
    return { allowed: true, remaining: policy.maxAttempts - 1, retryAfterSeconds: 0 };
  }

  const count = Number(row.count);
  const expiresAt = new Date(row.expires_at);
  const allowed = count <= policy.maxAttempts;
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));

  return {
    allowed,
    remaining: Math.max(0, policy.maxAttempts - count),
    retryAfterSeconds,
  };
}
