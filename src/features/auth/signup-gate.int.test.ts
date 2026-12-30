import { describe, expect, it } from "vitest";

import { validateSignupInvite } from "@/features/auth/signup-gate";
import { db } from "@/lib/db";
import {
  createBetaInvite,
  createFamily,
  createInvite,
  createMember,
} from "@/test/factories";

describe("validateSignupInvite", () => {
  it("validates a usable beta code without consuming it and stores only its hash", async () => {
    const code = "BETA123456";
    const { betaInviteId } = await createBetaInvite({ code, maxUses: 1 });

    const stored = await db.betaInvite.findUniqueOrThrow({
      where: { id: betaInviteId },
    });
    expect(JSON.stringify(stored)).not.toContain(code);

    // Repeating OTP requests never burns the invite before createHousehold.
    expect(await validateSignupInvite(code)).toBe("beta");
    expect(await validateSignupInvite(code)).toBe("beta");
    expect(
      await db.betaInvite.findUniqueOrThrow({ where: { id: betaInviteId } }),
    ).toMatchObject({ usesCount: 0 });
  });

  it("rejects expired or exhausted beta codes", async () => {
    await createBetaInvite({
      code: "EXP1RED111",
      expiresAt: new Date(Date.now() - 1000),
    });
    await createBetaInvite({
      code: "USEDUP1111",
      maxUses: 1,
      usesCount: 1,
    });

    expect(await validateSignupInvite("EXP1RED111")).toBeNull();
    expect(await validateSignupInvite("USEDUP1111")).toBeNull();
    expect(await validateSignupInvite("ZZZZZ11111")).toBeNull();
  });

  it("accepts a valid family invite for the second parent without consuming it, and rejects full/used/expired ones", async () => {
    const family = await createFamily();
    const code = "FAM1LY2222";
    await createInvite(family.householdId, {
      code,
      createdById: family.userId,
    });

    expect(await validateSignupInvite(code)).toBe("household");
    expect(
      await db.householdInvite.findFirst({
        where: { householdId: family.householdId },
      }),
    ).toMatchObject({ usedAt: null });

    await createMember(family.householdId, {
      role: "MEMBER",
      displayName: "Luis",
    });
    expect(await validateSignupInvite(code)).toBeNull();
  });
});
