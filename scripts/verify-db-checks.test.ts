import { describe, expect, it } from "vitest";

import {
  checkDatabase,
  type DatabaseSnapshot,
  resolveVerifySsl,
} from "./verify-db-checks";

const HEALTHY: DatabaseSnapshot = {
  migrationFolders: ["20261007220542_init", "20261008115554_invite_code_hash"],
  appliedMigrations: [
    { name: "20261007220542_init", finished: true, rolledBack: false },
    {
      name: "20261008115554_invite_code_hash",
      finished: true,
      rolledBack: false,
    },
  ],
  publicTables: ["households", "feedings"],
  tablesWithoutRls: [],
  publicPolicies: [
    {
      table: "households",
      name: "Members can read their household",
      cmd: "SELECT",
      roles: ["authenticated"],
    },
    {
      table: "feedings",
      name: "Members can read feedings",
      cmd: "SELECT",
      roles: ["authenticated"],
    },
  ],
  recordTablesWithoutBroadcast: [],
  publishedAppTables: [],
  realtimeAvailable: true,
  realtimeMessagesRls: true,
  realtimePolicies: [
    {
      name: "Household members receive their changes",
      cmd: "SELECT",
      roles: ["authenticated"],
    },
  ],
  realtimePartition: "today",
  tenantRoleBypassesRls: false,
};

function statusOf(snapshot: DatabaseSnapshot, name: string): string {
  const result = checkDatabase(snapshot).find((check) => check.name === name);
  if (!result) throw new Error(`No check named ${name}`);
  return result.status;
}

describe("checkDatabase", () => {
  it("passes a healthy database", () => {
    expect(
      checkDatabase(HEALTHY).every((check) => check.status === "pass"),
    ).toBe(true);
  });

  it("fails when a migration folder was never applied", () => {
    expect(
      statusOf(
        {
          ...HEALTHY,
          migrationFolders: [...HEALTHY.migrationFolders, "20261101000000_x"],
        },
        "migrations",
      ),
    ).toBe("fail");
  });

  it("fails when the database has a migration with no folder", () => {
    expect(
      statusOf(
        { ...HEALTHY, migrationFolders: ["20261007220542_init"] },
        "migrations",
      ),
    ).toBe("fail");
  });

  it("fails on an unfinished or rolled back migration", () => {
    const [first, second] = HEALTHY.appliedMigrations;
    if (!first || !second) throw new Error("fixture");
    expect(
      statusOf(
        {
          ...HEALTHY,
          appliedMigrations: [first, { ...second, finished: false }],
        },
        "migrations",
      ),
    ).toBe("fail");
    expect(
      statusOf(
        {
          ...HEALTHY,
          appliedMigrations: [first, { ...second, rolledBack: true }],
        },
        "migrations",
      ),
    ).toBe("fail");
  });

  it("accepts a server-only table only while it has no policies", () => {
    const publicTables = [...HEALTHY.publicTables, "privacy_consents"];
    expect(statusOf({ ...HEALTHY, publicTables }, "public-policies")).toBe(
      "pass",
    );
    expect(
      statusOf(
        {
          ...HEALTHY,
          publicTables,
          publicPolicies: [
            ...HEALTHY.publicPolicies,
            {
              table: "privacy_consents",
              name: "Anyone signed in can read consents",
              cmd: "SELECT",
              roles: ["authenticated"],
            },
          ],
        },
        "public-policies",
      ),
    ).toBe("fail");
  });

  it("fails on any other table without policies", () => {
    expect(
      statusOf(
        { ...HEALTHY, publicTables: [...HEALTHY.publicTables, "new_table"] },
        "public-policies",
      ),
    ).toBe("fail");
  });

  it("names the tables without RLS", () => {
    const result = checkDatabase({
      ...HEALTHY,
      tablesWithoutRls: ["feedings"],
    }).find((check) => check.name === "rls");
    expect(result?.status).toBe("fail");
    expect(result?.detail).toContain("feedings");
  });

  it("fails when a record table has no broadcast trigger", () => {
    expect(
      statusOf(
        { ...HEALTHY, recordTablesWithoutBroadcast: ["sleep_sessions"] },
        "broadcast-triggers",
      ),
    ).toBe("fail");
  });

  it("fails when an app table is published to supabase_realtime", () => {
    expect(
      statusOf(
        { ...HEALTHY, publishedAppTables: ["diaper_changes"] },
        "realtime-publication",
      ),
    ).toBe("fail");
  });

  it("warns, without failing, when only yesterday's partition exists", () => {
    expect(
      statusOf(
        { ...HEALTHY, realtimePartition: "yesterday" },
        "realtime-partitions",
      ),
    ).toBe("warn");
  });

  it("fails without a recent realtime.messages partition", () => {
    expect(
      statusOf(
        { ...HEALTHY, realtimePartition: "none" },
        "realtime-partitions",
      ),
    ).toBe("fail");
  });

  it("skips the realtime checks on plain PostgreSQL", () => {
    const plain = {
      ...HEALTHY,
      realtimeAvailable: false,
      realtimeMessagesRls: false,
      realtimePolicies: [],
      realtimePartition: "none" as const,
    };
    expect(statusOf(plain, "realtime-publication")).toBe("skipped");
    expect(statusOf(plain, "realtime-policies")).toBe("skipped");
    expect(statusOf(plain, "realtime-partitions")).toBe("skipped");
  });

  it("fails when a public table has no RLS policy", () => {
    const result = checkDatabase({
      ...HEALTHY,
      publicPolicies: HEALTHY.publicPolicies.filter(
        (p) => p.table !== "feedings",
      ),
    }).find((check) => check.name === "public-policies");
    expect(result?.status).toBe("fail");
    expect(result?.detail).toContain("feedings");
  });

  it("fails when a public policy grants access to anon, public or writes to authenticated", () => {
    expect(
      statusOf(
        {
          ...HEALTHY,
          publicPolicies: [
            ...HEALTHY.publicPolicies,
            {
              table: "feedings",
              name: "Bad anon policy",
              cmd: "SELECT",
              roles: ["anon"],
            },
          ],
        },
        "public-policies",
      ),
    ).toBe("fail");

    expect(
      statusOf(
        {
          ...HEALTHY,
          publicPolicies: [
            ...HEALTHY.publicPolicies,
            {
              table: "feedings",
              name: "Bad write policy",
              cmd: "INSERT",
              roles: ["authenticated"],
            },
          ],
        },
        "public-policies",
      ),
    ).toBe("fail");
  });

  it("allows K2 write policies scoped to app_tenant", () => {
    expect(
      statusOf(
        {
          ...HEALTHY,
          publicPolicies: [
            ...HEALTHY.publicPolicies,
            {
              table: "feedings",
              name: "tenant_insert",
              cmd: "INSERT",
              roles: ["app_tenant"],
            },
          ],
        },
        "public-policies",
      ),
    ).toBe("pass");
  });

  it("fails when realtime.messages lacks RLS, the household SELECT policy, or has a write policy", () => {
    expect(
      statusOf({ ...HEALTHY, realtimeMessagesRls: false }, "realtime-policies"),
    ).toBe("fail");

    expect(
      statusOf({ ...HEALTHY, realtimePolicies: [] }, "realtime-policies"),
    ).toBe("fail");

    expect(
      statusOf(
        {
          ...HEALTHY,
          realtimePolicies: [
            ...HEALTHY.realtimePolicies,
            {
              name: "Clients can send",
              cmd: "INSERT",
              roles: ["authenticated"],
            },
          ],
        },
        "realtime-policies",
      ),
    ).toBe("fail");

    expect(
      statusOf(
        {
          ...HEALTHY,
          realtimePolicies: [
            ...HEALTHY.realtimePolicies,
            { name: "Public read", cmd: "SELECT", roles: ["anon"] },
          ],
        },
        "realtime-policies",
      ),
    ).toBe("fail");
  });

  it("fails when app_tenant bypasses RLS and skips it before K2", () => {
    expect(
      statusOf({ ...HEALTHY, tenantRoleBypassesRls: true }, "tenant-role"),
    ).toBe("fail");
    expect(
      statusOf({ ...HEALTHY, tenantRoleBypassesRls: null }, "tenant-role"),
    ).toBe("skipped");
  });
});

describe("resolveVerifySsl", () => {
  const REMOTE =
    "postgresql://prisma.abcdefghijklmnopqrst:secret@aws-1-eu-west-3.pooler.supabase.com:5432/postgres";
  const LOOPBACK = "postgresql://postgres:postgres@127.0.0.1:5432/postgres";
  const CA = "-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----";

  it("verifies certificates whenever DATABASE_CA_CERT is provided", () => {
    expect(resolveVerifySsl(REMOTE, CA)).toEqual({
      ca: CA,
      rejectUnauthorized: true,
    });
  });

  it("allows loopback connections without DATABASE_CA_CERT", () => {
    expect(resolveVerifySsl(LOOPBACK, undefined)).toEqual({
      rejectUnauthorized: false,
    });
    expect(resolveVerifySsl(LOOPBACK, "")).toEqual({
      rejectUnauthorized: false,
    });
  });

  it("refuses remote hosts without DATABASE_CA_CERT", () => {
    expect(() => resolveVerifySsl(REMOTE, undefined)).toThrow(
      /DATABASE_CA_CERT/,
    );
    expect(() => resolveVerifySsl(REMOTE, "   ")).toThrow(/DATABASE_CA_CERT/);
  });
});
