"use server";

import { captureException } from "@sentry/nextjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { PRIVACY_POLICY_VERSION } from "@/features/auth/privacy-version";
import { getMemberByUserId } from "@/features/auth/queries";
import { requireUserId } from "@/features/auth/session";
import {
  acceptPrivacyConsentSchema,
  deleteAccountSchema,
} from "@/features/privacy/schemas";
import type { Prisma } from "@/generated/prisma/client";
import {
  actionError,
  type ActionResult,
  handleActionError,
  validationError,
} from "@/lib/action-result";
import { db } from "@/lib/db";
import { sanitizeError } from "@/lib/sentry-privacy";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const OWNER_WITH_PARTNER_MESSAGE =
  "Eres responsable de la familia y la compartes con otra persona. Elimina primero la familia desde Ajustes (o expulsa al otro miembro) y después elimina tu cuenta.";
const MISSING_ADMIN_KEY_MESSAGE =
  "Ahora mismo no podemos eliminar tu cuenta automáticamente. Escríbenos desde la página de privacidad y la borraremos por ti.";
const RETRY_AUTH_DELETE_MESSAGE =
  "Tus datos en Nidly ya se han borrado, pero no pudimos eliminar tu cuenta de acceso. Vuelve a intentarlo ahora.";

class OwnerHasOtherMembersError extends Error {}

async function lockHousehold(
  tx: Prisma.TransactionClient,
  householdId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM public.households WHERE id = ${householdId}::uuid FOR UPDATE`;
}

/**
 * Records explicit consent for the current privacy policy version (decision 095).
 * Idempotent: repeating keeps the first acceptedAt timestamp. Redirects to "/"
 * for existing household members or "/join" for new accounts.
 */
export async function acceptPrivacyConsent(
  input: unknown,
): Promise<ActionResult> {
  const userId = await requireUserId();
  const parsed = acceptPrivacyConsentSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  let destination: "/" | "/join" = "/join";
  try {
    await db.privacyConsent.upsert({
      where: {
        userId_policyVersion: {
          userId,
          policyVersion: PRIVACY_POLICY_VERSION,
        },
      },
      create: {
        userId,
        policyVersion: PRIVACY_POLICY_VERSION,
        acceptedAt: new Date(),
      },
      update: {},
      select: { id: true },
    });
    const member = await getMemberByUserId(userId);
    destination = member ? "/" : "/join";
  } catch (error) {
    return handleActionError("acceptPrivacyConsent", error);
  }

  revalidatePath("/");
  redirect(destination);
}

/**
 * Permanently deletes the caller's app data and Supabase Auth account
 * (decision 096). Works without prior privacy consent so existing users can
 * delete their account instead of accepting.
 *
 * Order:
 * 1. Check that SUPABASE_SECRET_KEY is configured before mutating anything.
 * 2. In one Postgres transaction (under the household row lock):
 *    - OWNER with other members -> abort with CONFLICT (never delete the
 *      family by surprise or leave it without an owner).
 *    - Sole OWNER -> delete household (cascades to babies, invites, records).
 *    - MEMBER -> delete only their membership (records stay without name).
 *    - Delete user's privacy_consents.
 * 3. Delete the user in Supabase Auth (treating user_not_found as success).
 *    If this step fails, the user keeps their session and can retry safely:
 *    no database rows were left without an owner.
 * 4. Clear local session cookies and redirect to /login.
 */
export async function deleteAccount(input: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const parsed = deleteAccountSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  const admin = createSupabaseAdminClient();
  if (!admin) {
    console.error("[deleteAccount] SUPABASE_SECRET_KEY is not configured");
    return actionError("CONFLICT", MISSING_ADMIN_KEY_MESSAGE);
  }

  let dbDeleted = false;
  try {
    await db.$transaction(async (tx) => {
      const membership = await tx.householdMember.findUnique({
        where: { userId },
        select: { householdId: true, role: true },
      });

      if (membership) {
        await lockHousehold(tx, membership.householdId);
        // Re-read under the lock so a concurrent invite redemption or member
        // removal cannot race with the ownership check.
        const members = await tx.householdMember.findMany({
          where: { householdId: membership.householdId },
          select: { userId: true, role: true },
        });
        const caller = members.find((row) => row.userId === userId);
        if (caller?.role === "OWNER") {
          const hasOtherMembers = members.some((row) => row.userId !== userId);
          if (hasOtherMembers) throw new OwnerHasOtherMembersError();
          await tx.household.delete({
            where: { id: membership.householdId },
            select: { id: true },
          });
        } else if (caller?.role === "MEMBER") {
          await tx.householdMember.deleteMany({
            where: {
              householdId: membership.householdId,
              userId,
              role: "MEMBER",
            },
          });
        }
      }

      await tx.privacyConsent.deleteMany({ where: { userId } });
    });
    dbDeleted = true;

    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error && error.code !== "user_not_found" && error.status !== 404) {
      console.error("[deleteAccount] auth delete failed", {
        name: error.name,
        code: error.code,
        status: error.status,
      });
      captureException(sanitizeError(error, error.code), {
        tags: { action: "deleteAccount" },
      });
      return actionError("UNEXPECTED", RETRY_AUTH_DELETE_MESSAGE);
    }

    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  } catch (error) {
    if (error instanceof OwnerHasOtherMembersError) {
      return actionError("CONFLICT", OWNER_WITH_PARTNER_MESSAGE);
    }
    if (dbDeleted) {
      console.error("[deleteAccount] auth delete threw", {
        name: error instanceof Error ? error.name : typeof error,
      });
      captureException(sanitizeError(error, undefined), {
        tags: { action: "deleteAccount" },
      });
      return actionError("UNEXPECTED", RETRY_AUTH_DELETE_MESSAGE);
    }
    return handleActionError("deleteAccount", error);
  }

  redirect("/login");
}
