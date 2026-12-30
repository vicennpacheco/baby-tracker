import "server-only";

import { db } from "@/lib/db";
import { hashInviteCode } from "@/lib/invite-code-crypto";

// Mirrors ADR-043's household cap without importing across features (§2.9).
const MAX_HOUSEHOLD_MEMBERS_FOR_SIGNUP = 2;

export type SignupInviteKind = "beta" | "household";

/**
 * Read-only validation of a normalized 10-char Crockford Base32 invite code
 * during `/login` (decision 097). Does NOT consume beta uses: real access
 * control and atomic consumption live in `createHousehold` (for beta codes)
 * and `joinHousehold` (for family codes), so requesting another OTP never
 * burns an invite.
 */
export async function validateSignupInvite(
  normalizedCode: string,
  now: Date = new Date(),
): Promise<SignupInviteKind | null> {
  const codeHash = hashInviteCode(normalizedCode);

  const [beta] = await db.$queryRaw<{ id: string }[]>`
    SELECT id
    FROM public.beta_invites
    WHERE code_hash = ${codeHash}
      AND uses_count < max_uses
      AND expires_at > ${now}
    LIMIT 1
  `;
  if (beta) return "beta";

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
    return "household";
  }

  return null;
}
