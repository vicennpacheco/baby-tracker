import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { getHouseholdExport } from "@/features/privacy/export";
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

describe("getHouseholdExport isolation (two families)", () => {
  it("exports only the caller's household data, with no invites, no internal UUIDs and no other family's records", async () => {
    const familyA = await createFamily();
    const partnerA = await createMember(familyA.householdId, {
      role: "MEMBER",
      displayName: "Luis",
    });
    const inviteA = await createInvite(familyA.householdId, {
      code: "AAAAA11111",
      createdById: familyA.userId,
    });
    const feedingA = await createFeeding(familyA.babyId, {
      createdById: familyA.userId,
      type: "BOTTLE",
      amountMl: 110,
      bottleContent: "FORMULA",
    });
    const diaperA = await createDiaperChange(familyA.babyId, {
      createdById: partnerA.userId,
      type: "MIXED",
    });
    const sleepA = await createSleepSession(familyA.babyId, {
      createdById: familyA.userId,
    });
    const growthA = await createGrowthMeasurement(familyA.babyId, {
      createdById: familyA.userId,
      weightGrams: 5250,
    });
    const healthA = await createHealthRecord(familyA.babyId, {
      createdById: partnerA.userId,
      kind: "VACCINE",
      name: "Meningococo B",
    });
    const consentOwnerA = await createPrivacyConsent(familyA.userId);
    const consentPartnerA = await createPrivacyConsent(partnerA.userId);

    const familyB = await createFamily();
    const inviteB = await createInvite(familyB.householdId, {
      code: "BBBBB22222",
      createdById: familyB.userId,
    });
    await createHealthRecord(familyB.babyId, {
      createdById: familyB.userId,
      kind: "MEDICATION",
      name: "SecretoFamiliaB",
    });
    await createPrivacyConsent(familyB.userId);

    const exported = await getHouseholdExport(
      familyA.householdId,
      familyA.userId,
      new Date("2026-12-30T16:00:00.000Z"),
    );

    expect(exported).not.toBeNull();
    expect(exported?.household.members.map((m) => m.displayName)).toEqual([
      "Ana",
      "Luis",
    ]);
    expect(exported?.babies).toHaveLength(1);
    expect(exported?.babies[0]?.feedings).toHaveLength(1);
    expect(exported?.babies[0]?.diaperChanges).toHaveLength(1);
    expect(exported?.babies[0]?.sleepSessions).toHaveLength(1);
    expect(exported?.babies[0]?.growthMeasurements).toHaveLength(1);
    expect(exported?.babies[0]?.healthRecords).toEqual([
      expect.objectContaining({ name: "Meningococo B", createdBy: "Luis" }),
    ]);
    // Only the requesting user's own consent is exported, never partnerA or familyB.
    expect(exported?.consents).toHaveLength(1);

    const json = JSON.stringify(exported);
    expect(json).not.toContain("SecretoFamiliaB");
    expect(json).not.toContain("AAAAA11111");
    expect(json).not.toContain("BBBBB22222");
    expect(json).not.toContain("codeHash");
    for (const internalId of [
      familyA.householdId,
      familyA.userId,
      familyA.babyId,
      partnerA.userId,
      partnerA.memberId,
      inviteA.inviteId,
      feedingA.id,
      diaperA.id,
      sleepA.id,
      growthA.id,
      healthA.id,
      consentOwnerA.consentId,
      consentPartnerA.consentId,
      familyB.householdId,
      familyB.userId,
      familyB.babyId,
      inviteB.inviteId,
    ]) {
      expect(json).not.toContain(internalId);
    }
  });

  it("still exports a household when the member has not accepted consent yet", async () => {
    const family = await createFamily();
    await createDiaperChange(family.babyId, { createdById: family.userId });

    const exported = await getHouseholdExport(
      family.householdId,
      family.userId,
    );

    expect(exported?.babies[0]?.diaperChanges).toHaveLength(1);
    expect(exported?.consents).toEqual([]);
  });

  it("returns null for an unknown household id", async () => {
    expect(await getHouseholdExport(randomUUID(), randomUUID())).toBeNull();
  });
});
