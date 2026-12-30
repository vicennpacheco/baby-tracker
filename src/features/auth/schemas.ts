import { z } from "zod";

import { normalizeInviteCode } from "@/lib/invite-code";

// Must match Supabase → Authentication → Sign In / Providers → Email OTP length.
export const OTP_LENGTH = 8;

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z.email({ error: "Escribe un email válido, como nombre@ejemplo.com." }),
  );

const optionalInviteCode = z
  .string()
  .transform((raw, ctx) => {
    if (raw.trim() === "") return undefined;
    const code = normalizeInviteCode(raw);
    if (!code) {
      ctx.addIssue({
        code: "custom",
        message: "El código tiene 10 letras y números, como ABCDE-FGHJK.",
      });
      return z.NEVER;
    }
    return code;
  })
  .optional();

export const requestEmailOtpSchema = z.object({
  email: emailField,
  inviteCode: optionalInviteCode,
});

export type RequestEmailOtpInput = z.infer<typeof requestEmailOtpSchema>;

export const verifyEmailOtpSchema = z.object({
  email: emailField,
  token: z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), {
      error: `El código tiene ${OTP_LENGTH} dígitos.`,
    }),
});

export type VerifyEmailOtpInput = z.infer<typeof verifyEmailOtpSchema>;
