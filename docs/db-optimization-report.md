# Báo cáo Tối ưu Truy vấn Cơ sở dữ liệu (SCRUM-85)

## 1. Điều kiện đo (AC1 & AC2)

- **Môi trường / Nhánh DB:** Nhánh Neon riêng (`perf-seed`, database `neondb`), kết nối qua biến môi trường `DATABASE_URL_PERF` (tách biệt hoàn toàn với `DATABASE_URL` chính).
- **Dữ liệu seed cố định (`backend/scripts/perfSeed.js`, seed PRNG `20261211`):**
  - 5 `User` (`perf_user_1` .. `perf_user_5`)
  - 1 `Project` (`[PERF-SEED] Benchmark Project`)
  - 1 `Sprint` (`[PERF-SEED] Sprint 1`, `status = ACTIVE`)
  - 400 `UserStory` (300 thuộc Sprint 1, 100 ở Backlog `sprintId = null`)
  - 10.000 `Task` phân bố trên 400 `UserStory`
  - 20.000 `WorkLog` phân bố trên 10.000 `Task`
  - Đã chạy `ANALYZE` trên các bảng trước khi đo.
- **Phương pháp đo (`backend/scripts/perfMeasure.js`):**
  - Mỗi truy vấn chạy `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` qua `$queryRawUnsafe`.
  - Lặp **5 lần**, bỏ lần đầu (warmup), lấy **trung vị (median)** của 4 lần đo còn lại (`Execution Time` tính bằng ms).
  - Kiểm tra tính đúng đắn dữ liệu: so sánh `count` và SHA-256 `orderedIdHash` của danh sách `id` trả về giữa trước và sau khi thêm index.

## 2. Các truy vấn đã chọn (từ code thực tế)

1. **`Q1_board_stories_by_project_sprint`** (`GET /api/project/:projectId/board-state` — `backend/src/index.js:1258-1283`):
   - `WHERE "projectId" = $1 AND "sprintId" = $2 ORDER BY "backlogOrder" ASC, title ASC`
2. **`Q2_tasks_by_story_ordered`** (`GET /api/userstory/:storyId/tasks` & `include.tasks` — `backend/src/index.js:1221, 1264, 2885-2889`):
   - `WHERE "storyId" = $1 ORDER BY "createdAt" ASC`
3. **`Q3_tasks_by_assignee_status`** (Lọc Task theo người được giao & trạng thái):
   - `WHERE "assigneeId" = $1 AND status = $2 ORDER BY "updatedAt" DESC LIMIT 50`
4. **`Q4_search_tasks_in_project`** (`GET /api/project/:projectId/search-tasks` — `backend/src/index.js:1879-1891`):
   - `INNER JOIN "UserStory" us ON us.id = t."storyId" WHERE us."projectId" = $1 AND t.title LIKE $2 ORDER BY t."updatedAt" DESC LIMIT 5`
5. **`Q5_worklogs_by_task_ordered`** (`GET /api/tasks/:taskId/worklogs` — `backend/src/index.js:2986-2992`):
   - `WHERE "taskId" = $1 ORDER BY "loggedAt" DESC`
6. **`Q6_burndown_hours_by_sprint`** (`GET /api/analytics/:projectId/sprint/:sprintId/burndown?mode=hours` — `backend/src/index.js:1529-1542`):
   - `UserStory` theo `sprintId` JOIN `Task` LEFT JOIN `WorkLog`, `GROUP BY t.id, t."estimateHours" ORDER BY t.id ASC`

## 3. Kết quả đo Trước / Sau

| Truy vấn | Scan trước | ms trước | Scan sau | ms sau | % cải thiện | Parity (count & hash) |
| --- | --- | ---: | --- | ---: | ---: | --- |
| `Q1_board_stories_by_project_sprint` | `Seq Scan on UserStory` | 0.172 | `Seq Scan on UserStory` | 0.172 | 0.0% | Khớp (300) |
| `Q2_tasks_by_story_ordered` | `Seq Scan on Task` | 0.752 | `Bitmap Heap Scan on Task -> Bitmap Index Scan (Task_storyId_createdAt_idx)` | 0.092 | **+87.8%** | Khớp (20) |
| `Q3_tasks_by_assignee_status` | `Seq Scan on Task` | 0.925 | `Index Scan on Task (Task_assigneeId_status_updatedAt_idx)` | 0.105 | **+88.6%** | Khớp (50) |
| `Q4_search_tasks_in_project` | `Seq Scan on Task -> Seq Scan on UserStory` | 1.492 | `Index Scan on Task (Task_updatedAt_idx) -> Index Scan on UserStory (UserStory_pkey)` | 0.130 | **+91.3%** | Khớp (5) |
| `Q5_worklogs_by_task_ordered` | `Bitmap Heap Scan on WorkLog -> Bitmap Index Scan (WorkLog_taskId_idx)` | 0.073 | `Bitmap Heap Scan on WorkLog -> Bitmap Index Scan (WorkLog_taskId_idx)` | 0.087 | -19.2% (dao động nền) | Khớp (5) |
| `Q6_burndown_hours_by_sprint` | `Seq Scan on WorkLog -> Seq Scan on Task -> Seq Scan on UserStory` | 30.044 | `Seq Scan on WorkLog -> Seq Scan on Task -> Seq Scan on UserStory` | 31.839 | -6.0% (dao động nền) | Khớp (7538) |

## 4. Kết luận & Index giữ lại / loại bỏ

### Index giữ lại (cải thiện rõ rệt 87.8% – 91.3%):
- `Task`:
  - `@@index([storyId, createdAt])` (`Task_storyId_createdAt_idx`): tăng tốc truy vấn danh sách Task theo Story và tránh `Seq Scan` trên 10.000 dòng (**0.752ms → 0.092ms**).
  - `@@index([assigneeId, status, updatedAt(sort: Desc)])` (`Task_assigneeId_status_updatedAt_idx`): tăng tốc lọc Task theo người được giao + trạng thái + sắp xếp mới nhất (**0.925ms → 0.105ms**).
  - `@@index([updatedAt(sort: Desc)])` (`Task_updatedAt_idx`): hỗ trợ tìm kiếm Task theo tiêu đề + `ORDER BY updatedAt DESC LIMIT 5`, dừng sớm khi đủ 5 bản ghi (**1.492ms → 0.130ms**).

### Index đã thử nghiệm nhưng KHÔNG cải thiện và đã loại bỏ khỏi `schema.prisma` & `migration.sql`:
- `UserStory(projectId, sprintId, backlogOrder, title)` và `UserStory(sprintId)`: Với tập dữ liệu 400 Story trong 1 Project (300/400 = 75% thuộc Sprint 1), PostgreSQL planner luôn chọn `Seq Scan` vì đọc tuần tự vài trang dữ liệu nhanh hơn tra cứu index cho 75% bảng (`Q1` và `Q6` không dùng index này).
- `WorkLog(taskId, loggedAt DESC)`: Thay cho `WorkLog(taskId)` sẵn có nhưng mỗi Task chỉ có rất ít WorkLog (2–5 dòng), nên sắp xếp trong bộ nhớ đã đạt ~0.07–0.09ms; index ghép không mang lại cải thiện thực tế nên giữ nguyên `@@index([taskId])` hiện có.

### Tính toàn vẹn dữ liệu:
- Tất cả 6 truy vấn đều có `count` và `orderedIdHash` (SHA-256) **giống hệt nhau** trước và sau khi thêm index (`perf_before.json` vs `perf_after.json`).

### Dung lượng lưu trữ & Triển khai `v2-prod`:
- **Dung lượng `neondb`:** `9832 kB`
- **Chi phí lưu trữ 3 index mới trên `Task`:** `48 kB` (~0.49% dung lượng `neondb`)
- **Thời điểm áp migration lên `v2-prod`:** `2026-12-11` (`2026-12-11T09:43+07:00`)

## 5. Hướng dẫn dọn dẹp & Áp dụng migration

1. **Dọn nhánh đo hiệu năng (`perf-seed`):**
   - Vào **Neon Console** → chọn project → mục **Branches** → chọn nhánh `perf-seed` → **Delete branch** (không cần chạy script dọn dữ liệu).
   - Có thể xóa dòng `DATABASE_URL_PERF` khỏi `backend/.env` sau khi hoàn tất.
2. **Áp dụng migration lên database chính (khi deploy):**
   ```powershell
   cd backend
   npx prisma migrate deploy
   ```
   (Hoặc kiểm tra trạng thái migration trước bằng `npx prisma migrate status`).

