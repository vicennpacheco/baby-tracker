"use server";

import type { AuthError } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  requestEmailOtpSchema,
  verifyEmailOtpSchema,
} from "@/features/auth/schemas";
import {
  claimSignupInvite,
  releaseBetaInviteUse,
  type SignupInviteClaim,
} from "@/features/auth/signup-gate";
import {
  actionError,
  type ActionResult,
  handleActionError,
  ok,
  UNEXPECTED_MESSAGE,
  validationError,
} from "@/lib/action-result";
import { getClientIp } from "@/lib/client-ip";
import { checkRateLimits, RATE_LIMIT_RULES } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Supabase Auth error codes we expect during the OTP flow.
const RATE_LIMIT_CODES = new Set([
  "over_email_send_rate_limit",
  "over_request_rate_limit",
]);
const INVALID_OTP_CODES = new Set(["otp_expired", "invalid_credentials"]);
const SIGNUP_DISABLED_CODES = new Set(["otp_disabled", "signup_disabled"]);

const COOLDOWN_MESSAGE =
  "Ya te enviamos un código hace poco. Espera un minuto y pide otro.";
const TOO_MANY_ATTEMPTS_MESSAGE =
  "Demasiados intentos. Espera unos minutos y vuelve a probar.";
const INVALID_INVITE_MESSAGE =
  "Ese código de invitación no vale o ha caducado.";

function isRateLimited(error: AuthError): boolean {
  return error.status === 429 || RATE_LIMIT_CODES.has(error.code ?? "");
}

function isSignupDisabled(error: AuthError): boolean {
  return SIGNUP_DISABLED_CODES.has(error.code ?? "");
}

export async function requestEmailOtp(input: unknown): Promise<ActionResult> {
  const parsed = requestEmailOtpSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  const { email, inviteCode } = parsed.data;
  const clientIp = await getClientIp();

  // Check IP before email so one abusive IP cannot exhaust someone else's
  // email quota (decision 098). Fail closed if the counter errors.
  const windowLimit = await checkRateLimits([
    { rule: RATE_LIMIT_RULES.otpRequestIp, value: clientIp },
    { rule: RATE_LIMIT_RULES.otpRequestEmail, value: email },
  ]);
  if (windowLimit.status === "limited") {
    return actionError("CONFLICT", TOO_MANY_ATTEMPTS_MESSAGE);
  }
  if (windowLimit.status === "error") {
    return actionError("UNEXPECTED", UNEXPECTED_MESSAGE);
  }

  let claim: SignupInviteClaim | null = null;
  const releaseIfBeta = async (): Promise<void> => {
    if (claim?.kind === "beta") {
      await releaseBetaInviteUse(claim.inviteId).catch(() => undefined);
    }
  };

  try {
    if (inviteCode) {
      // Validated before touching Auth so invalid codes never reveal whether
      // the email already has an account (decision 097).
      claim = await claimSignupInvite(inviteCode);
      if (!claim) {
        return actionError("VALIDATION", INVALID_INVITE_MESSAGE, {
          inviteCode: [INVALID_INVITE_MESSAGE],
        });
      }
    }

    // 60 s per-email cooldown applied identically for existing and unknown
    // emails so Supabase's own cooldown cannot be used as an oracle.
    const cooldown = await checkRateLimits([
      { rule: RATE_LIMIT_RULES.otpRequestEmailCooldown, value: email },
    ]);
    if (cooldown.status === "limited") {
      await releaseIfBeta();
      return actionError("CONFLICT", COOLDOWN_MESSAGE);
    }
    if (cooldown.status === "error") {
      await releaseIfBeta();
      return actionError("UNEXPECTED", UNEXPECTED_MESSAGE);
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: claim !== null },
    });

    if (error && claim === null && isSignupDisabled(error)) {
      // Same response as when a code is sent: never reveal whether an email
      // already has an account (decision 097).
      return ok();
    }
    if (error) {
      await releaseIfBeta();
      if (isRateLimited(error)) {
        return actionError("CONFLICT", COOLDOWN_MESSAGE);
      }
      return handleActionError("requestEmailOtp", error);
    }
    return ok();
  } catch (error) {
    await releaseIfBeta();
    return handleActionError("requestEmailOtp", error);
  }
}

export async function verifyEmailOtp(input: unknown): Promise<ActionResult> {
  const parsed = verifyEmailOtpSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  const clientIp = await getClientIp();
  const limit = await checkRateLimits([
    { rule: RATE_LIMIT_RULES.otpVerifyIp, value: clientIp },
    { rule: RATE_LIMIT_RULES.otpVerifyEmail, value: parsed.data.email },
  ]);
  if (limit.status === "limited") {
    return actionError("CONFLICT", TOO_MANY_ATTEMPTS_MESSAGE);
  }
  if (limit.status === "error") {
    return actionError("UNEXPECTED", UNEXPECTED_MESSAGE);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({
      email: parsed.data.email,
      token: parsed.data.token,
      type: "email",
    });
    if (
      error &&
      (INVALID_OTP_CODES.has(error.code ?? "") || error.status === 403)
    ) {
      return actionError("VALIDATION", "Ese código no vale o ha caducado.", {
        token: [
          "Ese código no vale o ha caducado. Revisa el email o pide uno nuevo.",
        ],
      });
    }
    if (error && isRateLimited(error)) {
      return actionError(
        "CONFLICT",
        "Demasiados intentos. Espera un minuto y vuelve a probar.",
      );
    }
    if (error) return handleActionError("verifyEmailOtp", error);
  } catch (error) {
    return handleActionError("verifyEmailOtp", error);
  }

  // Outside try/catch: redirect() works by throwing.
  redirect("/");
}

async function clearLocalSession(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
): Promise<void> {
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // The network failure is already logged above; cookie cleanup below
    // guarantees /login will not loop back to "/".
  } finally {
    const cookieStore = await cookies();
    for (const { name } of cookieStore.getAll()) {
      if (name.startsWith("sb-") && name.includes("-auth-token")) {
        cookieStore.delete(name);
      }
    }
  }
}

// Always redirects; typed like the other actions so clients can call it
// through callAction, which turns a dropped connection into a toast.
export async function signOut(): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  let failed = false;
  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      failed = true;
      handleActionError("signOut", error);
    }
  } catch (error) {
    failed = true;
    handleActionError("signOut", error);
  }
  if (failed) {
    await clearLocalSession(supabase);
  }
  redirect("/login");
}
