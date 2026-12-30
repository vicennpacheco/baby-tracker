import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PRIVACY_POLICY_VERSION } from "@/features/auth/privacy-version";
import { joinHousehold } from "@/features/household/actions";
import {
  acceptPrivacyConsent,
  deleteAccount,
} from "@/features/privacy/actions";
import { db } from "@/lib/db";
import {
  createDiaperChange,
  createFamily,
  createFeeding,
  createGrowthMeasurement,
  createHealthRecord,
  createInvite,
  createMember,
  createPrivacyConsent,
  createSleepSession,
} from "@/test/factories";
import { session } from "@/test/session-double";

const { createSupabaseAdminClient, deleteUser, signOutLocal } = vi.hoisted(
  () => ({
    createSupabaseAdminClient: vi.fn(),
    deleteUser: vi.fn(),
    signOutLocal: vi.fn(),
  }),
);

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn(
    async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.11" }),
  ),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock("@/features/auth/session", () => import("@/test/session-double"));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { signOut: signOutLocal },
  }),
}));

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  createSupabaseAdminClient.mockReturnValue({
    auth: { admin: { deleteUser } },
  });
  deleteUser.mockResolvedValue({ data: { user: null }, error: null });
  signOutLocal.mockResolvedValue({ error: null });
});

afterEach(() => {
  consoleError.mockRestore();
});

async function fillFamily(
  householdId: string,
  babyId: string,
  authorId: string,
): Promise<void> {
  await createDiaperChange(babyId, { createdById: authorId });
  await createFeeding(babyId, { createdById: authorId });
  await createSleepSession(babyId, { createdById: authorId });
  await createGrowthMeasurement(babyId, { createdById: authorId });
  await createHealthRecord(babyId, { createdById: authorId });
  await createInvite(householdId, {
    code: "ABCDE12345",
    createdById: authorId,
  });
}

describe("acceptPrivacyConsent", () => {
  it("stores version and timestamp idempotently without overwriting acceptedAt", async () => {
    const userId = randomUUID();
    session.userId = userId;

    await expect(acceptPrivacyConsent({ accepted: true })).rejects.toThrow(
      "REDIRECT:/join",
    );
    const first = await db.privacyConsent.findUniqueOrThrow({
      where: {
        userId_policyVersion: {
          userId,
          policyVersion: PRIVACY_POLICY_VERSION,
        },
      },
    });

    await expect(acceptPrivacyConsent({ accepted: true })).rejects.toThrow(
      "REDIRECT:/join",
    );
    const second = await db.privacyConsent.findUniqueOrThrow({
      where: {
        userId_policyVersion: {
          userId,
          policyVersion: PRIVACY_POLICY_VERSION,
        },
      },
    });
    expect(second.acceptedAt).toEqual(first.acceptedAt);
  });

  it("redirects existing household members straight to / after accepting", async () => {
    const family = await createFamily();
    session.userId = family.userId;

    await expect(acceptPrivacyConsent({ accepted: true })).rejects.toThrow(
      "REDIRECT:/",
    );
    expect(
      await db.privacyConsent.count({ where: { userId: family.userId } }),
    ).toBe(1);
  });
});

describe("deleteAccount isolation (two families)", () => {
  it("deletes nothing in either family when SUPABASE_SECRET_KEY is missing", async () => {
    const familyA = await createFamily();
    const familyB = await createFamily();
    await createPrivacyConsent(familyA.userId);
    await createPrivacyConsent(familyB.userId);
    createSupabaseAdminClient.mockReturnValue(null);
    session.userId = familyA.userId;

    const result = await deleteAccount({ confirmation: "ELIMINAR" });

    expect(result).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(await db.household.count()).toBe(2);
    expect(await db.privacyConsent.count()).toBe(2);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("removes only the MEMBER and their consent, leaving their family and the other family untouched", async () => {
    const familyA = await createFamily();
    const partnerA = await createMember(familyA.householdId, {
      role: "MEMBER",
      displayName: "Luis",
    });
    await createFeeding(familyA.babyId, { createdById: partnerA.userId });
    await createPrivacyConsent(familyA.userId);
    await createPrivacyConsent(partnerA.userId);

    const familyB = await createFamily();
    await createFeeding(familyB.babyId, { createdById: familyB.userId });
    await createPrivacyConsent(familyB.userId);

    session.userId = partnerA.userId;
    await expect(deleteAccount({ confirmation: "ELIMINAR" })).rejects.toThrow(
      "REDIRECT:/login",
    );

    expect(deleteUser).toHaveBeenCalledWith(partnerA.userId);
    expect(
      await db.householdMember.findUnique({
        where: { userId: partnerA.userId },
      }),
    ).toBeNull();
    expect(
      await db.privacyConsent.count({ where: { userId: partnerA.userId } }),
    ).toBe(0);
    // Family A stays intact with its OWNER and the partner's logged record.
    expect(
      await db.householdMember.count({
        where: { householdId: familyA.householdId },
      }),
    ).toBe(1);
    expect(await db.feeding.count({ where: { babyId: familyA.babyId } })).toBe(
      1,
    );
    expect(
      await db.privacyConsent.count({ where: { userId: familyA.userId } }),
    ).toBe(1);
    // Family B is completely untouched.
    expect(
      await db.household.count({ where: { id: familyB.householdId } }),
    ).toBe(1);
    expect(await db.feeding.count({ where: { babyId: familyB.babyId } })).toBe(
      1,
    );
    expect(
      await db.privacyConsent.count({ where: { userId: familyB.userId } }),
    ).toBe(1);
  });

  it("refuses an OWNER who shares the family with another member, touching neither family", async () => {
    const familyA = await createFamily();
    await createMember(familyA.householdId, {
      role: "MEMBER",
      displayName: "Luis",
    });
    await createPrivacyConsent(familyA.userId);
    const familyB = await createFamily();
    await createPrivacyConsent(familyB.userId);

    session.userId = familyA.userId;
    const result = await deleteAccount({ confirmation: "ELIMINAR" });

    expect(result).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(deleteUser).not.toHaveBeenCalled();
    expect(await db.household.count()).toBe(2);
    expect(await db.householdMember.count()).toBe(3);
    expect(await db.privacyConsent.count()).toBe(2);
  });

  it("erases a sole OWNER's entire household and consent without touching the other family", async () => {
    const familyA = await createFamily();
    await fillFamily(familyA.householdId, familyA.babyId, familyA.userId);
    await createPrivacyConsent(familyA.userId);

    const familyB = await createFamily();
    await createFeeding(familyB.babyId, { createdById: familyB.userId });
    await createPrivacyConsent(familyB.userId);

    session.userId = familyA.userId;
    await expect(deleteAccount({ confirmation: "ELIMINAR" })).rejects.toThrow(
      "REDIRECT:/login",
    );

    expect(deleteUser).toHaveBeenCalledWith(familyA.userId);
    expect(
      await db.household.count({ where: { id: familyA.householdId } }),
    ).toBe(0);
    expect(
      await db.baby.count({ where: { householdId: familyA.householdId } }),
    ).toBe(0);
    expect(await db.feeding.count({ where: { babyId: familyA.babyId } })).toBe(
      0,
    );
    expect(
      await db.privacyConsent.count({ where: { userId: familyA.userId } }),
    ).toBe(0);
    // Family B is untouched.
    expect(
      await db.household.count({ where: { id: familyB.householdId } }),
    ).toBe(1);
    expect(await db.feeding.count({ where: { babyId: familyB.babyId } })).toBe(
      1,
    );
    expect(
      await db.privacyConsent.count({ where: { userId: familyB.userId } }),
    ).toBe(1);
  });

  it("can be retried cleanly when Auth deletion fails halfway, leaving no ownerless data", async () => {
    const familyA = await createFamily();
    await createFeeding(familyA.babyId, { createdById: familyA.userId });
    await createPrivacyConsent(familyA.userId);

    const familyB = await createFamily();
    await createFeeding(familyB.babyId, { createdById: familyB.userId });

    deleteUser
      .mockResolvedValueOnce({
        data: { user: null },
        error: {
          name: "AuthApiError",
          status: 500,
          code: "unexpected_failure",
        },
      })
      .mockResolvedValueOnce({ data: { user: null }, error: null });

    session.userId = familyA.userId;
    const firstAttempt = await deleteAccount({ confirmation: "ELIMINAR" });
    expect(firstAttempt).toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    // No ownerless data left behind for Family A; Family B untouched.
    expect(
      await db.household.count({ where: { id: familyA.householdId } }),
    ).toBe(0);
    expect(
      await db.privacyConsent.count({ where: { userId: familyA.userId } }),
    ).toBe(0);
    expect(
      await db.household.count({ where: { id: familyB.householdId } }),
    ).toBe(1);

    // Retry succeeds idempotently and removes the Auth user.
    await expect(deleteAccount({ confirmation: "ELIMINAR" })).rejects.toThrow(
      "REDIRECT:/login",
    );
    expect(deleteUser).toHaveBeenCalledTimes(2);
    expect(
      await db.household.count({ where: { id: familyB.householdId } }),
    ).toBe(1);
  });

  it("stays coherent when a sole OWNER deletes their account while an invite is redeemed", async () => {
    const family = await createFamily();
    await createInvite(family.householdId, {
      code: "RACE012345",
      createdById: family.userId,
    });
    const joiner = randomUUID();
    await createPrivacyConsent(joiner);

    await Promise.allSettled([
      (async () => {
        session.userId = family.userId;
        return deleteAccount({ confirmation: "ELIMINAR" });
      })(),
      (async () => {
        session.userId = joiner;
        return joinHousehold({ displayName: "Pablo", code: "RACE0-12345" });
      })(),
    ]);

    const households = await db.household.count({
      where: { id: family.householdId },
    });
    const members = await db.householdMember.count({
      where: { householdId: family.householdId },
    });
    // Either the household was erased (0 households, 0 members) or the joiner
    // entered first so deleteAccount refused (1 household, 2 members — never 1
    // household with only a MEMBER and no OWNER).
    expect(households === 0 ? members === 0 : members === 2).toBe(true);
  });
});
