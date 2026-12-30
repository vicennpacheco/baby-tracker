import { describe, expect, it } from "vitest";

import { extractClientIp } from "@/lib/client-ip-extract";

function headersOf(entries: Record<string, string>): {
  get(name: string): string | null;
} {
  const normalized = new Map(
    Object.entries(entries).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return { get: (name) => normalized.get(name.toLowerCase()) ?? null };
}

describe("extractClientIp", () => {
  it("prefers x-vercel-forwarded-for over x-real-ip and x-forwarded-for", () => {
    const ip = extractClientIp(
      headersOf({
        "x-vercel-forwarded-for": "198.51.100.42",
        "x-real-ip": "203.0.113.9",
        "x-forwarded-for": "192.0.2.1, 10.0.0.1",
      }),
    );
    expect(ip).toBe("198.51.100.42");
  });

  it("falls back to x-real-ip and then the first x-forwarded-for entry", () => {
    expect(extractClientIp(headersOf({ "x-real-ip": " 203.0.113.7 " }))).toBe(
      "203.0.113.7",
    );
    expect(
      extractClientIp(
        headersOf({ "x-forwarded-for": " 192.0.2.55, 10.0.0.2 " }),
      ),
    ).toBe("192.0.2.55");
  });

  it("normalizes IPv6 case and IPv4-mapped IPv6 prefixes", () => {
    expect(
      extractClientIp(
        headersOf({ "x-vercel-forwarded-for": "::FFFF:203.0.113.8" }),
      ),
    ).toBe("203.0.113.8");
    expect(
      extractClientIp(headersOf({ "x-vercel-forwarded-for": "2001:DB8::1" })),
    ).toBe("2001:db8::1");
  });

  it("returns 'unknown' when no IP header is present", () => {
    expect(extractClientIp(headersOf({}))).toBe("unknown");
    expect(extractClientIp(headersOf({ "x-forwarded-for": "   " }))).toBe(
      "unknown",
    );
  });
});
