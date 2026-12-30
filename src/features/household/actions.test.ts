import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createHousehold, joinHousehold } from "@/features/household/actions";

// Failure paths the integration suite cannot provoke: the database going
// away mid-action. Everything the action touches is doubled here.
const { transactionMock, getMemberByUserId, checkRateLimits } = vi.hoisted(
  () => ({
    transactionMock: vi.fn(),
    getMemberByUserId: vi.fn(),
    checkRateLimits: vi.fn(),
  }),
);

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock("@/lib/env", () => ({ env: { APP_TIMEZONE: "Europe/Madrid" } }));
vi.mock("@/lib/db", () => ({ db: { $transaction: transactionMock } }));
vi.mock("@/lib/client-ip", () => ({
  getClientIp: vi.fn(async () => "203.0.113.10"),
}));
vi.mock("@/lib/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rate-limit")>();
  return { ...actual, checkRateLimits };
});
vi.mock("@/features/auth/queries", () => ({ getMemberByUserId }));
vi.mock("@/features/auth/session", () => ({
  hasCurrentPrivacyConsent: vi.fn(async () => true),
  requireUserId: vi.fn(async () => "5eed0000-0000-4000-8000-0000000000aa"),
  requireMember: vi.fn(),
}));

beforeEach(() => {
  checkRateLimits.mockResolvedValue({ status: "allowed" });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const DAY_MS = 24 * 60 * 60 * 1000;
const INPUT = {
  householdId: "5eed0000-0000-4000-8000-000000000001",
  babyId: "5eed0000-0000-4000-8000-000000000002",
  inviteCode: "ABCDE-FGHJK",
  displayName: "Ana",
  babyName: "Lucía",
  babyBirthDate: new Date(Date.now() - 30 * DAY_MS).toISOString().slice(0, 10),
};

describe("createHousehold failure & rate-limit paths", () => {
  it("answers UNEXPECTED instead of throwing when the recovery lookup fails too", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const outage = Object.assign(new Error("connection lost"), {
      code: "P1001",
    });
    transactionMock.mockRejectedValueOnce(outage);
    getMemberByUserId.mockRejectedValueOnce(outage);

    await expect(createHousehold(INPUT)).resolves.toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
  });

  it("blocks when rate-limited and fails closed when the counter errors", async () => {
    checkRateLimits
      .mockResolvedValueOnce({ status: "limited", retryAfterMs: 60_000 })
      .mockResolvedValueOnce({ status: "error" });

    await expect(createHousehold(INPUT)).resolves.toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
    await expect(createHousehold(INPUT)).resolves.toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    expect(transactionMock).not.toHaveBeenCalled();
  });
});

describe("joinHousehold rate limiting", () => {
  it("blocks when rate-limited and fails closed when the counter errors", async () => {
    checkRateLimits
      .mockResolvedValueOnce({ status: "limited", retryAfterMs: 60_000 })
      .mockResolvedValueOnce({ status: "error" });

    await expect(
      joinHousehold({ displayName: "Pablo", code: "ABCDE-FGHJK" }),
    ).resolves.toMatchObject({ ok: false, error: { code: "CONFLICT" } });

    await expect(
      joinHousehold({ displayName: "Pablo", code: "ABCDE-FGHJK" }),
    ).resolves.toMatchObject({ ok: false, error: { code: "UNEXPECTED" } });
  });
});
