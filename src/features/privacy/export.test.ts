import { describe, expect, it } from "vitest";

import {
  formatHouseholdExport,
  type RawHouseholdExport,
} from "@/features/privacy/export-format";

const IDS = {
  household: "11111111-1111-4111-8111-111111111111",
  owner: "22222222-2222-4222-8222-222222222222",
  partner: "33333333-3333-4333-8333-333333333333",
  former: "44444444-4444-4444-8444-444444444444",
  baby: "55555555-5555-4555-8555-555555555555",
  record: "66666666-6666-4666-8666-666666666666",
};

const RAW: RawHouseholdExport = {
  household: {
    name: "Familia de Ana",
    createdAt: new Date("2026-10-01T08:00:00.000Z"),
    members: [
      {
        userId: IDS.owner,
        displayName: "Ana",
        role: "OWNER",
        createdAt: new Date("2026-10-01T08:00:00.000Z"),
      },
      {
        userId: IDS.partner,
        displayName: "Luis",
        role: "MEMBER",
        createdAt: new Date("2026-10-02T09:00:00.000Z"),
      },
    ],
    babies: [
      {
        name: "Lucía",
        birthDate: new Date("2026-08-26T22:00:00.000Z"), // 2026-08-27 in Europe/Madrid
        sex: "FEMALE",
        feedings: [
          {
            type: "BOTTLE",
            startedAt: new Date("2026-10-10T10:00:00.000Z"),
            endedAt: null,
            amountMl: 120,
            bottleContent: "FORMULA",
            notes: "Con hambre",
            createdById: IDS.owner,
            updatedById: IDS.former,
            createdAt: new Date("2026-10-10T10:00:00.000Z"),
            updatedAt: new Date("2026-10-10T10:05:00.000Z"),
          },
        ],
        diaperChanges: [
          {
            occurredAt: new Date("2026-10-10T11:00:00.000Z"),
            type: "MIXED",
            stoolColor: "YELLOW",
            stoolConsistency: "SOFT",
            notes: null,
            createdById: IDS.partner,
            updatedById: null,
            createdAt: new Date("2026-10-10T11:00:00.000Z"),
            updatedAt: new Date("2026-10-10T11:00:00.000Z"),
          },
        ],
        sleepSessions: [
          {
            startedAt: new Date("2026-10-10T12:00:00.000Z"),
            endedAt: new Date("2026-10-10T13:30:00.000Z"),
            notes: null,
            createdById: IDS.owner,
            updatedById: null,
            createdAt: new Date("2026-10-10T12:00:00.000Z"),
            updatedAt: new Date("2026-10-10T13:30:00.000Z"),
          },
        ],
        growthMeasurements: [
          {
            measuredAt: new Date("2026-10-09T09:00:00.000Z"),
            weightGrams: 5100,
            lengthMm: 570,
            headCircumferenceMm: 380,
            createdById: IDS.owner,
            updatedById: null,
            createdAt: new Date("2026-10-09T09:00:00.000Z"),
            updatedAt: new Date("2026-10-09T09:00:00.000Z"),
          },
        ],
        healthRecords: [
          {
            kind: "VACCINE",
            name: "Rotavirus",
            doseAmount: null,
            doseUnit: null,
            doseNumber: 1,
            administeredAt: new Date("2026-10-08T09:30:00.000Z"),
            reaction: null,
            notes: "Bien tolerada",
            createdById: IDS.partner,
            updatedById: null,
            createdAt: new Date("2026-10-08T09:30:00.000Z"),
            updatedAt: new Date("2026-10-08T09:30:00.000Z"),
          },
        ],
      },
    ],
  },
  consents: [
    {
      policyVersion: "2026-12-30",
      acceptedAt: new Date("2026-12-30T15:00:00.000Z"),
    },
  ],
};

describe("formatHouseholdExport", () => {
  it("maps family data cleanly with display names and without internal UUIDs or invites", () => {
    const exported = formatHouseholdExport(
      RAW,
      new Date("2026-12-30T16:00:00.000Z"),
      "Europe/Madrid",
    );

    expect(exported.schemaVersion).toBe(1);
    expect(exported.exportedAt).toBe("2026-12-30T16:00:00.000Z");
    expect(exported.household.name).toBe("Familia de Ana");
    expect(exported.household.members).toEqual([
      {
        displayName: "Ana",
        role: "OWNER",
        joinedAt: "2026-10-01T08:00:00.000Z",
      },
      {
        displayName: "Luis",
        role: "MEMBER",
        joinedAt: "2026-10-02T09:00:00.000Z",
      },
    ]);
    expect(exported.babies[0]?.birthDate).toBe("2026-08-27");
    expect(exported.babies[0]?.feedings[0]).toMatchObject({
      type: "BOTTLE",
      amountMl: 120,
      createdBy: "Ana",
      // Former member's id is never exposed; resolves to null.
      updatedBy: null,
    });
    expect(exported.consents).toEqual([
      {
        policyVersion: "2026-12-30",
        acceptedAt: "2026-12-30T15:00:00.000Z",
      },
    ]);

    const serialized = JSON.stringify(exported);
    for (const id of Object.values(IDS)) {
      expect(serialized).not.toContain(id);
    }
    expect(serialized).not.toContain("invite");
    expect(serialized).not.toContain("codeHash");
  });
});
