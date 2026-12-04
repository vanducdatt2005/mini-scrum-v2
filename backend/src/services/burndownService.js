const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Chuyển đổi mốc thời gian bất kỳ sang chuỗi ngày YYYY-MM-DD theo múi giờ Asia/Ho_Chi_Minh (UTC+7).
 * @param {Date|string|number} dateInput
 * @returns {string|null}
 */
function toVNDateString(dateInput) {
  if (!dateInput) return null;
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const vn = new Date(d.getTime() + VN_OFFSET_MS);
  const year = vn.getUTCFullYear();
  const month = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vn.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Cộng thêm số ngày vào chuỗi YYYY-MM-DD.
 * @param {string} dateStr
 * @param {number} days
 * @returns {string}
 */
function addDaysToDateString(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Tạo danh sách các ngày YYYY-MM-DD từ startStr đến endStr (gồm cả hai đầu).
 * @param {string} startStr
 * @param {string} endStr
 * @returns {string[]}
 */
function buildDateRange(startStr, endStr) {
  const dates = [];
  let current = startStr;
  while (current <= endStr) {
    dates.push(current);
    current = addDaysToDateString(current, 1);
  }
  return dates;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function formatLabel(dateStr) {
  const [, month, day] = dateStr.split('-');
  return `${day}/${month}`;
}

/**
 * Hàm thuần tính toán dữ liệu Burndown Chart của Sprint theo đơn vị giờ (h) và múi giờ Asia/Ho_Chi_Minh (UTC+7).
 *
 * @param {object} params
 * @param {object} params.sprint - Thông tin Sprint ({ startDate, endDate, status })
 * @param {Array<object>} [params.tasks=[]] - Danh sách Task thuộc các Story của Sprint
 * @param {Array<object>|null} [params.workLogs=null] - Danh sách WorkLog (nếu null sẽ lấy từ task.workLogs)
 * @param {Date|string|number} [params.now=new Date()] - Thời điểm hiện tại để xác định ngày tương lai
 * @returns {{ unit: string, total: number, tasksWithoutEstimate: number, points: Array<{date: string, label: string, ideal: number, actual: number|null}>, message?: string }}
 */
function computeBurndown({ sprint, tasks = [], workLogs = null, now = new Date() }) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];

  let totalRaw = 0;
  let tasksWithoutEstimate = 0;
  const taskIdSet = new Set();

  for (const task of safeTasks) {
    if (task && task.id) {
      taskIdSet.add(task.id);
    }
    const est = task ? task.estimateHours : null;
    if (est === null || est === undefined || est === '' || Number.isNaN(Number(est))) {
      tasksWithoutEstimate += 1;
    } else {
      totalRaw += Math.max(0, Number(est));
    }
  }

  const total = round2(totalRaw);

  if (!sprint || !sprint.startDate || !sprint.endDate) {
    return {
      unit: 'h',
      total,
      tasksWithoutEstimate,
      points: [],
      message: 'Sprint chưa có ngày bắt đầu hoặc ngày kết thúc.'
    };
  }

  const startStr = toVNDateString(sprint.startDate);
  const endStr = toVNDateString(sprint.endDate);

  if (!startStr || !endStr || endStr < startStr) {
    return {
      unit: 'h',
      total,
      tasksWithoutEstimate,
      points: [],
      message: 'Khoảng thời gian của Sprint không hợp lệ.'
    };
  }

  if (total === 0) {
    return {
      unit: 'h',
      total: 0,
      tasksWithoutEstimate,
      points: [],
      message: 'Tổng công việc ước lượng của Sprint bằng 0 giờ. Vui lòng ước lượng giờ cho các Task để xem biểu đồ Burndown.'
    };
  }

  const dates = buildDateRange(startStr, endStr);
  const totalDays = dates.length;
  const allLogs = Array.isArray(workLogs)
    ? workLogs
    : safeTasks.flatMap((t) => (Array.isArray(t?.workLogs) ? t.workLogs : []));

  const hoursByDate = new Map();
  for (const log of allLogs) {
    if (!log) continue;
    if (taskIdSet.size > 0 && log.taskId && !taskIdSet.has(log.taskId)) {
      continue;
    }
    const hours = Number(log.hours);
    if (!Number.isFinite(hours) || hours <= 0) continue;

    const logDateStr = toVNDateString(log.loggedAt);
    if (!logDateStr) continue;

    // Log work sau ngày kết thúc Sprint thì bỏ qua
    if (logDateStr > endStr) continue;

    // Log work trước ngày bắt đầu Sprint tính vào ngày đầu tiên
    const bucketDate = logDateStr < startStr ? startStr : logDateStr;
    hoursByDate.set(bucketDate, (hoursByDate.get(bucketDate) || 0) + hours);
  }

  const todayStr = toVNDateString(now);
  const isCompleted = sprint.status === 'COMPLETED';

  let cumulativeLogged = 0;
  const points = dates.map((date, idx) => {
    const idealRaw = totalDays === 1 ? total : total * (1 - idx / (totalDays - 1));
    const ideal = round2(idealRaw);

    cumulativeLogged += hoursByDate.get(date) || 0;

    const isFuture = !isCompleted && todayStr && date > todayStr;
    const actual = isFuture ? null : Math.max(0, round2(total - cumulativeLogged));

    return {
      date,
      label: formatLabel(date),
      ideal,
      actual
    };
  });

  return {
    unit: 'h',
    total,
    tasksWithoutEstimate,
    points
  };
}

module.exports = {
  computeBurndown,
  toVNDateString
};

