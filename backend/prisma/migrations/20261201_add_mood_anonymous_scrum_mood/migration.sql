-- Add anonymous mood setting on Project & make daily_standups.mood nullable without default
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "is_mood_anonymous" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "daily_standups" ALTER COLUMN "mood" DROP DEFAULT;
