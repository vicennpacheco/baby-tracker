import { assertNever } from "../src/lib/assert-never";
import { isLoopbackUrl } from "./database-url";

/**
 * The post-migration checks of CLAUDE.md rule 0.2 as a pure function over a
 * snapshot of the database, so they are testable without one. The SQL that
 * builds the snapshot lives in verify-db.ts.
 */

export const EXPECTED_REALTIME_POLICY =
  "Household members receive their changes";

export type AppliedMigration = {
  name: string;
  finished: boolean;
  rolledBack: boolean;
};

export type TablePolicy = {
  table: string;
  name: string;
  cmd: string;
  roles: string[];
};

export type RealtimePolicy = {
  name: string;
  cmd: string;
  roles: string[];
};

export type DatabaseSnapshot = {
  /** Folder names under prisma/migrations. */
  migrationFolders: string[];
  /** Rows of public._prisma_migrations. */
  appliedMigrations: AppliedMigration[];
  /** App tables in `public` (excluding _prisma_migrations). */
  publicTables: string[];
  /** Tables of `public` with RLS disabled. */
  tablesWithoutRls: string[];
  /** Rows of pg_policies for `public`. */
  publicPolicies: TablePolicy[];
  /** Household tables missing the broadcast_household_change trigger. */
  recordTablesWithoutBroadcast: string[];
  /** Tables of `public` in the supabase_realtime publication (decision 066). */
  publishedAppTables: string[];
  /** False on plain PostgreSQL (CI), where Supabase Realtime does not exist. */
  realtimeAvailable: boolean;
  /** Whether RLS is enabled on realtime.messages. */
  realtimeMessagesRls: boolean;
  /** Rows of pg_policies for realtime.messages. */
  realtimePolicies: RealtimePolicy[];
  /**
   * realtime.send silently drops messages without today's partition, which
   * Realtime creates when the day's first client connects (decision 066).
   */
  realtimePartition: "today" | "yesterday" | "none";
  /** null until the app_tenant role exists (phase K2, decision 078). */
  tenantRoleBypassesRls: boolean | null;
};

export type CheckResult = {
  name: string;
  /** "warn" is reported but does not fail the run. */
  status: "pass" | "warn" | "fail" | "skipped";
  detail?: string;
};

export type VerifySslConfig =
  { ca: string; rejectUnauthorized: true } | { rejectUnauthorized: false };

/**
 * TLS verification for `verify-db`: remote hosts must verify the certificate
 * chain with DATABASE_CA_CERT; only loopback hosts (CI's ephemeral Postgres
 * with a snakeoil cert) may skip it (decision 093).
 */
export function resolveVerifySsl(
  connectionString: string,
  caCert: string | undefined,
): VerifySslConfig {
  const trimmed = caCert?.trim();
  if (trimmed) {
    return { ca: trimmed, rejectUnauthorized: true };
  }
  if (isLoopbackUrl(connectionString)) {
    return { rejectUnauthorized: false };
  }
  throw new Error(
    "DATABASE_CA_CERT is required to verify a remote database connection.",
  );
}

function listOrPass(
  name: string,
  offenders: string[],
  what: string,
): CheckResult {
  return offenders.length === 0
    ? { name, status: "pass" }
    : { name, status: "fail", detail: `${what}: ${offenders.join(", ")}` };
}

function checkMigrations(snapshot: DatabaseSnapshot): CheckResult {
  const applied = new Set(snapshot.appliedMigrations.map((m) => m.name));
  const folders = new Set(snapshot.migrationFolders);
  const problems = [
    ...snapshot.migrationFolders
      .filter((name) => !applied.has(name))
      .map((name) => `${name} not applied`),
    ...snapshot.appliedMigrations
      .filter((m) => !folders.has(m.name))
      .map((m) => `${m.name} has no folder`),
    ...snapshot.appliedMigrations
      .filter((m) => !m.finished || m.rolledBack)
      .map((m) => `${m.name} unfinished or rolled back`),
  ];
  return problems.length === 0
    ? { name: "migrations", status: "pass" }
    : { name: "migrations", status: "fail", detail: problems.join("; ") };
}

const DISALLOWED_PUBLIC_ROLES = new Set(["anon", "public"]);

/**
 * Tables only the server role reads and writes: RLS enabled and no policies at
 * all, so the browser can never reach them (decisions 095, 097 and 098). Listed
 * by name, so a new table without policies still fails until someone decides it
 * here.
 */
const SERVER_ONLY_TABLES = new Set([
  "privacy_consents",
  "beta_invites",
  "rate_limit_buckets",
]);

function checkPublicPolicies(snapshot: DatabaseSnapshot): CheckResult {
  const name = "public-policies";
  const tablesWithPolicies = new Set(
    snapshot.publicPolicies.map((policy) => policy.table),
  );
  const missingTables = snapshot.publicTables.filter(
    (table) => !tablesWithPolicies.has(table) && !SERVER_ONLY_TABLES.has(table),
  );
  const problems: string[] = [];

  if (missingTables.length > 0) {
    problems.push(`no policies on: ${missingTables.join(", ")}`);
  }

  for (const policy of snapshot.publicPolicies) {
    if (SERVER_ONLY_TABLES.has(policy.table)) {
      problems.push(`${policy.table} "${policy.name}" on a server-only table`);
    }
    const disallowed = policy.roles.filter((role) =>
      DISALLOWED_PUBLIC_ROLES.has(role),
    );
    if (disallowed.length > 0) {
      problems.push(
        `${policy.table} "${policy.name}" grants ${policy.cmd} to ${disallowed.join(", ")}`,
      );
    }
    // authenticated keeps SELECT only, even in K2 (decisions 014, 029 and 078).
    if (policy.roles.includes("authenticated") && policy.cmd !== "SELECT") {
      problems.push(
        `${policy.table} "${policy.name}" grants ${policy.cmd} to authenticated`,
      );
    }
  }

  return problems.length === 0
    ? { name, status: "pass" }
    : { name, status: "fail", detail: problems.join("; ") };
}

function checkRealtimePolicies(snapshot: DatabaseSnapshot): CheckResult {
  const name = "realtime-policies";
  const problems: string[] = [];

  if (!snapshot.realtimeMessagesRls) {
    problems.push("RLS disabled on realtime.messages");
  }

  const hasHouseholdSelect = snapshot.realtimePolicies.some(
    (policy) =>
      policy.name === EXPECTED_REALTIME_POLICY &&
      policy.cmd === "SELECT" &&
      policy.roles.includes("authenticated"),
  );
  if (!hasHouseholdSelect) {
    problems.push(
      `missing SELECT policy "${EXPECTED_REALTIME_POLICY}" for authenticated`,
    );
  }

  for (const policy of snapshot.realtimePolicies) {
    const disallowed = policy.roles.filter((role) =>
      DISALLOWED_PUBLIC_ROLES.has(role),
    );
    if (disallowed.length > 0) {
      problems.push(
        `"${policy.name}" grants ${policy.cmd} to ${disallowed.join(", ")}`,
      );
    }
    // Clients only listen on Broadcast channels; never allow writes (decision 066).
    if (policy.cmd !== "SELECT" && policy.roles.includes("authenticated")) {
      problems.push(`"${policy.name}" grants ${policy.cmd} to authenticated`);
    }
  }

  return problems.length === 0
    ? { name, status: "pass" }
    : { name, status: "fail", detail: problems.join("; ") };
}

function checkPartitions(
  partition: DatabaseSnapshot["realtimePartition"],
): CheckResult {
  const name = "realtime-partitions";
  switch (partition) {
    case "today":
      return { name, status: "pass" };
    case "yesterday":
      return {
        name,
        status: "warn",
        detail:
          "no partition for today yet; Realtime creates it when the first client connects",
      };
    case "none":
      return {
        name,
        status: "fail",
        detail: "realtime.messages has no partition for today or yesterday",
      };
    default:
      return assertNever(partition);
  }
}

export function checkDatabase(snapshot: DatabaseSnapshot): CheckResult[] {
  const skippedRealtime = (name: string): CheckResult => ({
    name,
    status: "skipped",
    detail: "no Supabase Realtime in this database",
  });

  return [
    checkMigrations(snapshot),
    listOrPass("rls", snapshot.tablesWithoutRls, "RLS disabled on"),
    checkPublicPolicies(snapshot),
    listOrPass(
      "broadcast-triggers",
      snapshot.recordTablesWithoutBroadcast,
      "no broadcast_household_change trigger on",
    ),
    snapshot.realtimeAvailable
      ? listOrPass(
          "realtime-publication",
          snapshot.publishedAppTables,
          "published to supabase_realtime",
        )
      : skippedRealtime("realtime-publication"),
    snapshot.realtimeAvailable
      ? checkRealtimePolicies(snapshot)
      : skippedRealtime("realtime-policies"),
    snapshot.realtimeAvailable
      ? checkPartitions(snapshot.realtimePartition)
      : skippedRealtime("realtime-partitions"),
    snapshot.tenantRoleBypassesRls === null
      ? {
          name: "tenant-role",
          status: "skipped",
          detail: "app_tenant does not exist yet",
        }
      : snapshot.tenantRoleBypassesRls
        ? {
            name: "tenant-role",
            status: "fail",
            detail: "app_tenant has BYPASSRLS",
          }
        : { name: "tenant-role", status: "pass" },
  ];
}
