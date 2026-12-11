-- SCRUM-85: Add indexes for Task filtering and search queries

CREATE INDEX IF NOT EXISTS "Task_storyId_createdAt_idx"
  ON "Task"("storyId", "createdAt");

CREATE INDEX IF NOT EXISTS "Task_assigneeId_status_updatedAt_idx"
  ON "Task"("assigneeId", "status", "updatedAt" DESC);

CREATE INDEX IF NOT EXISTS "Task_updatedAt_idx"
  ON "Task"("updatedAt" DESC);
