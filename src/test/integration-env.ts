import { existsSync } from "node:fs";

// Relative import: vitest.config.ts evaluates this file before the `@/` alias
// exists.
import {
  assertSafeTestTarget,
  TEST_DATABASE,
  withDatabase,
} from "../../scripts/database-url.ts";

/**
 * Pure helper for the integration project env: refuses any remote DATABASE_URL
 * that does not match SEED_DEV_PROJECT_REF before pointing at baby_tracker_test
 * (decision 093).
 */
export function resolveIntegrationEnv(
  sourceEnv: Record<string, string | undefined>,
): Record<string, string> {
  const databaseUrl = sourceEnv.DATABASE_URL;
  if (!databaseUrl) return {};
  assertSafeTestTarget(databaseUrl, sourceEnv.SEED_DEV_PROJECT_REF);
  return {
    DATABASE_URL: withDatabase(databaseUrl, TEST_DATABASE),
    NODE_ENV: "test",
  };
}

/**
 * Env for the integration project: the app's own DATABASE_URL (transaction
 * pooler, 6543) pointed at baby_tracker_test, so src/lib/db.ts runs unchanged.
 */
export function integrationEnv(): Record<string, string> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  return resolveIntegrationEnv(process.env);
}
