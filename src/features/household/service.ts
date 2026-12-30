import "server-only";

export { generateInviteCode, hashInviteCode } from "@/lib/invite-code-crypto";

/** ADR-043: short exposure that still covers "I'll send it, enter it tonight". */
export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
/** ADR-043: the two parents. Caregivers with limited access are in the backlog. */
export const MAX_HOUSEHOLD_MEMBERS = 2;

export function getInviteExpiry(now: Date): Date {
  return new Date(now.getTime() + INVITE_TTL_MS);
}
