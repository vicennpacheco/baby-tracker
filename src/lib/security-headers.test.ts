import { describe, expect, it } from "vitest";

import {
  buildAppSecurityHeaders,
  buildCspHeader,
  buildServiceWorkerHeaders,
} from "@/lib/security-headers";

describe("buildCspHeader", () => {
  it("allows self, Supabase https and wss origins, and blocks framing and objects", () => {
    const csp = buildCspHeader({
      supabaseUrl: "https://exampleproj.supabase.co",
      isDev: false,
      upgradeInsecureRequests: true,
    });

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("img-src 'self' blob: data:");
    expect(csp).toContain("font-src 'self'");
    expect(csp).toContain(
      "connect-src 'self' https://exampleproj.supabase.co wss://exampleproj.supabase.co",
    );
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("maps an http Supabase URL to ws and omits upgrade-insecure-requests when disabled", () => {
    const csp = buildCspHeader({
      supabaseUrl: "http://127.0.0.1:54321",
      isDev: false,
      upgradeInsecureRequests: false,
    });

    expect(csp).toContain(
      "connect-src 'self' http://127.0.0.1:54321 ws://127.0.0.1:54321",
    );
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("adds unsafe-eval only in development", () => {
    const devCsp = buildCspHeader({
      supabaseUrl: "https://exampleproj.supabase.co",
      isDev: true,
      upgradeInsecureRequests: false,
    });

    expect(devCsp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
  });

  it("ignores missing or malformed Supabase URLs without adding wildcards", () => {
    const csp = buildCspHeader({
      supabaseUrl: "not-a-url",
      isDev: false,
      upgradeInsecureRequests: false,
    });

    expect(csp).toContain("connect-src 'self';");
    expect(csp).not.toContain("*");
  });
});

describe("buildAppSecurityHeaders", () => {
  it("returns CSP, clickjacking, nosniff, referrer and permissions headers", () => {
    const headers = buildAppSecurityHeaders({
      supabaseUrl: "https://exampleproj.supabase.co",
      isDev: false,
      upgradeInsecureRequests: true,
    });
    const byKey = Object.fromEntries(headers.map((h) => [h.key, h.value]));

    expect(byKey["Content-Security-Policy"]).toContain(
      "frame-ancestors 'none'",
    );
    expect(byKey["X-Frame-Options"]).toBe("DENY");
    expect(byKey["X-Content-Type-Options"]).toBe("nosniff");
    expect(byKey["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(byKey["Permissions-Policy"]).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });
});

describe("buildServiceWorkerHeaders", () => {
  it("keeps the service worker uncached and restricted to same-origin scripts", () => {
    const headers = buildServiceWorkerHeaders();
    const byKey = Object.fromEntries(headers.map((h) => [h.key, h.value]));

    expect(byKey["Content-Type"]).toBe("application/javascript; charset=utf-8");
    expect(byKey["Cache-Control"]).toBe("no-cache, no-store, must-revalidate");
    expect(byKey["Content-Security-Policy"]).toBe(
      "default-src 'self'; script-src 'self'",
    );
  });
});
