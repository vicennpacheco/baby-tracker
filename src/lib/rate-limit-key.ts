import { createHmac } from "node:crypto";

export type RateLimitScope =
  | "otp_request"
  | "otp_request_cooldown"
  | "otp_verify"
  | "household_create"
  | "household_join";

export type RateLimitKind = "ip" | "email" | "user";

export type RateLimitRule = {
  scope: RateLimitScope;
  kind: RateLimitKind;
  maxAttempts: number;
  windowMs: number;
};

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const ONE_MINUTE_MS = 60 * 1000;

/** Fixed-window limits enforced atomically in Postgres (decision 098). */
export const RATE_LIMIT_RULES = {
  otpRequestIp: {
    scope: "otp_request",
    kind: "ip",
    maxAttempts: 15,
    windowMs: FIFTEEN_MINUTES_MS,
  },
  otpRequestEmail: {
    scope: "otp_request",
    kind: "email",
    maxAttempts: 5,
    windowMs: FIFTEEN_MINUTES_MS,
  },
  // Matches Supabase Auth's 60 s email cooldown uniformly for existing and
  // non-existing accounts so repeated requests never reveal account existence.
  otpRequestEmailCooldown: {
    scope: "otp_request_cooldown",
    kind: "email",
    maxAttempts: 1,
    windowMs: ONE_MINUTE_MS,
  },
  otpVerifyIp: {
    scope: "otp_verify",
    kind: "ip",
    maxAttempts: 20,
    windowMs: FIFTEEN_MINUTES_MS,
  },
  otpVerifyEmail: {
    scope: "otp_verify",
    kind: "email",
    maxAttempts: 8,
    windowMs: FIFTEEN_MINUTES_MS,
  },
  householdCreateIp: {
    scope: "household_create",
    kind: "ip",
    maxAttempts: 20,
    windowMs: FIFTEEN_MINUTES_MS,
  },
  householdCreateUser: {
    scope: "household_create",
    kind: "user",
    maxAttempts: 10,
    windowMs: FIFTEEN_MINUTES_MS,
  },
  householdJoinIp: {
    scope: "household_join",
    kind: "ip",
    maxAttempts: 20,
    windowMs: FIFTEEN_MINUTES_MS,
  },
  householdJoinUser: {
    scope: "household_join",
    kind: "user",
    maxAttempts: 10,
    windowMs: FIFTEEN_MINUTES_MS,
  },
} as const satisfies Record<string, RateLimitRule>;

/**
 * Domain-separated HMAC-SHA256 digest of an identifier (email, user id or IP).
 * Plaintext emails and IPs are never stored in Postgres (decision 098).
 */
export function hashRateLimitKey(
  secret: string,
  scope: RateLimitScope,
  kind: RateLimitKind,
  value: string,
): string {
  const normalized = value.trim().toLowerCase();
  return createHmac("sha256", secret)
    .update(`${scope}:${kind}:${normalized}`)
    .digest("hex");
}
