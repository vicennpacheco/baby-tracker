import { createHash, randomInt } from "node:crypto";

import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH } from "./invite-code";

/**
 * 50 bits from the OS CSPRNG (ADR-043, decision 097). `randomInt` rejects
 * biased samples, so every character is uniform; the parameter exists only for
 * deterministic tests.
 */
export function generateInviteCode(
  randomIndex: (max: number) => number = (max) => randomInt(0, max),
): string {
  return Array.from({ length: INVITE_CODE_LENGTH }, () =>
    INVITE_CODE_ALPHABET.charAt(randomIndex(INVITE_CODE_ALPHABET.length)),
  ).join("");
}

/** Only this SHA-256 hex digest is stored: a leaked table never yields a usable code. */
export function hashInviteCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}
