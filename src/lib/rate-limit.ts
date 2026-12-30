import "server-only";

import { randomBytes, randomInt } from "node:crypto";

import { captureException } from "@sentry/nextjs";

import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { hashRateLimitKey, type RateLimitRule } from "@/lib/rate-limit-key";
import { sanitizeError } from "@/lib/sentry-privacy";

export { RATE_LIMIT_RULES, type RateLimitRule } from "@/lib/rate-limit-key";

export type RateLimitOutcome =
  | { status: "allowed" }
  | { status: "limited"; retryAfterMs: number }
  | { status: "error" };

// Ephemeral key used only outside production when RATE_LIMIT_HMAC_SECRET is
// unset (dev, CI): never a static secret in the repository.
const EPHEMERAL_DEV_SECRET = randomBytes(32).toString("hex");
const CLEANUP_SAMPLE_RATE = 20;
const CLEANUP_BATCH_LIMIT = 100;

function resolveHmacSecret(): string | null {
  if (env.RATE_LIMIT_HMAC_SECRET) return env.RATE_LIMIT_HMAC_SECRET;
  if (env.VERCEL_ENV === "production") return null;
  return EPHEMERAL_DEV_SECRET;
}

/**
 * Removes expired rate-limit buckets in a bounded batch using the expires_at
 * index so the table stays small without a separate cron job.
 */
export async function purgeExpiredRateLimitBuckets(
  now: Date = new Date(),
  limit: number = CLEANUP_BATCH_LIMIT,
): Promise<number> {
  return db.$executeRaw`
    DELETE FROM public.rate_limit_buckets
    WHERE ctid IN (
      SELECT ctid
      FROM public.rate_limit_buckets
      WHERE expires_at < ${now}
      LIMIT ${limit}
    )
  `;
}

/**
 * Atomically increments one fixed-window rate-limit bucket in Postgres
 * (decision 098). Fails closed (`status: "error"`) if Postgres or the HMAC
 * secret is unavailable so Auth and household transactions are never exposed
 * without protection.
 */
export async function consumeRateLimit(
  rule: RateLimitRule,
  value: string,
  now: Date = new Date(),
): Promise<RateLimitOutcome> {
  const secret = resolveHmacSecret();
  if (!secret) {
    console.error(
      "[rateLimit] RATE_LIMIT_HMAC_SECRET is missing in production",
    );
    return { status: "error" };
  }

  const keyHash = hashRateLimitKey(secret, rule.scope, rule.kind, value);
  const windowExpiresAt = new Date(now.getTime() + rule.windowMs);

  try {
    const [row] = await db.$queryRaw<{ attempts: number; expiresAt: Date }[]>`
      INSERT INTO public.rate_limit_buckets (key_hash, attempts, window_start, expires_at)
      VALUES (${keyHash}, 1, ${now}, ${windowExpiresAt})
      ON CONFLICT (key_hash) DO UPDATE
      SET
        attempts = CASE
          WHEN public.rate_limit_buckets.expires_at <= ${now} THEN 1
          ELSE public.rate_limit_buckets.attempts + 1
        END,
        window_start = CASE
          WHEN public.rate_limit_buckets.expires_at <= ${now} THEN ${now}
          ELSE public.rate_limit_buckets.window_start
        END,
        expires_at = CASE
          WHEN public.rate_limit_buckets.expires_at <= ${now} THEN ${windowExpiresAt}
          ELSE public.rate_limit_buckets.expires_at
        END
      RETURNING attempts, expires_at AS "expiresAt"
    `;

    if (randomInt(0, CLEANUP_SAMPLE_RATE) === 0) {
      await purgeExpiredRateLimitBuckets(now).catch(() => undefined);
    }

    if (!row) return { status: "error" };
    if (row.attempts > rule.maxAttempts) {
      const retryAfterMs = Math.max(0, row.expiresAt.getTime() - now.getTime());
      return { status: "limited", retryAfterMs };
    }
    return { status: "allowed" };
  } catch (error) {
    // Never log the raw email, user id or IP.
    console.error("[rateLimit] failed", {
      scope: rule.scope,
      kind: rule.kind,
      name: error instanceof Error ? error.name : typeof error,
    });
    captureException(sanitizeError(error, undefined), {
      tags: { scope: rule.scope, kind: rule.kind },
    });
    return { status: "error" };
  }
}

/**
 * Evaluates rules in order and stops on the first limit or failure. Pass IP
 * rules before email/user rules so one abusive IP cannot exhaust another
 * person's email bucket.
 */
export async function checkRateLimits(
  checks: readonly { rule: RateLimitRule; value: string }[],
  now: Date = new Date(),
): Promise<RateLimitOutcome> {
  for (const check of checks) {
    const outcome = await consumeRateLimit(check.rule, check.value, now);
    if (outcome.status !== "allowed") return outcome;
  }
  return { status: "allowed" };
}
