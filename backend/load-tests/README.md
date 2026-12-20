# Load Tests (Artillery) - SCRUM-86

Thư mục này chứa các kịch bản kiểm thử tải bằng **Artillery** (cài đặt `devDependency` riêng trong `backend/load-tests/`, không thêm thư viện vào `backend/package.json` của ứng dụng).

## Mô hình người dùng ảo (Virtual Users)

- **HTTP (`http.yml`)**: Mỗi virtual user (VU) **chỉ gửi các HTTP request tuần tự** (`POST /api/login` lấy JWT token, sau đó gọi `GET` tới `settings`, `board-state`, `sprints`, `reports/velocity` và `search-tasks?q=...` của 1 project) rồi kết thúc phiên.
- **WebSocket / Socket.IO (`ws.yml`)**: Mỗi virtual user (VU) đăng nhập lấy JWT token, **kết nối Socket.IO** (`websocket` transport với `auth.token`), emit `joinProject` để vào phòng project, rồi **chỉ giữ kết nối mở trong ~30s** (`think: 30`) trước khi ngắt kết nối (không gửi thêm message định kỳ).

## Lưu ý về Database (Không chạy vào DB chung)

Khi khởi động backend để chạy load test, **không dùng DB chung** — hãy trỏ biến môi trường `DATABASE_URL` (hoặc cấu hình chạy perf) sang `DATABASE_URL_PERF` trước khi start server.

## Cài đặt

```powershell
cd backend\load-tests
$env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1"
npm install
```

## Biến môi trường

| Biến | Mô tả | Ví dụ |
| --- | --- | --- |
| `BASE_URL` | URL gốc của backend | `http://localhost:5000` |
| `VUSERS` | Số lượng virtual users (`50` hoặc `100`) | `50` |
| `PROJECT_ID` | ID của project cần test | `...` |
| `LOGIN_EMAIL` | Email tài khoản hợp lệ trong DB perf (dùng cho `http.yml`) | `user@example.com` |
| `LOGIN_PASSWORD` | Mật khẩu của tài khoản test (dùng cho `http.yml`) | `...` |
| `AUTH_TOKEN` | JWT token dùng cho handshake Socket.IO trong `ws.yml` | `eyJhbGciOi...` |

## Lệnh chạy

### 1. Chạy kịch bản HTTP (`http.yml`)

```powershell
cd backend\load-tests
$env:BASE_URL = "http://localhost:5000"
$env:VUSERS = "50" # hoặc "100"
$env:PROJECT_ID = "<project_id>"
$env:LOGIN_EMAIL = "<email>"
$env:LOGIN_PASSWORD = "<password>"

npx artillery run http.yml
```

### 2. Chạy kịch bản Socket.IO (`ws.yml`)

```powershell
cd backend\load-tests
$env:BASE_URL = "http://localhost:5000"
$env:VUSERS = "50" # hoặc "100"
$env:PROJECT_ID = "<project_id>"
$env:AUTH_TOKEN = (Invoke-RestMethod -Method Post -Uri "$env:BASE_URL/api/login" -ContentType "application/json" -Body (@{ email = "<email>"; password = "<password>" } | ConvertTo-Json)).token

npx artillery run ws.yml
```

## Lưu kết quả ra file JSON

Dùng cờ `--output` (`-o`) của Artillery để xuất toàn bộ metrics ra JSON (và có thể tạo báo cáo HTML từ file JSON nếu cần):

```powershell
npx artillery run --output results-http-50.json http.yml
npx artillery run --output results-ws-50.json ws.yml
```

Xem báo cáo HTML từ file JSON:

```powershell
npx artillery report results-http-50.json
```

## Kết quả đo (20/12/2026)

### Điều kiện đo
- Backend và Artillery chạy cùng 1 laptop.
- Database là nhánh Neon riêng (gói free), project đo có ~2.014 Task; `connection_limit=5`; cache Redis bật; chưa phân trang.
- Mỗi mức tải chạy 1 lượt làm nóng (bỏ kết quả), nghỉ 30s rồi chạy 1 lượt chính thức.
- **HTTP**: mỗi VU tự đăng nhập và gọi tuần tự 5 API GET.
- **WebSocket**: mọi VU dùng chung 1 tài khoản / 1 `AUTH_TOKEN`, mỗi VU giữ 1 kết nối ~30s.

### Bảng HTTP

| VU | Request | Lỗi | Throughput | Median | p95 | p99 | Max |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 50 | 300 | 0 (300x200) | 25 req/s | 550,1 ms | 1556,5 ms | 1652,8 ms | 1863 ms |
| 100 | 600 | 0 (600x200) | 29 req/s | 1326,4 ms | 5711,5 ms | 6064,7 ms | 6183 ms |

### Bảng WebSocket (ack `joinProject`)

| VU | Emit | VU lỗi | Median | p95 | p99 | Max | Thời gian giữ kết nối TB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 50 | 50 | 0 | 2,2 ms | 5,8 ms | 6 ms | 6,6 ms | 30126 ms |
| 100 | 100 | 0 | 1,2 ms | 4,3 ms | 7,5 ms | 9,2 ms | 30082 ms |

### Nhận xét
Từ 50 lên 100 VU, throughput HTTP chỉ tăng từ 25 lên 29 req/s trong khi p95 tăng từ ~1,6s lên ~5,7s, cho thấy hệ thống có dấu hiệu bão hòa trong điều kiện đo này; WebSocket giữ ổn định 100 kết nối đồng thời và không phát sinh lỗi. Chưa kết luận nguyên nhân theo từng API cụ thể, phần này sẽ được đo chi tiết ở SCRUM-87.

### Lệnh chạy lại
> Lưu ý: Không ghi mật khẩu hoặc token thật vào file cấu hình/tài liệu; trước khi chạy `ws.yml`, cần đăng nhập lấy `AUTH_TOKEN` gán vào biến môi trường.

```powershell
cd backend\load-tests
$env:BASE_URL = "http://localhost:5000"
$env:PROJECT_ID = "<project_id>"
$env:LOGIN_EMAIL = "<email>"
$env:LOGIN_PASSWORD = "<password>"

# Chạy HTTP (50 hoặc 100 VU)
$env:VUSERS = "50"
npx artillery run --output results-http-50.json http.yml

# Lấy AUTH_TOKEN rồi chạy WebSocket (50 hoặc 100 VU)
$env:AUTH_TOKEN = (Invoke-RestMethod -Method Post -Uri "$env:BASE_URL/api/login" -ContentType "application/json" -Body (@{ email = $env:LOGIN_EMAIL; password = $env:LOGIN_PASSWORD } | ConvertTo-Json)).token
$env:VUSERS = "50"
npx artillery run --output results-ws-50.json ws.yml
```


