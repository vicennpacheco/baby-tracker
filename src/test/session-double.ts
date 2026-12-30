import { PRIVACY_POLICY_VERSION } from "@/features/auth/privacy-version";
import {
  getMemberByUserId,
  hasPrivacyConsent,
  type Member,
} from "@/features/auth/queries";
import type { RequireMemberOptions } from "@/features/auth/session";

/**
 * Session double for Server Action integration tests:
 *
 *   vi.mock("@/features/auth/session", () => import("@/test/session-double"));
 *
 * Set `session.userId` before calling an action. The membership is read from
 * the real database, so authorization is exercised for real.
 */
export const session: { userId: string } = { userId: "" };

export async function getSessionUserId(): Promise<string | null> {
  return session.userId || null;
}

export async function requireUserId(): Promise<string> {
  if (!session.userId) throw new Error("REDIRECT:/login");
  return session.userId;
}

export async function hasCurrentPrivacyConsent(
  userId: string,
): Promise<boolean> {
  return hasPrivacyConsent(userId, PRIVACY_POLICY_VERSION);
}

export async function requireMember(
  _options?: RequireMemberOptions,
): Promise<Member> {
  // Read before the first await: concurrent tests switch `session.userId`
  // between calls.
  const userId = session.userId;
  const member = await getMemberByUserId(userId);
  if (!member) throw new Error("REDIRECT:/join");
  return member;
}
