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

  it("groups IPv6 addresses by /64 prefix, including compressed :: forms", () => {
    const expected = "2001:0db8:0001:0002::/64";
    expect(
      extractClientIp(
        headersOf({ "x-vercel-forwarded-for": "2001:db8:1:2::1" }),
      ),
    ).toBe(expected);
    expect(
      extractClientIp(
        headersOf({
          "x-vercel-forwarded-for": "2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd",
        }),
      ),
    ).toBe(expected);
    expect(
      extractClientIp(
        headersOf({ "x-vercel-forwarded-for": "[2001:db8:1:2::9999]:443" }),
      ),
    ).toBe(expected);
    expect(
      extractClientIp(headersOf({ "x-vercel-forwarded-for": "::1" })),
    ).toBe("0000:0000:0000:0000::/64");
    expect(extractClientIp(headersOf({ "x-vercel-forwarded-for": "::" }))).toBe(
      "0000:0000:0000:0000::/64",
    );
    expect(
      extractClientIp(
        headersOf({ "x-vercel-forwarded-for": "fe80::abcd:1234%eth0" }),
      ),
    ).toBe("fe80:0000:0000:0000::/64");
  });

  it("normalizes IPv4-mapped IPv6 addresses (::ffff:) to plain IPv4", () => {
    expect(
      extractClientIp(
        headersOf({ "x-vercel-forwarded-for": "::FFFF:203.0.113.8" }),
      ),
    ).toBe("203.0.113.8");
    expect(
      extractClientIp(
        headersOf({ "x-vercel-forwarded-for": "0:0:0:0:0:ffff:203.0.113.8" }),
      ),
    ).toBe("203.0.113.8");
    expect(
      extractClientIp(
        headersOf({ "x-vercel-forwarded-for": "::ffff:cb00:7108" }),
      ),
    ).toBe("203.0.113.8");
  });

  it("handles IPv4 with port and ignores weird or malformed headers without throwing", () => {
    expect(
      extractClientIp(headersOf({ "x-forwarded-for": "203.0.113.9:54321" })),
    ).toBe("203.0.113.9");
    expect(
      extractClientIp(
        headersOf({
          "x-vercel-forwarded-for": "2001::db8::1",
          "x-real-ip": "198.51.100.5",
        }),
      ),
    ).toBe("198.51.100.5");

    for (const weird of [
      "",
      "   ",
      ":::",
      "2001::db8::1",
      "2001:zzzz::1",
      "1:2:3:4:5:6:7:8:9",
      "999.999.999.999",
      "not-an-ip",
      "a".repeat(2000),
      "2001:db8::999.1.1.1",
    ]) {
      expect(
        extractClientIp(headersOf({ "x-vercel-forwarded-for": weird })),
      ).toBe("unknown");
    }
  });
});
