import "server-only";

import { z } from "zod";

import { publicEnv } from "@/lib/public-env";

function isValidTimeZone(timeZone: string): boolean {
  return Intl.supportedValuesOf("timeZone").includes(timeZone);
}

const serverEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    // App runtime only: Supavisor transaction pooler. DIRECT_URL is deliberately
    // absent: it belongs to the Prisma CLI (prisma.config.ts), never to the app.
    DATABASE_URL: z
      .url({ protocol: /^postgres(ql)?$/ })
      .refine((url) => new URL(url).port === "6543", {
        error: "DATABASE_URL must use the transaction pooler (port 6543)",
      }),
    // Supabase root CA (PEM) from Database settings → SSL configuration.
    // Enables full certificate verification of the database connection.
    DATABASE_CA_CERT: z.string().includes("BEGIN CERTIFICATE").optional(),
    APP_TIMEZONE: z.string().default("Europe/Madrid").refine(isValidTimeZone, {
      error: "APP_TIMEZONE must be an IANA time zone, e.g. Europe/Madrid",
    }),
    // Set by Vercel. NODE_ENV cannot tell a real deployment apart, because
    // `next build` runs with NODE_ENV=production on every machine.
    VERCEL_ENV: z.enum(["development", "preview", "production"]).optional(),
    // Contact address shown on /privacy and /delete-account. Never committed
    // to the repo; required before launching to production (decision 095).
    PRIVACY_CONTACT_EMAIL: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z.email().optional(),
    ),
    // Server-only Supabase secret key used exclusively by src/lib/supabase/admin.ts
    // for self-service Auth user deletion (decision 096). Optional: when absent,
    // deleteAccount fails cleanly before touching any database row.
    SUPABASE_SECRET_KEY: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z
        .string()
        .min(1)
        .refine((value) => !value.startsWith("sb_publishable_"), {
          error:
            "SUPABASE_SECRET_KEY must be a secret key, never the publishable key",
        })
        .optional(),
    ),
    // Server-only HMAC-SHA256 secret for hashing rate-limit identifiers in
    // Postgres (decision 098). Required in production; outside production an
    // ephemeral per-process key is generated at runtime.
    RATE_LIMIT_HMAC_SECRET: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z
        .string()
        .min(32, {
          error: "RATE_LIMIT_HMAC_SECRET must be at least 32 characters long",
        })
        .optional(),
    ),
  })
  .refine((vars) => vars.VERCEL_ENV !== "production" || vars.DATABASE_CA_CERT, {
    error: "DATABASE_CA_CERT is required in the production deployment",
    path: ["DATABASE_CA_CERT"],
  })
  .refine(
    (vars) => vars.VERCEL_ENV !== "production" || vars.RATE_LIMIT_HMAC_SECRET,
    {
      error: "RATE_LIMIT_HMAC_SECRET is required in the production deployment",
      path: ["RATE_LIMIT_HMAC_SECRET"],
    },
  );

export type Env = z.infer<typeof serverEnvSchema> & typeof publicEnv;

export const env: Env = {
  ...serverEnvSchema.parse(process.env),
  ...publicEnv,
};
