import "server-only";

import {
  formatHouseholdExport,
  type HouseholdExportPayload,
} from "@/features/privacy/export-format";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * Reads only the authorized household's data plus the requesting user's own
 * consent records (never invites, never another household, never another
 * member's consent records). Returns null if the household no longer exists.
 */
export async function getHouseholdExport(
  householdId: string,
  userId: string,
  now: Date = new Date(),
): Promise<HouseholdExportPayload | null> {
  const [household, consents] = await Promise.all([
    db.household.findUnique({
      where: { id: householdId },
      select: {
        name: true,
        createdAt: true,
        members: {
          orderBy: { createdAt: "asc" },
          select: {
            userId: true,
            displayName: true,
            role: true,
            createdAt: true,
          },
        },
        babies: {
          orderBy: { createdAt: "asc" },
          select: {
            name: true,
            birthDate: true,
            sex: true,
            feedings: {
              orderBy: { startedAt: "asc" },
              select: {
                type: true,
                startedAt: true,
                endedAt: true,
                amountMl: true,
                bottleContent: true,
                notes: true,
                createdById: true,
                updatedById: true,
                createdAt: true,
                updatedAt: true,
              },
            },
            diaperChanges: {
              orderBy: { occurredAt: "asc" },
              select: {
                occurredAt: true,
                type: true,
                stoolColor: true,
                stoolConsistency: true,
                notes: true,
                createdById: true,
                updatedById: true,
                createdAt: true,
                updatedAt: true,
              },
            },
            sleepSessions: {
              orderBy: { startedAt: "asc" },
              select: {
                startedAt: true,
                endedAt: true,
                notes: true,
                createdById: true,
                updatedById: true,
                createdAt: true,
                updatedAt: true,
              },
            },
            growthMeasurements: {
              orderBy: { measuredAt: "asc" },
              select: {
                measuredAt: true,
                weightGrams: true,
                lengthMm: true,
                headCircumferenceMm: true,
                createdById: true,
                updatedById: true,
                createdAt: true,
                updatedAt: true,
              },
            },
            healthRecords: {
              orderBy: { administeredAt: "asc" },
              select: {
                kind: true,
                name: true,
                doseAmount: true,
                doseUnit: true,
                doseNumber: true,
                administeredAt: true,
                reaction: true,
                notes: true,
                createdById: true,
                updatedById: true,
                createdAt: true,
                updatedAt: true,
              },
            },
          },
        },
      },
    }),
    db.privacyConsent.findMany({
      where: { userId },
      orderBy: { acceptedAt: "asc" },
      select: { policyVersion: true, acceptedAt: true },
    }),
  ]);

  if (!household) return null;
  return formatHouseholdExport({ household, consents }, now, env.APP_TIMEZONE);
}
