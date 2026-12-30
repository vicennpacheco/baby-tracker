-- CreateTable
CREATE TABLE "beta_invites" (
    "id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "label" TEXT,
    "max_uses" INTEGER NOT NULL DEFAULT 1,
    "uses_count" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beta_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit_buckets" (
    "key_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "window_start" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("key_hash")
);

-- CreateIndex
CREATE UNIQUE INDEX "beta_invites_code_hash_key" ON "beta_invites"("code_hash");

-- CreateIndex
CREATE INDEX "rate_limit_buckets_expires_at_idx" ON "rate_limit_buckets"("expires_at");

-- ─── Integrity & Row Level Security ──────────────────────────────────────────
-- Server-only tables (decisions 097 and 098): RLS enabled with no policies
-- and no privileges for anon or authenticated.

ALTER TABLE "beta_invites"
  ADD CONSTRAINT "beta_invites_uses_valid"
  CHECK ("max_uses" > 0 AND "uses_count" >= 0 AND "uses_count" <= "max_uses");

ALTER TABLE "rate_limit_buckets"
  ADD CONSTRAINT "rate_limit_buckets_valid"
  CHECK ("attempts" > 0 AND "expires_at" > "window_start");

ALTER TABLE "beta_invites" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rate_limit_buckets" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "beta_invites" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "rate_limit_buckets" FROM PUBLIC, anon, authenticated;
