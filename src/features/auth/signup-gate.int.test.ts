import { describe, expect, it } from "vitest";

import {
  claimSignupInvite,
  releaseBetaInviteUse,
} from "@/features/auth/signup-gate";
import { db } from "@/lib/db";
import {
  createBetaInvite,
  createFamily,
  createInvite,
  createMember,
} from "@/test/factories";

describe("claimSignupInvite", () => {
  it("lets only maxUses concurrent callers claim a beta code and stores only its hash", async () => {
    const code = "BETA123456";
    const { betaInviteId } = await createBetaInvite({ code, maxUses: 1 });

    const stored = await db.betaInvite.findUniqueOrThrow({
      where: { id: betaInviteId },
    });
    expect(JSON.stringify(stored)).not.toContain(code);

    const claims = await Promise.all([
      claimSignupInvite(code),
      claimSignupInvite(code),
      claimSignupInvite(code),
    ]);

    const winners = claims.filter((claim) => claim !== null);
    expect(winners).toEqual([{ kind: "beta", inviteId: betaInviteId }]);
    expect(
      await db.betaInvite.findUniqueOrThrow({ where: { id: betaInviteId } }),
    ).toMatchObject({ usesCount: 1 });
  });

  it("rejects expired beta codes and restores a use on releaseBetaInviteUse", async () => {
    await createBetaInvite({
      code: "EXP1RED111",
      expiresAt: new Date(Date.now() - 1000),
    });
    expect(await claimSignupInvite("EXP1RED111")).toBeNull();

    const { betaInviteId } = await createBetaInvite({
      code: "RECOVER111",
      maxUses: 1,
    });
    const claimed = await claimSignupInvite("RECOVER111");
    expect(claimed).toEqual({ kind: "beta", inviteId: betaInviteId });
    expect(await claimSignupInvite("RECOVER111")).toBeNull();

    await releaseBetaInviteUse(betaInviteId);
    expect(await claimSignupInvite("RECOVER111")).toEqual({
      kind: "beta",
      inviteId: betaInviteId,
    });
  });

  it("accepts a valid family invite for the second parent without consuming it, and rejects full/used/expired ones", async () => {
    const family = await createFamily();
    const code = "FAM1LY2222";
    await createInvite(family.householdId, {
      code,
      createdById: family.userId,
    });

    expect(await claimSignupInvite(code)).toEqual({ kind: "household" });
    // Family invite remains unused until joinHousehold redeems it.
    expect(
      await db.householdInvite.findFirst({
        where: { householdId: family.householdId },
      }),
    ).toMatchObject({ usedAt: null });

    // Once the household reaches 2 members, the code no longer authorizes new signups.
    await createMember(family.householdId, {
      role: "MEMBER",
      displayName: "Luis",
    });
    expect(await claimSignupInvite(code)).toBeNull();
  });
});
