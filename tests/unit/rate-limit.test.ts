import { describe, expect, it } from "vitest";
import {
  buildRateLimitKey,
  evaluateRateLimitWindow,
} from "@/lib/rate-limit";

describe("rate limiting helpers", () => {
  it("hashes identifiers deterministically without exposing raw email", () => {
    const k1 = buildRateLimitKey("auth:login", "User@Example.com");
    const k2 = buildRateLimitKey("auth:login", "  user@example.com ");
    expect(k1).toBe(k2);
    expect(k1.startsWith("auth:login:")).toBe(true);
    expect(k1).not.toContain("example.com");
  });

  it("enforces maxAttempts within an active window and resets after expiry", () => {
    const t0 = new Date("2026-12-31T10:00:00.000Z");
    const first = evaluateRateLimitWindow({
      existingCount: 0,
      existingExpiresAt: null,
      now: t0,
      maxAttempts: 2,
      windowSeconds: 60,
    });
    expect(first.result.allowed).toBe(true);
    expect(first.result.remaining).toBe(1);

    const second = evaluateRateLimitWindow({
      existingCount: first.nextCount,
      existingExpiresAt: first.nextExpiresAt,
      now: new Date("2026-12-31T10:00:10.000Z"),
      maxAttempts: 2,
      windowSeconds: 60,
    });
    expect(second.result.allowed).toBe(true);
    expect(second.result.remaining).toBe(0);

    const third = evaluateRateLimitWindow({
      existingCount: second.nextCount,
      existingExpiresAt: second.nextExpiresAt,
      now: new Date("2026-12-31T10:00:20.000Z"),
      maxAttempts: 2,
      windowSeconds: 60,
    });
    expect(third.result.allowed).toBe(false);
    expect(third.result.retryAfterSeconds).toBe(40);

    const afterExpiry = evaluateRateLimitWindow({
      existingCount: third.nextCount,
      existingExpiresAt: third.nextExpiresAt,
      now: new Date("2026-12-31T10:01:01.000Z"),
      maxAttempts: 2,
      windowSeconds: 60,
    });
    expect(afterExpiry.result.allowed).toBe(true);
    expect(afterExpiry.nextCount).toBe(1);
  });
});
