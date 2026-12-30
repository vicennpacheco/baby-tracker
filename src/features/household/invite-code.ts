// Re-exported from @/lib/invite-code so household invites and beta signup
// codes share one Crockford Base32 definition without cross-feature imports.
export {
  formatInviteCode,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  normalizeInviteCode,
} from "@/lib/invite-code";
