import type {
  BabySex,
  BottleContent,
  DiaperType,
  DoseUnit,
  FeedingType,
  HealthRecordKind,
  HouseholdRole,
  StoolColor,
  StoolConsistency,
} from "@/generated/prisma/enums";
import { formatDateInputValue } from "@/lib/dates";

export type RawHouseholdExport = {
  household: {
    name: string;
    createdAt: Date;
    members: {
      userId: string;
      displayName: string;
      role: HouseholdRole;
      createdAt: Date;
    }[];
    babies: {
      name: string;
      birthDate: Date;
      sex: BabySex | null;
      feedings: {
        type: FeedingType;
        startedAt: Date;
        endedAt: Date | null;
        amountMl: number | null;
        bottleContent: BottleContent | null;
        notes: string | null;
        createdById: string;
        updatedById: string | null;
        createdAt: Date;
        updatedAt: Date;
      }[];
      diaperChanges: {
        occurredAt: Date;
        type: DiaperType;
        stoolColor: StoolColor | null;
        stoolConsistency: StoolConsistency | null;
        notes: string | null;
        createdById: string;
        updatedById: string | null;
        createdAt: Date;
        updatedAt: Date;
      }[];
      sleepSessions: {
        startedAt: Date;
        endedAt: Date | null;
        notes: string | null;
        createdById: string;
        updatedById: string | null;
        createdAt: Date;
        updatedAt: Date;
      }[];
      growthMeasurements: {
        measuredAt: Date;
        weightGrams: number | null;
        lengthMm: number | null;
        headCircumferenceMm: number | null;
        createdById: string;
        updatedById: string | null;
        createdAt: Date;
        updatedAt: Date;
      }[];
      healthRecords: {
        kind: HealthRecordKind;
        name: string;
        doseAmount: number | null;
        doseUnit: DoseUnit | null;
        doseNumber: number | null;
        administeredAt: Date;
        reaction: string | null;
        notes: string | null;
        createdById: string;
        updatedById: string | null;
        createdAt: Date;
        updatedAt: Date;
      }[];
    }[];
  };
  consents: {
    policyVersion: string;
    acceptedAt: Date;
  }[];
};

export type HouseholdExportPayload = {
  schemaVersion: 1;
  exportedAt: string;
  household: {
    name: string;
    createdAt: string;
    members: {
      displayName: string;
      role: HouseholdRole;
      joinedAt: string;
    }[];
  };
  babies: {
    name: string;
    birthDate: string;
    sex: BabySex | null;
    feedings: {
      type: FeedingType;
      startedAt: string;
      endedAt: string | null;
      amountMl: number | null;
      bottleContent: BottleContent | null;
      notes: string | null;
      createdBy: string | null;
      updatedBy: string | null;
      createdAt: string;
      updatedAt: string;
    }[];
    diaperChanges: {
      occurredAt: string;
      type: DiaperType;
      stoolColor: StoolColor | null;
      stoolConsistency: StoolConsistency | null;
      notes: string | null;
      createdBy: string | null;
      updatedBy: string | null;
      createdAt: string;
      updatedAt: string;
    }[];
    sleepSessions: {
      startedAt: string;
      endedAt: string | null;
      notes: string | null;
      createdBy: string | null;
      updatedBy: string | null;
      createdAt: string;
      updatedAt: string;
    }[];
    growthMeasurements: {
      measuredAt: string;
      weightGrams: number | null;
      lengthMm: number | null;
      headCircumferenceMm: number | null;
      createdBy: string | null;
      updatedBy: string | null;
      createdAt: string;
      updatedAt: string;
    }[];
    healthRecords: {
      kind: HealthRecordKind;
      name: string;
      doseAmount: number | null;
      doseUnit: DoseUnit | null;
      doseNumber: number | null;
      administeredAt: string;
      reaction: string | null;
      notes: string | null;
      createdBy: string | null;
      updatedBy: string | null;
      createdAt: string;
      updatedAt: string;
    }[];
  }[];
  consents: {
    policyVersion: string;
    acceptedAt: string;
  }[];
};

/**
 * Turns database rows for one household into a portable JSON structure
 * (decision 096): resolves authorship to current household display names only
 * and omits invites and internal UUIDs.
 */
export function formatHouseholdExport(
  raw: RawHouseholdExport,
  exportedAt: Date,
  timeZone: string,
): HouseholdExportPayload {
  const memberNames = new Map<string, string>(
    raw.household.members.map((member) => [member.userId, member.displayName]),
  );
  const authorName = (userId: string | null): string | null =>
    userId ? (memberNames.get(userId) ?? null) : null;

  return {
    schemaVersion: 1,
    exportedAt: exportedAt.toISOString(),
    household: {
      name: raw.household.name,
      createdAt: raw.household.createdAt.toISOString(),
      members: raw.household.members.map((member) => ({
        displayName: member.displayName,
        role: member.role,
        joinedAt: member.createdAt.toISOString(),
      })),
    },
    babies: raw.household.babies.map((baby) => ({
      name: baby.name,
      birthDate: formatDateInputValue(baby.birthDate, timeZone),
      sex: baby.sex,
      feedings: baby.feedings.map((row) => ({
        type: row.type,
        startedAt: row.startedAt.toISOString(),
        endedAt: row.endedAt ? row.endedAt.toISOString() : null,
        amountMl: row.amountMl,
        bottleContent: row.bottleContent,
        notes: row.notes,
        createdBy: authorName(row.createdById),
        updatedBy: authorName(row.updatedById),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      diaperChanges: baby.diaperChanges.map((row) => ({
        occurredAt: row.occurredAt.toISOString(),
        type: row.type,
        stoolColor: row.stoolColor,
        stoolConsistency: row.stoolConsistency,
        notes: row.notes,
        createdBy: authorName(row.createdById),
        updatedBy: authorName(row.updatedById),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      sleepSessions: baby.sleepSessions.map((row) => ({
        startedAt: row.startedAt.toISOString(),
        endedAt: row.endedAt ? row.endedAt.toISOString() : null,
        notes: row.notes,
        createdBy: authorName(row.createdById),
        updatedBy: authorName(row.updatedById),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      growthMeasurements: baby.growthMeasurements.map((row) => ({
        measuredAt: row.measuredAt.toISOString(),
        weightGrams: row.weightGrams,
        lengthMm: row.lengthMm,
        headCircumferenceMm: row.headCircumferenceMm,
        createdBy: authorName(row.createdById),
        updatedBy: authorName(row.updatedById),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      healthRecords: baby.healthRecords.map((row) => ({
        kind: row.kind,
        name: row.name,
        doseAmount: row.doseAmount,
        doseUnit: row.doseUnit,
        doseNumber: row.doseNumber,
        administeredAt: row.administeredAt.toISOString(),
        reaction: row.reaction,
        notes: row.notes,
        createdBy: authorName(row.createdById),
        updatedBy: authorName(row.updatedById),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
    })),
    consents: raw.consents.map((consent) => ({
      policyVersion: consent.policyVersion,
      acceptedAt: consent.acceptedAt.toISOString(),
    })),
  };
}
