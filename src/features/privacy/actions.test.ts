import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PRIVACY_POLICY_VERSION } from "@/features/auth/privacy-version";
import {
  acceptPrivacyConsent,
  deleteAccount,
} from "@/features/privacy/actions";

const {
  requireUserId,
  getMemberByUserId,
  createSupabaseAdminClient,
  deleteUser,
  signOutLocal,
  upsertConsent,
  transaction,
} = vi.hoisted(() => ({
  requireUserId: vi.fn(),
  getMemberByUserId: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  deleteUser: vi.fn(),
  signOutLocal: vi.fn(),
  upsertConsent: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock("@/features/auth/session", () => ({ requireUserId }));
vi.mock("@/features/auth/queries", () => ({ getMemberByUserId }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { signOut: signOutLocal },
  }),
}));
vi.mock("@/lib/db", () => ({
  db: {
    privacyConsent: { upsert: upsertConsent },
    $transaction: transaction,
  },
}));

const USER_ID = "5eed0000-0000-4000-8000-0000000000aa";
let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  requireUserId.mockResolvedValue(USER_ID);
  signOutLocal.mockResolvedValue({ error: null });
});

afterEach(() => {
  consoleError.mockRestore();
});

describe("acceptPrivacyConsent", () => {
  it("rejects unchecked input without writing to the database", async () => {
    const result = await acceptPrivacyConsent({ accepted: false });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        fieldErrors: { accepted: [expect.any(String)] },
      },
    });
    expect(upsertConsent).not.toHaveBeenCalled();
  });

  it("records versioned consent and sends users without a household to /join", async () => {
    upsertConsent.mockResolvedValue({ id: "c1" });
    getMemberByUserId.mockResolvedValue(null);

    await expect(acceptPrivacyConsent({ accepted: true })).rejects.toThrow(
      "REDIRECT:/join",
    );
    expect(upsertConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_policyVersion: {
            userId: USER_ID,
            policyVersion: PRIVACY_POLICY_VERSION,
          },
        },
        update: {},
      }),
    );
  });

  it("sends existing household members straight to /", async () => {
    upsertConsent.mockResolvedValue({ id: "c1" });
    getMemberByUserId.mockResolvedValue({
      memberId: "m1",
      userId: USER_ID,
      householdId: "h1",
      role: "OWNER",
      displayName: "Ana",
    });

    await expect(acceptPrivacyConsent({ accepted: true })).rejects.toThrow(
      "REDIRECT:/",
    );
  });
});

describe("deleteAccount", () => {
  it("rejects wrong confirmation without touching DB or Auth", async () => {
    const result = await deleteAccount({ confirmation: "no" });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        fieldErrors: { confirmation: [expect.any(String)] },
      },
    });
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("fails clearly and deletes nothing when SUPABASE_SECRET_KEY is absent", async () => {
    createSupabaseAdminClient.mockReturnValue(null);

    const result = await deleteAccount({ confirmation: "ELIMINAR" });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
    expect(transaction).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("reports a retryable error without signing out if Auth deletion fails after DB cleanup", async () => {
    createSupabaseAdminClient.mockReturnValue({
      auth: { admin: { deleteUser } },
    });
    transaction.mockResolvedValue(undefined);
    deleteUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthApiError", status: 500, code: "unexpected_failure" },
    });

    const result = await deleteAccount({ confirmation: "ELIMINAR" });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    expect(signOutLocal).not.toHaveBeenCalled();
  });

  it("treats user_not_found from Auth as idempotent success on retry", async () => {
    createSupabaseAdminClient.mockReturnValue({
      auth: { admin: { deleteUser } },
    });
    transaction.mockResolvedValue(undefined);
    deleteUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthApiError", status: 404, code: "user_not_found" },
    });

    await expect(deleteAccount({ confirmation: "ELIMINAR" })).rejects.toThrow(
      "REDIRECT:/login",
    );
    expect(signOutLocal).toHaveBeenCalledWith({ scope: "local" });
  });
});
