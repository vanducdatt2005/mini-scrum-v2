-- AlterTable: ProjectMember nickname & project_avatar (US40 AC2)
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "nickname" TEXT;
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "project_avatar" TEXT;

-- AlterTable: PokerRoom sprint_id, median_points, final_points, closed_at (US40 AC1)
ALTER TABLE "PokerRoom" ADD COLUMN IF NOT EXISTS "sprint_id" TEXT;
ALTER TABLE "PokerRoom" ADD COLUMN IF NOT EXISTS "median_points" DOUBLE PRECISION;
ALTER TABLE "PokerRoom" ADD COLUMN IF NOT EXISTS "final_points" INTEGER;
ALTER TABLE "PokerRoom" ADD COLUMN IF NOT EXISTS "closed_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "PokerRoom_sprint_id_idx" ON "PokerRoom"("sprint_id");

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PokerRoom_sprint_id_fkey'
  ) THEN
    ALTER TABLE "PokerRoom" ADD CONSTRAINT "PokerRoom_sprint_id_fkey"
      FOREIGN KEY ("sprint_id") REFERENCES "Sprint"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateTable: poker_votes (US40 AC1)
CREATE TABLE IF NOT EXISTS "poker_votes" (
    "id" TEXT NOT NULL,
    "room_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "vote_value" TEXT NOT NULL,
    "numeric_val" DOUBLE PRECISION,
    "hit_median" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "poker_votes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "poker_votes_room_id_user_id_key" ON "poker_votes"("room_id", "user_id");
CREATE INDEX IF NOT EXISTS "poker_votes_room_id_idx" ON "poker_votes"("room_id");
CREATE INDEX IF NOT EXISTS "poker_votes_user_id_idx" ON "poker_votes"("user_id");

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'poker_votes_room_id_fkey'
  ) THEN
    ALTER TABLE "poker_votes" ADD CONSTRAINT "poker_votes_room_id_fkey"
      FOREIGN KEY ("room_id") REFERENCES "PokerRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'poker_votes_user_id_fkey'
  ) THEN
    ALTER TABLE "poker_votes" ADD CONSTRAINT "poker_votes_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
