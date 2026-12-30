/**
 * Creates one invite-only beta signup code (decision 097), stores only its
 * SHA-256 hash in public.beta_invites and prints the code ONCE to stdout:
 *
 *   npx tsx scripts/create-beta-invite.ts --uses 2 --days 7 --label "Familia 1"
 *
 * Against staging:
 *   node --env-file=.env.staging --import tsx scripts/create-beta-invite.ts --uses 2
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";

import { Client } from "pg";

import { formatInviteCode } from "../src/lib/invite-code";
import {
  generateInviteCode,
  hashInviteCode,
} from "../src/lib/invite-code-crypto";
import {
  formatCreatedInviteOutput,
  parseBetaInviteArgs,
} from "./beta-invite-cli";

const DAY_MS = 24 * 60 * 60 * 1000;

if (existsSync(".env")) process.loadEnvFile(".env");

async function main(): Promise<void> {
  const options = parseBetaInviteArgs(process.argv.slice(2));
  const connectionString = process.env.DIRECT_URL;
  if (!connectionString) {
    throw new Error("Missing DIRECT_URL (in .env or the environment)");
  }
  const caCert = process.env.DATABASE_CA_CERT;
  const client = new Client({
    connectionString,
    ssl: caCert
      ? { ca: caCert, rejectUnauthorized: true }
      : { rejectUnauthorized: false },
  });

  const rawCode = generateInviteCode();
  const codeHash = hashInviteCode(rawCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + options.expiresInDays * DAY_MS);

  await client.connect();
  try {
    await client.query(
      `INSERT INTO public.beta_invites
         (id, code_hash, label, max_uses, uses_count, expires_at, created_at, updated_at)
       VALUES ($1::uuid, $2, $3, $4, 0, $5, $6, $6)`,
      [randomUUID(), codeHash, options.label, options.maxUses, expiresAt, now],
    );
  } finally {
    await client.end();
  }

  process.stdout.write(
    formatCreatedInviteOutput({
      formattedCode: formatInviteCode(rawCode),
      maxUses: options.maxUses,
      expiresAt,
      label: options.label,
    }),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
