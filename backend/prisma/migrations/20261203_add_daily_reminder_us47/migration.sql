-- AlterTable: Project daily reminder settings (US47 AC1)
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "daily_reminder_time" TEXT DEFAULT '09:00';
ALTER TABLE "Project" ALTER COLUMN "daily_reminder_time" SET DEFAULT '09:00';
UPDATE "Project" SET "daily_reminder_time" = '09:00' WHERE "daily_reminder_time" IS NULL;
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "daily_reminder_enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: Notification daily reminder deduplication fields (US47 AC2)
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "reminder_date" DATE;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "reminder_key" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Notification_reminder_key_key" ON "Notification"("reminder_key");
CREATE INDEX IF NOT EXISTS "Notification_userId_type_reminder_date_idx" ON "Notification"("userId", "type", "reminder_date");
