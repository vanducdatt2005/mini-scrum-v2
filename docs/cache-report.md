# Báo cáo hiệu năng Cache Redis (Upstash) - SCRUM-83

## 1. Điều kiện đo
- Ngày đo: 2026-12-12T06:44:06.436Z
- Database đo: `DATABASE_URL_PERF` (host: `ep-quiet-breeze-aora6nd6-pooler.c-2.ap-southeast-1.aws.neon.tech`, db: `neondb`)
- Project mẫu: `cmwadrlus000014hwxqky3cb9`
- Số lần lặp: 10 lần không cache vs 10 lần có cache (đã làm nóng), lấy **trung vị (median)**
- TTL mặc định: `CACHE_TTL_SECONDS=60` giây
- Kết nối Redis: Upstash TLS (`rediss://`), `lazyConnect`, `enableOfflineQueue: false`, `commandTimeout: 800ms`, giới hạn giá trị tối đa `200KB`.

## 2. Bảng so sánh Trước / Sau

| API Endpoint | DB Queries (Trước) | DB Queries (Sau - Cache Hit) | Trung vị Trước (ms) | Trung vị Sau (ms) |
|---|---:|---:|---:|---:|
| `GET /api/projects/:projectId/settings` | 1 | 0 | 61.85 | 54.97 |
| `GET /api/project/:projectId/board-state` | 5 | 0 | 304.65 | 102.22 |
| `GET /api/project/:projectId/sprints` | 1 | 0 | 98.19 | 53.14 |
| `GET /api/projects/:projectId/reports/velocity` | 1 | 0 | 62.5 | 52.9 |

## 3. Danh sách Cache Keys & Quy tắc Vô hiệu hóa

| Key | TTL | API sử dụng | Route ghi vô hiệu hóa (`DEL`) |
|---|---:|---|---|
| `ms:v1:p:<projectId>:settings` | 60s | `GET /api/projects/:projectId/settings` | `PATCH /api/project/:id`, `PATCH /api/projects/:projectId/settings`, `DELETE /api/project/:projectId` |
| `ms:v1:p:<projectId>:board-state` | 60s | `GET /api/project/:projectId/board-state` | Sprint, UserStory, Task, WorkLog, Comment, Poker finalize, Delete project |
| `ms:v1:p:<projectId>:sprints` | 60s | `GET /api/project/:projectId/sprints` | Sprint, UserStory, Task, WorkLog, Comment, Poker finalize, Delete project |
| `ms:v1:p:<projectId>:velocity-sprints` | 60s | `GET /api/projects/:projectId/reports/velocity` | Sprint, UserStory (create/update/delete/reorder), Poker finalize, Delete project |

## 4. Lưu ý vận hành
- Upstash nằm ngoài mạng (external network qua TLS), nên mỗi lần đọc cache vẫn có độ trễ mạng (`GET` round-trip); lợi ích chính là **giảm tải Database (0 truy vấn dữ liệu khi cache hit)** và bảo vệ pool kết nối Neon.
- Kiểm tra quyền (JWT + thành viên Project) luôn chạy **trước** khi đọc cache; không cache kết quả phân quyền.
- Tiết kiệm lệnh Upstash: mỗi lần đọc tối đa 1 `GET`, mỗi lần ghi 1 `SET key value EX ttl`, vô hiệu hóa bằng 1 `DEL` nhiều key cố định (không dùng `KEYS`, `SCAN`, `PING`, `EXISTS`, `FLUSHALL`, `FLUSHDB`).
- Circuit breaker trong bộ nhớ tạm bỏ qua Redis khi lỗi liên tiếp và fallback về DB để không làm treo request.
