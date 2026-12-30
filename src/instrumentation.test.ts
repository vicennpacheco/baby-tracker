import { afterEach, describe, expect, it, vi } from "vitest";

const { captureRequestError } = vi.hoisted(() => ({
  captureRequestError: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({
  captureRequestError,
}));

import { onRequestError } from "@/instrumentation";

afterEach(() => {
  vi.clearAllMocks();
});

describe("onRequestError", () => {
  it("sanitizes a Prisma error thrown from a Server Component before forwarding", () => {
    const babyId = "550e8400-e29b-41d4-a716-446655440000";
    const prismaError = Object.assign(
      new Error(
        `Invalid \`prisma.feeding.findMany()\`: babyId: "${babyId}", notes: "vomitó"`,
      ),
      { name: "PrismaClientKnownRequestError", code: "P2025" },
    );
    const request = { path: `/feeding/${babyId}`, method: "GET", headers: {} };
    const context = {
      routerKind: "App Router",
      routePath: "/feeding/[id]",
      routeType: "render",
    };

    onRequestError(prismaError, request, context);

    expect(captureRequestError).toHaveBeenCalledTimes(1);
    const call = captureRequestError.mock.calls[0];
    expect(call).toBeDefined();
    const [forwardedError, forwardedRequest, forwardedContext] = call ?? [];
    expect(forwardedError).toBeInstanceOf(Error);
    if (!(forwardedError instanceof Error)) return;
    expect(forwardedError.name).toBe("PrismaClientKnownRequestError");
    expect(forwardedError.message).toBe(
      "PrismaClientKnownRequestError (P2025)",
    );
    expect(forwardedError.stack).not.toContain(babyId);
    expect(forwardedError.stack).not.toContain("vomitó");
    expect(forwardedRequest).toBe(request);
    expect(forwardedContext).toBe(context);
  });
});
