const STORAGE_KEY = "nidly-pending-invite-code";

/**
 * Remembers the invite code entered on /login during the current browser tab
 * session so the user does not have to retype it on /join/create or /join/code.
 * Silently degrades if sessionStorage is unavailable (private mode, SSR).
 */
export function savePendingInviteCode(code: string | undefined): void {
  try {
    const trimmed = code?.trim();
    if (!trimmed) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(STORAGE_KEY, trimmed);
  } catch {
    // Storage unavailable: the user can type the code manually on /join/*.
  }
}

export function readPendingInviteCode(): string {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function clearPendingInviteCode(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore when storage is unavailable.
  }
}
