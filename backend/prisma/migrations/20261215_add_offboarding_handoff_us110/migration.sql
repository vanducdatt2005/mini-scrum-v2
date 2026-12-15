ALTER TABLE "ProjectMember"
  ADD COLUMN IF NOT EXISTS "offboarded_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "offboarded_by" TEXT,
  ADD COLUMN IF NOT EXISTS "offboard_reason" TEXT;

CREATE TABLE IF NOT EXISTS "handoff_logs" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "from_user_id" TEXT NOT NULL,
  "to_user_id" TEXT NOT NULL,
  "initiated_by_id" TEXT NOT NULL,
  "item_type" TEXT NOT NULL,
  "item_id" TEXT NOT NULL,
  "item_title" TEXT NOT NULL,
  "note" TEXT,
  "handed_off_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "handoff_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "handoff_logs_project_id_handed_off_at_idx"
  ON "handoff_logs"("project_id", "handed_off_at" DESC);
CREATE INDEX IF NOT EXISTS "handoff_logs_from_user_id_idx"
  ON "handoff_logs"("from_user_id");
CREATE INDEX IF NOT EXISTS "handoff_logs_to_user_id_idx"
  ON "handoff_logs"("to_user_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'handoff_logs_project_id_fkey'
  ) THEN
    ALTER TABLE "handoff_logs"
      ADD CONSTRAINT "handoff_logs_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'handoff_logs_from_user_id_fkey'
  ) THEN
    ALTER TABLE "handoff_logs"
      ADD CONSTRAINT "handoff_logs_from_user_id_fkey"
      FOREIGN KEY ("from_user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'handoff_logs_to_user_id_fkey'
  ) THEN
    ALTER TABLE "handoff_logs"
      ADD CONSTRAINT "handoff_logs_to_user_id_fkey"
      FOREIGN KEY ("to_user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'handoff_logs_initiated_by_id_fkey'
  ) THEN
    ALTER TABLE "handoff_logs"
      ADD CONSTRAINT "handoff_logs_initiated_by_id_fkey"
      FOREIGN KEY ("initiated_by_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
