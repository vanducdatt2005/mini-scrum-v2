ALTER TABLE "Project"
  ADD COLUMN IF NOT EXISTS "onboarding_conventions_updated_at" TIMESTAMP(3);

ALTER TABLE "ProjectMember"
  ADD COLUMN IF NOT EXISTS "onboarding_conventions_seen_at" TIMESTAMP(3);
