import { afterAll, beforeEach } from "vitest";

import { db } from "@/lib/db";

// Relative import: scripts/ lives outside the `@/` alias root.
import { assertTestDatabase } from "../../scripts/database-url";

beforeEach(async () => {
  const [row] = await db.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;
  // Last line of defense: never wipe anything but the test database.
  assertTestDatabase(row?.name);
  // Cascades to members, invites, babies and every baby record; user/system
  // tables without a household FK are truncated alongside.
  await db.$executeRaw`TRUNCATE public.households, public.privacy_consents, public.beta_invites, public.rate_limit_buckets CASCADE`;
});

afterAll(async () => {
  await db.$disconnect();
});
