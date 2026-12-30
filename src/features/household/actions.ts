"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getMemberByUserId } from "@/features/auth/queries";
import {
  hasCurrentPrivacyConsent,
  requireMember,
  requireUserId,
} from "@/features/auth/session";
import { formatInviteCode } from "@/features/household/invite-code";
import { matchesBabyName } from "@/features/household/delete-confirmation";
import {
  createHouseholdSchema,
  deleteHouseholdSchema,
  joinHouseholdSchema,
  removeHouseholdMemberSchema,
  updateBabySchema,
} from "@/features/household/schemas";
import {
  generateInviteCode,
  getInviteExpiry,
  hashInviteCode,
  MAX_HOUSEHOLD_MEMBERS,
} from "@/features/household/service";
import type { Prisma } from "@/generated/prisma/client";
import {
  actionError,
  type ActionResult,
  handleActionError,
  NotFoundError,
  ok,
  readPrismaCode,
  UNEXPECTED_MESSAGE,
  validationError,
} from "@/lib/action-result";
import { getClientIp } from "@/lib/client-ip";
import { parseDateOnly } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { checkRateLimits, RATE_LIMIT_RULES } from "@/lib/rate-limit";

const INVALID_CODE_MESSAGE =
  "Ese código no vale o ha caducado. Pide uno nuevo.";
const INVALID_BETA_CODE_MESSAGE =
  "Ese código beta no vale, ha caducado o ya se ha usado.";
const FULL_HOUSEHOLD_MESSAGE = "Esta familia ya está completa.";
const CONSENT_REQUIRED_MESSAGE =
  "Antes de continuar, acepta la política de privacidad.";
const TOO_MANY_ATTEMPTS_MESSAGE =
  "Demasiados intentos. Espera unos minutos y vuelve a probar.";

/**
 * The baby's birth date as the household-local midnight (§2.5), or a field
 * error. Unreachable while the schema validates YYYY-MM-DD; kept so an
 * invalid date can never be stored.
 */
function toBirthDate(value: string): Date | ActionResult<never> {
  const birthDate = parseDateOnly(value, env.APP_TIMEZONE);
  if (birthDate) return birthDate;
  const message = "Indica la fecha de nacimiento.";
  return actionError("VALIDATION", message, { babyBirthDate: [message] });
}

/** Thrown inside the join transaction so the claimed invite rolls back too. */
class HouseholdFullError extends Error {}

/** Thrown inside createHousehold when the beta code cannot be claimed. */
class InvalidBetaCodeError extends Error {}

/**
 * Thrown inside createHousehold when a racing call by the same user created
 * the household first, rolling back any beta invite increment cleanly.
 */
class AlreadyHasHouseholdError extends Error {}

/** Serializes invite creation and redemption per household (ADR-043). */
async function lockHousehold(
  tx: Prisma.TransactionClient,
  householdId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM public.households WHERE id = ${householdId}::uuid FOR UPDATE`;
}

/**
 * Onboarding: consumes a valid beta invite atomically inside the same
 * transaction that creates the household, its OWNER and the baby (decision 097).
 * Family invite codes are never accepted here; they only work in joinHousehold.
 * Idempotent: repeating the action (even concurrently) once the user belongs
 * to a household redirects home without spending another beta invite use.
 */
export async function createHousehold(input: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const parsed = createHouseholdSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  const clientIp = await getClientIp();
  const limit = await checkRateLimits([
    { rule: RATE_LIMIT_RULES.householdCreateIp, value: clientIp },
    { rule: RATE_LIMIT_RULES.householdCreateUser, value: userId },
  ]);
  if (limit.status === "limited") {
    return actionError("CONFLICT", TOO_MANY_ATTEMPTS_MESSAGE);
  }
  if (limit.status === "error") {
    return actionError("UNEXPECTED", UNEXPECTED_MESSAGE);
  }

  const {
    householdId,
    babyId,
    inviteCode,
    displayName,
    babyName,
    babyBirthDate,
    babySex,
  } = parsed.data;
  const birthDate = toBirthDate(babyBirthDate);
  if (!(birthDate instanceof Date)) return birthDate;

  try {
    if (!(await hasCurrentPrivacyConsent(userId))) {
      return actionError("CONFLICT", CONSENT_REQUIRED_MESSAGE);
    }

    await db.$transaction(async (tx) => {
      // Fast path: a user who already belongs to a household redirects home
      // without touching beta_invites.
      const existing = await tx.householdMember.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (existing) return;

      const now = new Date();
      const [claimed] = await tx.$queryRaw<{ id: string }[]>`
        UPDATE public.beta_invites
        SET uses_count = uses_count + 1, updated_at = ${now}
        WHERE code_hash = ${hashInviteCode(inviteCode)}
          AND uses_count < max_uses
          AND expires_at > ${now}
        RETURNING id
      `;

      // Re-check after waiting on the beta_invites row lock: if a simultaneous
      // double tap by the same user won first, throw to roll back our UPDATE
      // so only one beta use is consumed, and still redirect home.
      const createdByRace = await tx.householdMember.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (createdByRace) throw new AlreadyHasHouseholdError();
      if (!claimed) throw new InvalidBetaCodeError();

      await tx.household.create({
        data: {
          id: householdId,
          name: `Familia de ${displayName}`,
          members: { create: { userId, role: "OWNER", displayName } },
          babies: {
            create: { id: babyId, name: babyName, birthDate, sex: babySex },
          },
        },
        select: { id: true },
      });
    });
  } catch (error) {
    if (!(error instanceof AlreadyHasHouseholdError)) {
      if (error instanceof InvalidBetaCodeError) {
        return actionError("VALIDATION", INVALID_BETA_CODE_MESSAGE, {
          inviteCode: [INVALID_BETA_CODE_MESSAGE],
        });
      }
      // A simultaneous double tap that raced past the lock (e.g. different beta
      // codes) hits a unique key once the winner commits; the transaction rolled
      // back our beta use, and the winner's household stands.
      const existing = await getMemberByUserId(userId).catch(() => null);
      if (!existing) return handleActionError("createHousehold", error);
    }
  }

  revalidatePath("/");
  redirect("/");
}

/**
 * New single-use invite for the caller's household, valid 24 h. The code is
 * returned once (formatted ABCDE-FGHJK) and only its hash is stored; any
 * other pending invite of the household is revoked.
 */
export async function createHouseholdInvite(): Promise<
  ActionResult<{ code: string; expiresAt: string }>
> {
  const member = await requireMember();

  try {
    const invite = await db.$transaction(async (tx) => {
      await lockHousehold(tx, member.householdId);
      const members = await tx.householdMember.count({
        where: { householdId: member.householdId },
      });
      if (members >= MAX_HOUSEHOLD_MEMBERS) return null;

      await tx.householdInvite.deleteMany({
        where: { householdId: member.householdId, usedAt: null },
      });
      const code = generateInviteCode();
      const expiresAt = getInviteExpiry(new Date());
      await tx.householdInvite.create({
        data: {
          householdId: member.householdId,
          codeHash: hashInviteCode(code),
          expiresAt,
          createdById: member.userId,
        },
        select: { id: true },
      });
      return {
        code: formatInviteCode(code),
        expiresAt: expiresAt.toISOString(),
      };
    });

    if (!invite) return actionError("CONFLICT", FULL_HOUSEHOLD_MESSAGE);
    revalidateSettings();
    return ok(invite);
  } catch (error) {
    return handleActionError("createHouseholdInvite", error);
  }
}

/**
 * Redeems an invite atomically: under the household row lock the invite is
 * claimed (only if still unused) and the member is created, or nothing is.
 * Unknown, expired and used codes get the same answer. On success it
 * redirects home.
 */
export async function joinHousehold(input: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const parsed = joinHouseholdSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  const clientIp = await getClientIp();
  const limit = await checkRateLimits([
    { rule: RATE_LIMIT_RULES.householdJoinIp, value: clientIp },
    { rule: RATE_LIMIT_RULES.householdJoinUser, value: userId },
  ]);
  if (limit.status === "limited") {
    return actionError(
      "CONFLICT",
      "Demasiados intentos. Espera unos minutos y vuelve a probar.",
    );
  }
  if (limit.status === "error") {
    return actionError("UNEXPECTED", UNEXPECTED_MESSAGE);
  }

  try {
    if (!(await hasCurrentPrivacyConsent(userId))) {
      return actionError("CONFLICT", CONSENT_REQUIRED_MESSAGE);
    }
    const isJoined = await db.$transaction(async (tx) => {
      const now = new Date();
      const invite = await tx.householdInvite.findFirst({
        where: {
          codeHash: hashInviteCode(parsed.data.code),
          usedAt: null,
          expiresAt: { gt: now },
        },
        select: { id: true, householdId: true },
      });
      if (!invite) return false;

      await lockHousehold(tx, invite.householdId);
      // Re-checked under the lock: a concurrent redemption may have won.
      const claim = await tx.householdInvite.updateMany({
        where: { id: invite.id, usedAt: null },
        data: { usedAt: now, usedById: userId },
      });
      if (claim.count === 0) return false;

      const members = await tx.householdMember.count({
        where: { householdId: invite.householdId },
      });
      if (members >= MAX_HOUSEHOLD_MEMBERS) throw new HouseholdFullError();

      await tx.householdMember.create({
        data: {
          householdId: invite.householdId,
          userId,
          role: "MEMBER",
          displayName: parsed.data.displayName,
        },
        select: { id: true },
      });
      return true;
    });

    if (!isJoined) {
      return actionError("VALIDATION", INVALID_CODE_MESSAGE, {
        code: [INVALID_CODE_MESSAGE],
      });
    }
  } catch (error) {
    if (error instanceof HouseholdFullError) {
      return actionError("CONFLICT", FULL_HOUSEHOLD_MESSAGE);
    }
    // userId is unique: the caller already belongs to a household. The
    // transaction rolled back, so the invite stays usable.
    if (readPrismaCode(error) === "P2002") {
      return actionError("CONFLICT", "Ya perteneces a una familia.");
    }
    return handleActionError("joinHousehold", error);
  }

  revalidatePath("/");
  redirect("/");
}

function revalidateSettings(): void {
  // Literal paths: /settings has no layout.tsx for a "layout" revalidation.
  revalidatePath("/settings");
  revalidatePath("/settings/invite");
}

/**
 * Settings: the OWNER removes the other member, typically someone who got
 * hold of a leaked code (README, phase 3). Under the household lock that
 * also serializes redemptions (ADR-043), the member is deleted and every
 * pending invite revoked, so the leaked code dies with them. Their records
 * stay, without a name (authorLabel finds none). Idempotent: an id that is
 * not a member here, removed already or never one, gets the same `ok`, so
 * nothing about other households leaks. Their next request lands on /join.
 */
export async function removeHouseholdMember(
  input: unknown,
): Promise<ActionResult> {
  const member = await requireMember();
  const parsed = removeHouseholdMemberSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  if (member.role !== "OWNER") {
    return actionError(
      "CONFLICT",
      "Solo quien creó la familia puede expulsar a alguien.",
    );
  }
  if (parsed.data.userId === member.userId) {
    return actionError("VALIDATION", "No puedes expulsarte a ti.");
  }

  try {
    await db.$transaction(async (tx) => {
      await lockHousehold(tx, member.householdId);
      // role MEMBER: the OWNER is never removed, whatever the id.
      await tx.householdMember.deleteMany({
        where: {
          householdId: member.householdId,
          userId: parsed.data.userId,
          role: "MEMBER",
        },
      });
      await tx.householdInvite.deleteMany({
        where: { householdId: member.householdId, usedAt: null },
      });
    });
    revalidateSettings();
    return ok();
  } catch (error) {
    return handleActionError("removeHouseholdMember", error);
  }
}

/**
 * Settings: "Anular código". Revokes the household's pending invites, for a
 * code shared by mistake. Any member may, as any member may create one.
 * Under the household lock a racing redemption either spent the code first
 * or finds it gone. Used invites stay as history.
 */
export async function revokeHouseholdInvite(): Promise<ActionResult> {
  const member = await requireMember();

  try {
    await db.$transaction(async (tx) => {
      await lockHousehold(tx, member.householdId);
      await tx.householdInvite.deleteMany({
        where: { householdId: member.householdId, usedAt: null },
      });
    });
    revalidateSettings();
    return ok();
  } catch (error) {
    return handleActionError("revokeHouseholdInvite", error);
  }
}

/**
 * Settings: either member edits the baby's name, birth date and sex. Last
 * write wins (§2.6). Scoped to the caller's household in the same
 * statement, so another household's baby is indistinguishable from a
 * missing one. "Prefiero no decirlo" (no sex) clears the stored one.
 */
export async function updateBaby(input: unknown): Promise<ActionResult> {
  const member = await requireMember();
  const parsed = updateBabySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { babyId, babyName, babyBirthDate, babySex } = parsed.data;
  const birthDate = toBirthDate(babyBirthDate);
  if (!(birthDate instanceof Date)) return birthDate;

  try {
    const { count } = await db.baby.updateMany({
      where: { id: babyId, householdId: member.householdId },
      data: { name: babyName, birthDate, sex: babySex ?? null },
    });
    if (count === 0) throw new NotFoundError();
    // "Hoy" greets the baby by name; settings shows name and age.
    revalidatePath("/");
    revalidatePath("/settings");
    return ok();
  } catch (error) {
    return handleActionError("updateBaby", error);
  }
}

/**
 * Settings: the invited parent leaves. Under the household lock their
 * membership goes; what they logged stays, without a name (decision 064).
 * The OWNER cannot leave in the MVP (no ownership transfer): their way out
 * is deleting the family. On success it redirects to /join.
 */
export async function leaveHousehold(): Promise<ActionResult> {
  const member = await requireMember({ allowWithoutConsent: true });
  if (member.role !== "MEMBER") {
    return actionError(
      "CONFLICT",
      "Quien creó la familia no puede salir: puede eliminarla desde Ajustes.",
    );
  }

  try {
    await db.$transaction(async (tx) => {
      await lockHousehold(tx, member.householdId);
      await tx.householdMember.deleteMany({
        where: {
          householdId: member.householdId,
          userId: member.userId,
          role: "MEMBER",
        },
      });
    });
  } catch (error) {
    return handleActionError("leaveHousehold", error);
  }

  revalidatePath("/settings");
  redirect("/join");
}

/**
 * Settings: the OWNER deletes the family, typing the baby's name to confirm
 * (checked here too, not only by the dialog). Under the household lock that
 * serializes redemptions (ADR-043), the household row goes and the database
 * cascades to its members, invites, babies and every record: a physical
 * delete (§2.6), the right to erasure. A code redeemed meanwhile either
 * joined first and is erased with it, or finds the invite gone. On success
 * it redirects to /join.
 */
export async function deleteHousehold(input: unknown): Promise<ActionResult> {
  const member = await requireMember({ allowWithoutConsent: true });
  const parsed = deleteHouseholdSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  if (member.role !== "OWNER") {
    return actionError(
      "CONFLICT",
      "Solo quien creó la familia puede eliminarla.",
    );
  }

  try {
    const isDeleted = await db.$transaction(async (tx) => {
      await lockHousehold(tx, member.householdId);
      // The MVP's baby, the one Settings names (getPrimaryBaby).
      const baby = await tx.baby.findFirst({
        where: { householdId: member.householdId },
        orderBy: { createdAt: "asc" },
        select: { name: true },
      });
      if (!baby || !matchesBabyName(parsed.data.babyName, baby.name)) {
        return false;
      }
      await tx.household.delete({
        where: { id: member.householdId },
        select: { id: true },
      });
      return true;
    });
    if (!isDeleted) {
      const message = "El nombre no coincide.";
      return actionError("VALIDATION", message, { babyName: [message] });
    }
  } catch (error) {
    return handleActionError("deleteHousehold", error);
  }

  redirect("/join");
}
