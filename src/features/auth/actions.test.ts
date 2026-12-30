import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  requestEmailOtp,
  signOut,
  verifyEmailOtp,
} from "@/features/auth/actions";

// Supabase Auth, IP headers, signup gate and rate-limit store are doubled here;
// the real Postgres concurrency and isolation live in *.int.test.ts.
const {
  signInWithOtp,
  verifyOtp,
  signOutOfSupabase,
  getCookies,
  deleteCookie,
  getClientIp,
  checkRateLimits,
  claimSignupInvite,
  releaseBetaInviteUse,
} = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  signOutOfSupabase: vi.fn(),
  getCookies: vi.fn<() => { name: string; value: string }[]>(() => []),
  deleteCookie: vi.fn(),
  getClientIp: vi.fn(),
  checkRateLimits: vi.fn(),
  claimSignupInvite: vi.fn(),
  releaseBetaInviteUse: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { signInWithOtp, verifyOtp, signOut: signOutOfSupabase },
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: getCookies,
    delete: deleteCookie,
  }),
}));
vi.mock("@/lib/client-ip", () => ({ getClientIp }));
vi.mock("@/lib/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rate-limit")>();
  return { ...actual, checkRateLimits };
});
vi.mock("@/features/auth/signup-gate", () => ({
  claimSignupInvite,
  releaseBetaInviteUse,
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

const EMAIL = "ana@example.com";
const CODE = "12345678";
const INVITE_CODE = "ABCDE-FGHJK";

function authError(code: string, status: number): Record<string, unknown> {
  return { name: "AuthApiError", message: "Supabase says no", code, status };
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  getClientIp.mockResolvedValue("198.51.100.10");
  checkRateLimits.mockResolvedValue({ status: "allowed" });
  releaseBetaInviteUse.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
  signOutOfSupabase.mockReset();
  getCookies.mockReturnValue([]);
  consoleError.mockRestore();
});

describe("requestEmailOtp", () => {
  it("sends the code to an existing account without creating a new user when no invite code is given", async () => {
    signInWithOtp.mockResolvedValue({ error: null });

    await expect(
      requestEmailOtp({ email: "  Ana@Example.com " }),
    ).resolves.toEqual({
      ok: true,
      data: undefined,
    });
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: EMAIL,
      options: { shouldCreateUser: false },
    });
    expect(claimSignupInvite).not.toHaveBeenCalled();
  });

  it("answers ok() identically when Supabase rejects an unknown email (no account enumeration)", async () => {
    signInWithOtp.mockResolvedValue({
      error: authError("otp_disabled", 422),
    });

    await expect(requestEmailOtp({ email: EMAIL })).resolves.toEqual({
      ok: true,
      data: undefined,
    });
  });

  it("creates a new account when a valid beta invite code is provided", async () => {
    claimSignupInvite.mockResolvedValue({ kind: "beta", inviteId: "b1" });
    signInWithOtp.mockResolvedValue({ error: null });

    await expect(
      requestEmailOtp({ email: EMAIL, inviteCode: INVITE_CODE }),
    ).resolves.toEqual({ ok: true, data: undefined });
    expect(claimSignupInvite).toHaveBeenCalledWith("ABCDEFGHJK");
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: EMAIL,
      options: { shouldCreateUser: true },
    });
    expect(releaseBetaInviteUse).not.toHaveBeenCalled();
  });

  it("creates a new account when a valid family invite code is provided (second parent)", async () => {
    claimSignupInvite.mockResolvedValue({ kind: "household" });
    signInWithOtp.mockResolvedValue({ error: null });

    await expect(
      requestEmailOtp({ email: EMAIL, inviteCode: INVITE_CODE }),
    ).resolves.toEqual({ ok: true, data: undefined });
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: EMAIL,
      options: { shouldCreateUser: true },
    });
  });

  it("rejects an unknown, expired or exhausted invite code without touching Auth", async () => {
    claimSignupInvite.mockResolvedValue(null);

    await expect(
      requestEmailOtp({ email: EMAIL, inviteCode: INVITE_CODE }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        fieldErrors: { inviteCode: [expect.any(String)] },
      },
    });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("releases the beta invite use if Supabase Auth fails after claiming it", async () => {
    claimSignupInvite.mockResolvedValue({ kind: "beta", inviteId: "b1" });
    signInWithOtp.mockResolvedValue({
      error: authError("unexpected_failure", 500),
    });

    await expect(
      requestEmailOtp({ email: EMAIL, inviteCode: INVITE_CODE }),
    ).resolves.toMatchObject({ ok: false, error: { code: "UNEXPECTED" } });
    expect(releaseBetaInviteUse).toHaveBeenCalledWith("b1");
  });

  it("blocks when Postgres rate limit is exceeded without calling Supabase", async () => {
    checkRateLimits.mockResolvedValueOnce({
      status: "limited",
      retryAfterMs: 60_000,
    });

    await expect(requestEmailOtp({ email: EMAIL })).resolves.toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("fails closed when the rate-limit store errors without calling Supabase", async () => {
    checkRateLimits.mockResolvedValueOnce({ status: "error" });

    await expect(requestEmailOtp({ email: EMAIL })).resolves.toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("rejects a malformed email without calling Supabase", async () => {
    await expect(requestEmailOtp({ email: "ana" })).resolves.toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        fieldErrors: { email: [expect.any(String)] },
      },
    });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("asks to wait when a code was sent moments ago", async () => {
    signInWithOtp.mockResolvedValue({
      error: authError("over_email_send_rate_limit", 429),
    });

    await expect(requestEmailOtp({ email: EMAIL })).resolves.toEqual({
      ok: false,
      error: {
        code: "CONFLICT",
        message:
          "Ya te enviamos un código hace poco. Espera un minuto y pide otro.",
        fieldErrors: undefined,
      },
    });
  });

  it("hides unexpected Supabase errors and never logs the email", async () => {
    signInWithOtp.mockResolvedValue({
      error: authError("unexpected_failure", 500),
    });

    await expect(requestEmailOtp({ email: EMAIL })).resolves.toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(EMAIL);
  });
});

describe("verifyEmailOtp", () => {
  it("signs in and goes home", async () => {
    verifyOtp.mockResolvedValue({ error: null });

    await expect(verifyEmailOtp({ email: EMAIL, token: CODE })).rejects.toThrow(
      "REDIRECT:/",
    );
    expect(verifyOtp).toHaveBeenCalledWith({
      email: EMAIL,
      token: CODE,
      type: "email",
    });
  });

  it("blocks when Postgres rate limit is exceeded without calling Supabase", async () => {
    checkRateLimits.mockResolvedValueOnce({
      status: "limited",
      retryAfterMs: 60_000,
    });

    await expect(
      verifyEmailOtp({ email: EMAIL, token: CODE }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("fails closed when the rate-limit store errors without calling Supabase", async () => {
    checkRateLimits.mockResolvedValueOnce({ status: "error" });

    await expect(
      verifyEmailOtp({ email: EMAIL, token: CODE }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("marks a wrong or expired code on the code field", async () => {
    verifyOtp.mockResolvedValue({ error: authError("otp_expired", 403) });

    await expect(
      verifyEmailOtp({ email: EMAIL, token: CODE }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        fieldErrors: {
          token: [
            "Ese código no vale o ha caducado. Revisa el email o pide uno nuevo.",
          ],
        },
      },
    });
  });

  it("asks to wait after too many attempts", async () => {
    verifyOtp.mockResolvedValue({
      error: authError("over_request_rate_limit", 429),
    });

    await expect(
      verifyEmailOtp({ email: EMAIL, token: CODE }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
  });

  it("rejects a code of the wrong length without calling Supabase", async () => {
    await expect(
      verifyEmailOtp({ email: EMAIL, token: "123456" }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        fieldErrors: { token: [expect.any(String)] },
      },
    });
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

describe("signOut", () => {
  it("redirects to login directly when Supabase sign-out succeeds", async () => {
    signOutOfSupabase.mockResolvedValue({ error: null });

    await expect(signOut()).rejects.toThrow("REDIRECT:/login");
    expect(signOutOfSupabase).toHaveBeenCalledTimes(1);
    expect(signOutOfSupabase).toHaveBeenCalledWith();
    expect(deleteCookie).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("clears the local session and auth cookies before redirecting when Supabase returns an error", async () => {
    signOutOfSupabase
      .mockResolvedValueOnce({
        error: authError("unexpected_failure", 500),
      })
      .mockResolvedValueOnce({ error: null });
    getCookies.mockReturnValue([
      { name: "sb-proj-auth-token.0", value: "chunk0" },
      { name: "sb-proj-auth-token.1", value: "chunk1" },
      { name: "theme", value: "dark" },
    ]);

    await expect(signOut()).rejects.toThrow("REDIRECT:/login");
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(signOutOfSupabase).toHaveBeenNthCalledWith(1);
    expect(signOutOfSupabase).toHaveBeenNthCalledWith(2, { scope: "local" });
    expect(deleteCookie).toHaveBeenCalledWith("sb-proj-auth-token.0");
    expect(deleteCookie).toHaveBeenCalledWith("sb-proj-auth-token.1");
    expect(deleteCookie).not.toHaveBeenCalledWith("theme");
  });

  it("clears the local session and auth cookies even when network calls throw", async () => {
    signOutOfSupabase
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockRejectedValueOnce(new TypeError("fetch failed"));
    getCookies.mockReturnValue([
      { name: "sb-proj-auth-token", value: "jwt" },
      { name: "sb-proj-auth-token-code-verifier", value: "verifier" },
    ]);

    await expect(signOut()).rejects.toThrow("REDIRECT:/login");
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(signOutOfSupabase).toHaveBeenNthCalledWith(2, { scope: "local" });
    expect(deleteCookie).toHaveBeenCalledWith("sb-proj-auth-token");
    expect(deleteCookie).toHaveBeenCalledWith(
      "sb-proj-auth-token-code-verifier",
    );
  });
});
