import { describe, expect, it } from "vitest";

import { resolveIntegrationEnv } from "@/test/integration-env";

const LOOPBACK_URL =
  "postgresql://postgres:postgres@127.0.0.1:6543/postgres?pgbouncer=true";
const REMOTE_URL =
  "postgresql://prisma.abcdefghijklmnopqrst:secret@aws-1-eu-west-3.pooler.supabase.com:6543/postgres?pgbouncer=true";

describe("resolveIntegrationEnv", () => {
  it("returns an empty object when DATABASE_URL is unset", () => {
    expect(resolveIntegrationEnv({})).toEqual({});
  });

  it("points a loopback DATABASE_URL at baby_tracker_test without a project ref", () => {
    expect(resolveIntegrationEnv({ DATABASE_URL: LOOPBACK_URL })).toEqual({
      DATABASE_URL:
        "postgresql://postgres:postgres@127.0.0.1:6543/baby_tracker_test?pgbouncer=true",
      NODE_ENV: "test",
    });
  });

  it("accepts a remote DATABASE_URL when SEED_DEV_PROJECT_REF matches", () => {
    expect(
      resolveIntegrationEnv({
        DATABASE_URL: REMOTE_URL,
        SEED_DEV_PROJECT_REF: "abcdefghijklmnopqrst",
      }),
    ).toEqual({
      DATABASE_URL:
        "postgresql://prisma.abcdefghijklmnopqrst:secret@aws-1-eu-west-3.pooler.supabase.com:6543/baby_tracker_test?pgbouncer=true",
      NODE_ENV: "test",
    });
  });

  it("refuses a remote DATABASE_URL without SEED_DEV_PROJECT_REF", () => {
    expect(() => resolveIntegrationEnv({ DATABASE_URL: REMOTE_URL })).toThrow(
      /SEED_DEV_PROJECT_REF/,
    );
  });

  it("refuses a remote DATABASE_URL belonging to another project", () => {
    expect(() =>
      resolveIntegrationEnv({
        DATABASE_URL: REMOTE_URL,
        SEED_DEV_PROJECT_REF: "zzzzzzzzzzzzzzzzzzzz",
      }),
    ).toThrow(/not the dev Supabase project/);
  });
});
