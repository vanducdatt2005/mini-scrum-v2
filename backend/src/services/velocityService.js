/**
 * Sprint Velocity Service (Pure Calculation & Helpers)
 * Công thức chuẩn (AC1):
 * - Chỉ xét các Sprint đã hoàn thành (status = 'COMPLETED' | 'CLOSED'), sắp xếp theo endDate ASC (tối đa limit Sprint gần nhất)
 * - Committed Points = Tổng storyPoints của tất cả hạng mục hợp lệ (không bị xóa mềm) trong Sprint
 * - Completed Points (Velocity) = Tổng storyPoints của các hạng mục có status = 'DONE' (item có storyPoints null tính là 0)
 * - Average Velocity = Trung bình cộng Completed Points của các Sprint đã hoàn thành (làm tròn 1 chữ số thập phân; trả 0 nếu rỗng)
 */

const COMPLETED_STATUSES = new Set(['COMPLETED', 'CLOSED']);

function formatDateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : null;
  }
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return null;
}

function getSortableTimestamp(sprint) {
  const candidate = sprint.endDate || sprint.end_date || sprint.startDate || sprint.start_date || sprint.createdAt || sprint.created_at;
  if (!candidate) return 0;
  const ts = new Date(candidate).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

function extractItems(sprint) {
  if (Array.isArray(sprint.stories) && sprint.stories.length > 0) return sprint.stories;
  if (Array.isArray(sprint.tasks) && sprint.tasks.length > 0) return sprint.tasks;
  if (Array.isArray(sprint.items) && sprint.items.length > 0) return sprint.items;
  if (Array.isArray(sprint.stories)) return sprint.stories;
  if (Array.isArray(sprint.tasks)) return sprint.tasks;
  return [];
}

function parseStoryPoints(item) {
  const raw = item.storyPoints !== undefined ? item.storyPoints : item.story_points;
  if (raw === null || raw === undefined || raw === '') return 0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

/**
 * Hàm thuần (Pure Function) tính toán Velocity cho danh sách Sprint (AC1, DoD)
 * @param {Array} sprintsWithItems - Mảng Sprint kèm stories hoặc tasks
 * @param {Object} options - { limit: number (mặc định 10) }
 * @returns {{ unit: string, totalCompletedSprints: number, averageVelocity: number, sprints: Array }}
 */
function calculateSprintVelocity(sprintsWithItems = [], options = {}) {
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 10;

  if (!Array.isArray(sprintsWithItems) || sprintsWithItems.length === 0) {
    return {
      unit: 'Story Points',
      totalCompletedSprints: 0,
      averageVelocity: 0,
      sprints: []
    };
  }

  // 1. Chỉ lấy các Sprint đã hoàn thành (COMPLETED hoặc CLOSED)
  const completedSprints = sprintsWithItems.filter(sp =>
    sp && COMPLETED_STATUSES.has(String(sp.status || '').toUpperCase().trim())
  );

  if (completedSprints.length === 0) {
    return {
      unit: 'Story Points',
      totalCompletedSprints: 0,
      averageVelocity: 0,
      sprints: []
    };
  }

  // 2. Sắp xếp tăng dần theo thời gian kết thúc (end_date ASC) và lấy tối đa `limit` Sprint gần nhất
  const sorted = [...completedSprints].sort((a, b) => getSortableTimestamp(a) - getSortableTimestamp(b));
  const recentSprints = sorted.length > limit ? sorted.slice(sorted.length - limit) : sorted;

  // 3. Tính Committed Points & Completed Points cho từng Sprint
  const sprintMetrics = recentSprints.map(sp => {
    const rawItems = extractItems(sp);
    // Loại bỏ các item đã xóa mềm (deletedAt / deleted_at != null)
    const activeItems = rawItems.filter(item => {
      if (!item) return false;
      const deleted = item.deletedAt !== undefined ? item.deletedAt : item.deleted_at;
      return deleted === null || deleted === undefined;
    });

    let committedPoints = 0;
    let completedPoints = 0;

    for (const item of activeItems) {
      const pts = parseStoryPoints(item);
      committedPoints += pts;
      if (String(item.status || '').toUpperCase().trim() === 'DONE') {
        completedPoints += pts;
      }
    }

    const completionRate = committedPoints > 0
      ? Math.round((completedPoints / committedPoints) * 1000) / 10
      : 0;

    return {
      sprintId: sp.id || sp.sprintId,
      sprintName: sp.name || sp.sprintName || 'Sprint',
      startDate: formatDateOnly(sp.startDate || sp.start_date),
      endDate: formatDateOnly(sp.endDate || sp.end_date),
      committedPoints,
      completedPoints,
      completionRate
    };
  });

  // 4. Tính Average Velocity (tránh chia cho 0, làm tròn 1 chữ số thập phân)
  const totalCompletedPoints = sprintMetrics.reduce((sum, s) => sum + s.completedPoints, 0);
  const averageVelocity = sprintMetrics.length > 0
    ? Math.round((totalCompletedPoints / sprintMetrics.length) * 10) / 10
    : 0;

  return {
    unit: 'Story Points',
    totalCompletedSprints: completedSprints.length,
    averageVelocity,
    sprints: sprintMetrics
  };
}

module.exports = {
  calculateSprintVelocity,
  formatDateOnly
};
