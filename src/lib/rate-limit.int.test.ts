import { describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import {
  consumeRateLimit,
  purgeExpiredRateLimitBuckets,
  type RateLimitRule,
} from "@/lib/rate-limit";

describe("Postgres atomic rate limiting", () => {
  const rule: RateLimitRule = {
    scope: "otp_request",
    kind: "email",
    maxAttempts: 5,
    windowMs: 60_000,
  };

  it("enforces maxAttempts atomically under concurrent bursts and never stores plaintext email or IP", async () => {
    const email = "burst-parent@example.com";
    const now = new Date("2026-12-30T17:00:00.000Z");

    const results = await Promise.all(
      Array.from({ length: 12 }, () => consumeRateLimit(rule, email, now)),
    );

    expect(results.filter((r) => r.status === "allowed")).toHaveLength(5);
    expect(results.filter((r) => r.status === "limited")).toHaveLength(7);

    const rows = await db.rateLimitBucket.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.attempts).toBe(12);
    expect(JSON.stringify(rows)).not.toContain(email);
    expect(JSON.stringify(rows)).not.toContain("burst-parent");
  });

  it("resets the counter atomically once the window expires and purges old buckets", async () => {
    const ip = "198.51.100.77";
    const ipRule: RateLimitRule = {
      scope: "otp_verify",
      kind: "ip",
      maxAttempts: 2,
      windowMs: 60_000,
    };
    const start = new Date("2026-12-30T17:00:00.000Z");
    const afterExpiry = new Date("2026-12-30T17:01:05.000Z");

    expect((await consumeRateLimit(ipRule, ip, start)).status).toBe("allowed");
    expect((await consumeRateLimit(ipRule, ip, start)).status).toBe("allowed");
    expect((await consumeRateLimit(ipRule, ip, start)).status).toBe("limited");

    // Window expired: counter resets to 1 atomically.
    expect((await consumeRateLimit(ipRule, ip, afterExpiry)).status).toBe(
      "allowed",
    );

    // Purge rows whose expires_at is before a future time.
    const purged = await purgeExpiredRateLimitBuckets(
      new Date("2026-12-30T18:00:00.000Z"),
    );
    expect(purged).toBe(1);
    expect(await db.rateLimitBucket.count()).toBe(0);
  });
});
