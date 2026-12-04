# Quy tắc tính Sprint Burndown Chart (SCRUM-78)

Tài liệu này mô tả chi tiết công thức và các quy tắc tính toán dữ liệu biểu đồ Burndown cho Sprint trong hệ thống **Mini Scrum**.

## 1. Đơn vị & Múi giờ
- **Đơn vị tính**: Giờ (`h`).
- **Múi giờ**: `Asia/Ho_Chi_Minh` (`UTC+7`). Mọi mốc thời gian (`startDate`, `endDate`, `loggedAt`, `now`) đều được quy đổi sang ngày dương lịch (`YYYY-MM-DD`) theo múi giờ `UTC+7` trước khi tính toán.

## 2. Phạm vi Task & Tổng công việc ($W$)
- **Task của Sprint**: Bao gồm tất cả các `Task` thuộc các `UserStory` có `sprintId` bằng ID của Sprint đang xét.
- **Tổng công việc ($W$)**:
  $$W = \sum \text{estimateHours}$$
- **Task chưa có ước lượng**:
  - Nếu `Task.estimateHours` là `null`, `undefined` hoặc không hợp lệ thì được tính là `0` giờ khi cộng vào $W$.
  - Hệ thống đếm số lượng Task này vào trường `tasksWithoutEstimate` để hiển thị cảnh báo `"X Task chưa có ước lượng giờ"` trên giao diện.

## 3. Cách tính các ngày trong Sprint ($N$ ngày)
- Danh sách ngày được tính liên tục từ ngày bắt đầu (`startDate`) đến ngày kết thúc (`endDate`) theo múi giờ `Asia/Ho_Chi_Minh`, **bao gồm cả hai đầu**.
- Số ngày của Sprint là $N \ge 1$, đánh chỉ số $i = 0, 1, \dots, N - 1$.

## 4. Công thức đường Lý tưởng (Ideal) và Thực tế (Actual)

### Đường Lý tưởng (`ideal`)
Với ngày thứ $i$ ($i = 0 \dots N - 1$):
- Nếu $N > 1$:
  $$\text{ideal}_i = W \times \left(1 - \frac{i}{N - 1}\right)$$
  - Ngày đầu ($i = 0$): $\text{ideal}_0 = W$.
  - Ngày cuối ($i = N - 1$): $\text{ideal}_{N-1} = 0$.
- Nếu $N = 1$:
  - Xử lý đặc biệt để tránh chia cho `0`: $\text{ideal}_0 = W$.

### Đường Thực tế (`actual`)
Với ngày thứ $i$:
$$\text{actual}_i = \max\left(0,\; W - \text{Tổng giờ WorkLog tích lũy đến hết ngày } i\right)$$

## 5. Xử lý các trường hợp biên

### Log work ngoài khoảng Sprint
- **Trước ngày bắt đầu** (`loggedAt < startDate` theo UTC+7): Toàn bộ giờ log được **tính gộp vào ngày đầu tiên** ($i = 0$).
- **Sau ngày kết thúc** (`loggedAt > endDate` theo UTC+7): **Bỏ qua**, không tính vào biểu đồ Burndown của Sprint.

### Ngày tương lai
- Nếu Sprint **chưa kết thúc** (`status !== 'COMPLETED'`):
  - Các ngày sau ngày hôm nay (`date > today` theo `Asia/Ho_Chi_Minh`) có giá trị `actual = null` (không vẽ đường thực tế cho tương lai).
  - Các `WorkLog` có `loggedAt` sau ngày hôm nay cũng không được tính vào các ngày đã qua.
- Nếu Sprint **đã hoàn thành** (`status === 'COMPLETED'`):
  - Đường thực tế được tính đầy đủ đến hết ngày kết thúc của Sprint.

### Sprint chưa có ngày hoặc $W = 0$
- Nếu Sprint chưa thiết lập `startDate` hoặc `endDate` (hoặc `endDate < startDate`), hoặc tổng công việc ước lượng $W = 0$:
  - API trả về `points: []` kèm trường `message` giải thích rõ lý do.
  - Giao diện hiển thị thông báo rõ ràng và không vẽ biểu đồ.

## 6. API Endpoint
- `GET /api/analytics/:projectId/sprint/:sprintId/burndown`
  - Quyền truy cập: Chỉ `PO` hoặc `SM` của dự án (vai trò khác nhận HTTP `403`).
  - Mặc định `mode=hours` trả về:
    ```json
    {
      "unit": "h",
      "total": 40,
      "tasksWithoutEstimate": 0,
      "points": [
        { "date": "2026-12-01", "label": "01/12", "ideal": 40, "actual": 32 }
      ]
    }
    ```
  - Tham số `?mode=points` giữ nguyên cách tính Burndown theo Story Points trước đây.

