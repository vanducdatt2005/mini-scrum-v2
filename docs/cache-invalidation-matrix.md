# Cache Invalidation Matrix (SCRUM-84)

| Key | Nguồn ghi (file:route/hàm) | Đã invalidate? | Ghi chú |
|---|---|---|---|
| `ms:v1:p:<projectId>:settings` | `src/index.js: PATCH /api/project/:id` | Có (cần sửa thứ tự) | Đang gọi `invalidate` sau `res.json`, cần chuyển lên trước `res.json` |
| `ms:v1:p:<projectId>:settings` | `src/index.js: PATCH /api/projects/:projectId/settings` | Có | Invalidate `settings` trước `res.json` |
| `ms:v1:p:<projectId>:settings` | `src/index.js: DELETE /api/project/:projectId` | Có | `invalidateProject(projectId)` sau `$transaction` |
| `ms:v1:p:<projectId>:settings` | `src/routes/projectRoutes.js: PATCH /:id` | Chưa | Router chưa mount trong `index.js`, vẫn bổ sung `settings` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/index.js: POST /api/userstory` | Có | Invalidate `sprints`, `boardState`, `velocitySprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/index.js: DELETE /api/userstory/:id` | Có | Invalidate `sprints`, `boardState`, `velocitySprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/index.js: PATCH /api/userstory/reorder` | Có | Invalidate sau `$transaction` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/index.js: PATCH /api/userstory/:id` | Có | Invalidate `sprints`, `boardState`, `velocitySprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: PATCH /api/userstory/:id/assign` | Có | Invalidate `sprints`, `boardState` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: POST /api/userstory/:id/comments` | Có | Invalidate `sprints`, `boardState` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/index.js: POST /api/project/:projectId/sprints` | Có | Invalidate `sprints`, `boardState`, `velocitySprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/index.js: PATCH /api/sprint/:id` | Có | Bao gồm Start / Complete Sprint và `updateMany` story |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/index.js: DELETE /api/project/:projectId` | Có | `invalidateProject(projectId)` sau `$transaction` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/index.js: POST /api/poker-room/:id/finalize` | Có | Chốt `storyPoints`, invalidate 3 key |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: POST /api/tasks` | Có | Invalidate `sprints`, `boardState` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: PATCH /api/tasks/:id` | Có | Invalidate `sprints`, `boardState` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: PATCH /api/tasks/:id/assign` | Có | Cả nhánh có `version` và không `version` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: DELETE /api/tasks/:id` | Có | Invalidate `sprints`, `boardState` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: POST /api/tasks/:taskId/worklogs` | Có | Cập nhật `totalHours` trong `boardState`/`sprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/routes/userstoryRoutes.js: POST /api/user-stories` | Có | Invalidate `sprints`, `boardState`, `velocitySprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/routes/userstoryRoutes.js: PATCH /api/user-stories/:id` | Có | Invalidate `sprints`, `boardState`, `velocitySprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/routes/userstoryRoutes.js: DELETE /api/user-stories/:id` | Có | Invalidate `sprints`, `boardState`, `velocitySprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/sprintSummaryRoutes.js: PATCH /api/user-stories/:id/hours` | Có | Cập nhật `hoursSpent` của story |
| `ms:v1:p:<projectId>:board-state`, `:sprints`, `:velocity-sprints` | `src/routes/retroRoutes.js: POST /api/retros/:retroId/notes/:noteId/convert` | Chưa | SCRUM-77: tạo `UserStory` trong `$transaction` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: PATCH /api/user/profile` | Chưa | Đổi `fullName`/`avatar` User: cần invalidate mọi project user tham gia |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/index.js: DELETE /api/project/:projectId/members/:userId` | Chưa | Xóa thành viên đồng thời unassign `userStory` và `task` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/sprintCeremonyRoutes.js: PUT /:sprintId/review` | Chưa | Cập nhật `sprint.goal` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/sprintCeremonyRoutes.js: POST /:sprintId/review/items` | Chưa | Cập nhật `sprint.goal` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/sprintCeremonyRoutes.js: DELETE /:sprintId/review/items/:itemId` | Chưa | Cập nhật `sprint.goal` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/sprintCeremonyRoutes.js: POST /:sprintId/retrospective/items` | Chưa | Cập nhật `sprint.goal` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/sprintCeremonyRoutes.js: DELETE /:sprintId/retrospective/items/:itemId` | Chưa | Cập nhật `sprint.goal` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/commentRoutes.js: POST /api/userstory/:storyId/comments` | Chưa | `comments` id được select trong `board-state` & `sprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/commentRoutes.js: DELETE /api/comments/:id` | Chưa | Khi comment thuộc `userStoryId`, ảnh hưởng `comments` count |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/attachmentRoutes.js: POST /api/attachments/upload` | Chưa | Khi gắn vào `userStoryId`, ảnh hưởng `attachments` trong `board-state`/`sprints` |
| `ms:v1:p:<projectId>:board-state`, `:sprints` | `src/routes/attachmentRoutes.js: DELETE /api/attachments/:id` | Chưa | Khi thuộc `userStoryId`, ảnh hưởng `attachments` trong `board-state`/`sprints` |
| *(Không ảnh hưởng 4 key)* | `ProjectMember` add/role/onboarding (`index.js`, `onboardingRoutes.js`, `pokerLeaderboardRoutes.js`) | N/A | 4 key cache không chứa `ProjectMember`; auth check chạy trước cache |

