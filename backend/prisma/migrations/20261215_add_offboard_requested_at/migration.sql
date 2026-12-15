ALTER TABLE "ProjectMember"
  ADD COLUMN IF NOT EXISTS "offboard_requested_at" TIMESTAMP(3);
