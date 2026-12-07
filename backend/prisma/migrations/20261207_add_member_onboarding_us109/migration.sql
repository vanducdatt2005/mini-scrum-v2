-- AlterTable: Project custom onboarding conventions (US109)
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "onboarding_conventions" TEXT;

-- AlterTable: ProjectMember onboarding tracking fields (US109 AC1, AC2, AC3)
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "onboarding_status" TEXT NOT NULL DEFAULT 'NOT_STARTED';
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "onboarding_checklist" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "onboarding_started_at" TIMESTAMP(3);
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "onboarding_dismissed_at" TIMESTAMP(3);
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "onboarding_completed_at" TIMESTAMP(3);

-- Đánh dấu các Product Owner hiện hữu đã hoàn tất onboarding khởi tạo dự án
UPDATE "ProjectMember"
SET "onboarding_status" = 'COMPLETED',
    "onboarding_completed_at" = COALESCE("onboarding_completed_at", NOW())
WHERE "role" = 'PO' AND "onboarding_status" = 'NOT_STARTED';
