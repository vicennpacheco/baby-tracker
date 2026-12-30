import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";

import {
  isEuSentryDsn,
  sanitizeError,
  scrubEvent,
  withoutBrowserSessions,
  withoutRequestSessions,
} from "@/lib/sentry-privacy";

const EU_DSN =
  "https://0123456789abcdef0123456789abcdef@o123456.ingest.de.sentry.io/4507654321";

describe("isEuSentryDsn", () => {
  it("accepts a DSN of Sentry's EU region", () => {
    expect(isEuSentryDsn(EU_DSN)).toBe(true);
  });

  it.each([
    "https://0123456789abcdef0123456789abcdef@o123456.ingest.us.sentry.io/4507654321",
    "https://0123456789abcdef0123456789abcdef@o123456.ingest.sentry.io/4507654321",
    "https://key@o1.ingest.de.sentry.io.evil.example/1",
    "http://0123456789abcdef0123456789abcdef@o123456.ingest.de.sentry.io/4507654321",
    "not a url",
  ])("refuses %s", (dsn) => {
    expect(isEuSentryDsn(dsn)).toBe(false);
  });
});

describe("scrubEvent", () => {
  const event: ErrorEvent = {
    type: undefined,
    message: "Failed to save",
    request: {
      method: "POST",
      url: "https://app.example/feeding/new?day=2026-10-24#top",
      data: { amountMl: 120, notes: "vomitó" },
      cookies: { "sb-access-token": "secret" },
      headers: { cookie: "sb=secret", "user-agent": "iPhone" },
      query_string: "day=2026-10-24",
    },
    user: { id: "user-1", email: "parent@example.com", ip_address: "1.2.3.4" },
    breadcrumbs: [
      { category: "ui.input", message: "input[name=notes]" },
      { category: "console", message: "values { amountMl: 120 }" },
      {
        category: "navigation",
        data: { from: "/sleep?day=2026-10-23", to: "/feeding?day=2026-10-24" },
      },
      {
        category: "fetch",
        data: { url: "/api/reports/1?token=abc", method: "GET" },
      },
      { category: "ui.click", message: "button.save" },
    ],
  };

  it("keeps only the method and the URL without query or hash", () => {
    expect(scrubEvent(event).request).toEqual({
      method: "POST",
      url: "https://app.example/feeding/new",
    });
  });

  it("keeps only the user id", () => {
    expect(scrubEvent(event).user).toEqual({ id: "user-1" });
  });

  it("drops typed input and console breadcrumbs", () => {
    const categories = scrubEvent(event).breadcrumbs?.map((b) => b.category);
    expect(categories).toEqual(["navigation", "fetch", "ui.click"]);
  });

  it("strips query strings from breadcrumb URLs", () => {
    const [navigation, fetch] = scrubEvent(event).breadcrumbs ?? [];
    expect(navigation?.data).toEqual({ from: "/sleep", to: "/feeding" });
    expect(fetch?.data).toEqual({ url: "/api/reports/1", method: "GET" });
  });

  it("strips top-level message even on a bare event", () => {
    const bare: ErrorEvent = {
      type: undefined,
      message: "Household 550e8400-e29b-41d4-a716-446655440000 has no baby",
      logentry: {
        message: "raw log %s",
        params: ["secret"],
      },
    };
    const result = scrubEvent(bare);
    expect(result.message).toBeUndefined();
    expect(result.logentry).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("550e8400");
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("scrubs a realistic Prisma error from a Server Component or ErrorState", () => {
    const babyId = "550e8400-e29b-41d4-a716-446655440000";
    const householdId = "661f9511-f3ac-52e5-b827-557766551111";
    const recordId = "7720a622-04bd-63f6-c938-668877662222";
    const rawPrismaMessage = [
      "Invalid `prisma.healthRecord.create()` invocation:",
      "",
      "{",
      "  data: {",
      `    id: "${recordId}",`,
      `    babyId: "${babyId}",`,
      '    name: "Paracetamol",',
      '    notes: "Fiebre 39,2 °C",',
      "    doseAmount: 2.5",
      "  }",
      "}",
      "",
      "Unique constraint failed on the fields: (`id`)",
    ].join("\n");

    const originalError = Object.assign(new Error(rawPrismaMessage), {
      name: "PrismaClientKnownRequestError",
      code: "P2002",
      meta: { modelName: "HealthRecord", target: ["id"] },
    });

    const prismaEvent: ErrorEvent = {
      type: undefined,
      message: rawPrismaMessage,
      transaction: `GET /health/${recordId}/edit`,
      request: {
        method: "GET",
        url: `https://app.example/health/${recordId}/edit?day=2026-10-24`,
        headers: { cookie: "sb=secret" },
      },
      user: { id: householdId, email: "parent@example.com" },
      extra: {
        meta: { target: ["id"] },
        arguments: { notes: "Fiebre 39,2 °C", babyId },
      },
      tags: {
        route: `/health/${recordId}/edit`,
        action: "createHealthRecord",
      },
      breadcrumbs: [
        {
          category: "navigation",
          data: {
            from: `/health/${recordId}/edit?tab=1`,
            to: `/feeding/${babyId}/edit`,
          },
        },
        {
          category: "fetch",
          message: `POST /health/${recordId}`,
          data: {
            url: `/health/${recordId}?token=xyz`,
            method: "POST",
            body: '{"notes":"Fiebre 39,2 °C"}',
          },
        },
      ],
      exception: {
        values: [
          {
            type: "PrismaClientKnownRequestError",
            value: rawPrismaMessage,
            mechanism: {
              type: "generic",
              handled: false,
              data: { detail: rawPrismaMessage },
            },
            stacktrace: {
              frames: [
                {
                  filename: `app:///src/features/health/queries.ts`,
                  function: "getHealthRecord",
                  lineno: 49,
                  vars: { babyId, notes: "Fiebre 39,2 °C" },
                },
              ],
            },
          },
        ],
      },
    };

    const result = scrubEvent(prismaEvent, {
      originalException: originalError,
    });
    const serialized = JSON.stringify(result);

    expect(result.message).toBeUndefined();
    expect(result.extra).toBeUndefined();
    expect(result.exception?.values?.[0]?.type).toBe(
      "PrismaClientKnownRequestError",
    );
    expect(result.exception?.values?.[0]?.value).toBe(
      "PrismaClientKnownRequestError (P2002)",
    );
    expect(result.exception?.values?.[0]?.mechanism).toEqual({
      type: "generic",
      handled: false,
    });
    expect(result.exception?.values?.[0]?.stacktrace?.frames?.[0]).toEqual({
      filename: "app:///src/features/health/queries.ts",
      function: "getHealthRecord",
      lineno: 49,
    });
    expect(result.request?.url).toBe("https://app.example/health/[id]/edit");
    expect(result.transaction).toBe("GET /health/[id]/edit");
    expect(result.user).toEqual({ id: "[id]" });
    expect(result.tags).toEqual({
      route: "/health/[id]/edit",
      action: "createHealthRecord",
    });

    for (const leaked of [
      babyId,
      householdId,
      recordId,
      "Paracetamol",
      "Fiebre",
      "doseAmount",
      "Unique constraint",
      "parent@example.com",
      "token=xyz",
    ]) {
      expect(serialized).not.toContain(leaked);
    }
  });

  it("replaces an unsanitized exception value with only its type when no code is available", () => {
    const rawEvent: ErrorEvent = {
      type: undefined,
      exception: {
        values: [
          {
            type: "Error",
            value: "Household 550e8400-e29b-41d4-a716-446655440000 has no baby",
          },
        ],
      },
    };

    const result = scrubEvent(rawEvent);
    expect(result.exception?.values?.[0]?.value).toBe("Error");
    expect(JSON.stringify(result)).not.toContain("550e8400");
    expect(JSON.stringify(result)).not.toContain("Household");
  });

  it("preserves an already sanitized exception value with a Prisma code", () => {
    const sanitizedEvent: ErrorEvent = {
      type: undefined,
      exception: {
        values: [
          {
            type: "PrismaClientKnownRequestError",
            value: "PrismaClientKnownRequestError (P2009)",
          },
        ],
      },
    };

    const result = scrubEvent(sanitizedEvent);
    expect(result.exception?.values?.[0]?.value).toBe(
      "PrismaClientKnownRequestError (P2009)",
    );
  });
});

describe("sanitizeError", () => {
  it("keeps the name, the code and the stack frames but never the message", () => {
    const original = new Error(
      "Invalid `db.feeding.create()`: amountMl: 120, notes: 'vomitó'",
    );
    original.name = "PrismaClientValidationError";
    const safe = sanitizeError(original, "P2009");

    expect(safe.name).toBe("PrismaClientValidationError");
    expect(safe.message).toBe("PrismaClientValidationError (P2009)");
    expect(safe.stack).not.toContain("vomitó");
    expect(safe.stack).not.toContain("amountMl");
    expect(
      safe.stack
        ?.split("\n")
        .slice(1)
        .every((line) => line.trimStart().startsWith("at ")),
    ).toBe(true);
    expect(safe.stack?.split("\n").length).toBeGreaterThan(1);
  });

  it("describes a thrown non-Error by its type", () => {
    const safe = sanitizeError("raw string with data", undefined);
    expect(safe.message).toBe("string");
    expect(safe.stack).not.toContain("raw string");
  });
});

describe("withoutBrowserSessions", () => {
  it("drops release-health sessions and keeps the error integrations", () => {
    const integrations = [
      { name: "GlobalHandlers" },
      { name: "BrowserSession" },
      { name: "Dedupe" },
    ];
    expect(withoutBrowserSessions(integrations).map((i) => i.name)).toEqual([
      "GlobalHandlers",
      "Dedupe",
    ]);
  });
});

describe("withoutRequestSessions", () => {
  it("replaces the HTTP integration with one that tracks no sessions", () => {
    const calls: unknown[] = [];
    const replacement = { name: "Http" };
    const result = withoutRequestSessions(
      [{ name: "OnUncaughtException" }, { name: "Http" }],
      (options) => {
        calls.push(options);
        return replacement;
      },
    );
    expect(calls).toEqual([
      { disableIncomingRequestSpans: true, sessions: false },
    ]);
    expect(result).toEqual([{ name: "OnUncaughtException" }, replacement]);
    expect(result[1]).toBe(replacement);
  });

  it("leaves runtimes without an HTTP integration untouched", () => {
    const integrations = [{ name: "WinterCGFetch" }];
    expect(
      withoutRequestSessions(integrations, () => {
        throw new Error("must not be called");
      }),
    ).toEqual(integrations);
  });
});
