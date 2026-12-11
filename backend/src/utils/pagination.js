/**
 * Reusable Pagination & Deterministic Sorting Helpers (AC1, AC2)
 * - Chuẩn hóa query params: page (min 1, default 1), limit (min 1, max 100, default 20)
 * - Đảm bảo Deterministic Sorting: luôn có tiêu chí phụ duy nhất theo `id`
 * - Chuẩn Response Format: { items: [...], meta: { page, limit, totalItems, totalPages, hasNextPage, hasPreviousPage } }
 */

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Parse và chuẩn hóa `page`, `limit` từ req.query
 * @param {Object} query - req.query
 * @param {Object} options - { defaultLimit?: number, maxLimit?: number }
 * @returns {{ page: number, limit: number, skip: number, take: number }}
 */
function parsePaginationParams(query = {}, options = {}) {
  const defaultLimit = Number.isInteger(options.defaultLimit) && options.defaultLimit > 0
    ? Math.min(options.defaultLimit, MAX_LIMIT)
    : DEFAULT_LIMIT;
  const maxLimit = Number.isInteger(options.maxLimit) && options.maxLimit > 0
    ? Math.min(options.maxLimit, MAX_LIMIT)
    : MAX_LIMIT;

  const rawPage = parseInt(query.page, 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : DEFAULT_PAGE;

  const rawLimit = parseInt(query.limit, 10);
  let limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? rawLimit : defaultLimit;
  if (limit > maxLimit) {
    limit = maxLimit;
  }

  const skip = (page - 1) * limit;
  const take = limit;

  return { page, limit, skip, take };
}

/**
 * Tạo object metadata chuẩn cho Pagination
 */
function buildPaginationMeta(totalItems, page, limit) {
  const safeTotal = Math.max(0, Number(totalItems) || 0);
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / limit);

  return {
    page,
    limit,
    totalItems: safeTotal,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0
  };
}

/**
 * Đóng gói response phân trang chuẩn { items, meta }
 */
function buildPaginatedResponse(items = [], totalItems = 0, page = DEFAULT_PAGE, limit = DEFAULT_LIMIT) {
  return {
    items,
    meta: buildPaginationMeta(totalItems, page, limit)
  };
}

/**
 * Đảm bảo Deterministic Sorting (AC2):
 * Luôn bổ sung `{ id: idDirection }` vào cuối mảng `orderBy` nếu chưa có `id`
 * để tránh trùng hoặc sót bản ghi khi chuyển trang liên tiếp.
 */
function withDeterministicSort(primaryOrderBy = [], idDirection = 'desc') {
  const list = Array.isArray(primaryOrderBy)
    ? [...primaryOrderBy]
    : primaryOrderBy
      ? [primaryOrderBy]
      : [];

  const hasIdSort = list.some(
    clause => clause && typeof clause === 'object' && Object.prototype.hasOwnProperty.call(clause, 'id')
  );

  if (!hasIdSort) {
    list.push({ id: idDirection === 'asc' ? 'asc' : 'desc' });
  }

  return list;
}

module.exports = {
  DEFAULT_PAGE,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  parsePaginationParams,
  buildPaginationMeta,
  buildPaginatedResponse,
  withDeterministicSort
};
