import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkRateLimits,
  consumeRateLimit,
  purgeExpiredRateLimitBuckets,
} from "@/lib/rate-limit";

const { queryRaw, executeRaw } = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  executeRaw: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: { $queryRaw: queryRaw, $executeRaw: executeRaw },
}));
vi.mock("@/lib/env", () => ({
  env: {
    RATE_LIMIT_HMAC_SECRET: "unit-test-hmac-secret-at-least-32-chars",
    VERCEL_ENV: undefined,
  },
}));

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  executeRaw.mockResolvedValue(0);
});

afterEach(() => {
  consoleError.mockRestore();
});

describe("consumeRateLimit", () => {
  const rule = {
    scope: "otp_request" as const,
    kind: "email" as const,
    maxAttempts: 3,
    windowMs: 15 * 60_000,
  };

  it("allows attempts up to maxAttempts and blocks once exceeded", async () => {
    const expiresAt = new Date("2026-12-30T17:15:00.000Z");
    queryRaw
      .mockResolvedValueOnce([{ attempts: 3, expiresAt }])
      .mockResolvedValueOnce([{ attempts: 4, expiresAt }]);

    await expect(consumeRateLimit(rule, "ana@example.com")).resolves.toEqual({
      status: "allowed",
    });
    await expect(consumeRateLimit(rule, "ana@example.com")).resolves.toEqual({
      status: "limited",
      retryAfterMs: expect.any(Number),
    });
  });

  it("fails closed without leaking the identifier when Postgres errors", async () => {
    queryRaw.mockRejectedValueOnce(new Error("connection refused"));

    await expect(
      consumeRateLimit(rule, "secret-email@example.com"),
    ).resolves.toEqual({ status: "error" });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      "secret-email@example.com",
    );
  });
});

describe("checkRateLimits", () => {
  it("checks earlier rules first so a blocked IP does not increment the email bucket", async () => {
    queryRaw.mockResolvedValueOnce([
      { attempts: 16, expiresAt: new Date(Date.now() + 60_000) },
    ]);

    const result = await checkRateLimits([
      {
        rule: {
          scope: "otp_request",
          kind: "ip",
          maxAttempts: 15,
          windowMs: 15 * 60_000,
        },
        value: "198.51.100.1",
      },
      {
        rule: {
          scope: "otp_request",
          kind: "email",
          maxAttempts: 5,
          windowMs: 15 * 60_000,
        },
        value: "victim@example.com",
      },
    ]);

    expect(result.status).toBe("limited");
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe("purgeExpiredRateLimitBuckets", () => {
  it("returns the number of deleted expired rows", async () => {
    executeRaw.mockResolvedValueOnce(12);
    await expect(purgeExpiredRateLimitBuckets()).resolves.toBe(12);
  });
});
