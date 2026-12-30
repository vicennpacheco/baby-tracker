import { describe, expect, it } from "vitest";

import { hashRateLimitKey } from "@/lib/rate-limit-key";

const SECRET = "test-secret-with-at-least-thirty-two-bytes!";

describe("hashRateLimitKey", () => {
  it("produces deterministic hex HMAC-SHA256 without leaking plaintext PII", () => {
    const email = "ana@example.com";
    const digest = hashRateLimitKey(SECRET, "otp_request", "email", email);

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toContain(email);
    expect(digest).not.toContain("ana");
    expect(
      hashRateLimitKey(SECRET, "otp_request", "email", " Ana@Example.com "),
    ).toBe(digest);
  });

  it("domain-separates scopes, kinds and secrets", () => {
    const a = hashRateLimitKey(
      SECRET,
      "otp_request",
      "email",
      "ana@example.com",
    );
    const b = hashRateLimitKey(
      SECRET,
      "otp_verify",
      "email",
      "ana@example.com",
    );
    const c = hashRateLimitKey(SECRET, "otp_request", "ip", "ana@example.com");
    const d = hashRateLimitKey(
      `${SECRET}-other`,
      "otp_request",
      "email",
      "ana@example.com",
    );

    expect(new Set([a, b, c, d]).size).toBe(4);
  });
});
