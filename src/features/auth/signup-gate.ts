import "server-only";

import { db } from "@/lib/db";
import { hashInviteCode } from "@/lib/invite-code-crypto";

// Mirrors ADR-043's household cap without importing across features (§2.9).
const MAX_HOUSEHOLD_MEMBERS_FOR_SIGNUP = 2;

export type SignupInviteClaim =
  { kind: "beta"; inviteId: string } | { kind: "household" };

/**
 * Verifies a normalized 10-char Crockford Base32 invite code for new-account
 * signup (decision 097):
 * - Beta codes (`beta_invites`): atomically reserves one use via UPDATE ...
 *   WHERE uses_count < max_uses AND expires_at > now RETURNING id, preventing
 *   both concurrent over-redemption and single-use enumeration oracles.
 * - Family codes (`household_invites`): accepted while unused, unexpired and
 *   the target household still has room for the second parent. Not consumed
 *   here; redemption happens later in `joinHousehold`.
 */
export async function claimSignupInvite(
  normalizedCode: string,
  now: Date = new Date(),
): Promise<SignupInviteClaim | null> {
  const codeHash = hashInviteCode(normalizedCode);

  const [beta] = await db.$queryRaw<{ id: string }[]>`
    UPDATE public.beta_invites
    SET uses_count = uses_count + 1, updated_at = ${now}
    WHERE code_hash = ${codeHash}
      AND uses_count < max_uses
      AND expires_at > ${now}
    RETURNING id
  `;
  if (beta) return { kind: "beta", inviteId: beta.id };

  const householdInvite = await db.householdInvite.findFirst({
    where: { codeHash, usedAt: null, expiresAt: { gt: now } },
    select: {
      household: { select: { _count: { select: { members: true } } } },
    },
  });
  if (
    householdInvite &&
    householdInvite.household._count.members < MAX_HOUSEHOLD_MEMBERS_FOR_SIGNUP
  ) {
    return { kind: "household" };
  }

  return null;
}

/**
 * Releases one previously claimed beta invite use when Supabase Auth fails to
 * send the OTP, so transient outages do not burn an invite code.
 */
export async function releaseBetaInviteUse(
  inviteId: string,
  now: Date = new Date(),
): Promise<void> {
  await db.$executeRaw`
    UPDATE public.beta_invites
    SET uses_count = GREATEST(uses_count - 1, 0), updated_at = ${now}
    WHERE id = ${inviteId}::uuid
  `;
}
