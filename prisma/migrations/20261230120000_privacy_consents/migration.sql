-- CreateTable
CREATE TABLE "privacy_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "policy_version" TEXT NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "privacy_consents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "privacy_consents_user_id_policy_version_key" ON "privacy_consents"("user_id", "policy_version");

-- ─── Integrity & Row Level Security ──────────────────────────────────────────
-- Server-only audit record (decision 095): RLS enabled with no policies and
-- no privileges for anon or authenticated. Only the server role (prisma) reads
-- and writes consent records.

ALTER TABLE "privacy_consents"
  ADD CONSTRAINT "privacy_consents_policy_version_not_blank"
  CHECK (length(btrim("policy_version")) > 0);

ALTER TABLE "privacy_consents" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "privacy_consents" FROM PUBLIC, anon, authenticated;
