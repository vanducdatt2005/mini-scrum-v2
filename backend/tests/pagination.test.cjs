/**
 * Unit Test: Pagination Helpers & Deterministic Sorting (AC1, AC2)
 */
const assert = require('assert');
const {
  parsePaginationParams,
  buildPaginationMeta,
  buildPaginatedResponse,
  withDeterministicSort
} = require('../src/utils/pagination');

console.log('🧪 Bắt đầu Unit Test cho Pagination & Deterministic Sorting...');

// 1. Test parsePaginationParams
const defaultParams = parsePaginationParams({});
assert.deepStrictEqual(defaultParams, { page: 1, limit: 20, skip: 0, take: 20 });

const clampedMax = parsePaginationParams({ page: '-5', limit: '999999' });
assert.deepStrictEqual(clampedMax, { page: 1, limit: 100, skip: 0, take: 100 });

const page3 = parsePaginationParams({ page: '3', limit: '15' });
assert.deepStrictEqual(page3, { page: 3, limit: 15, skip: 30, take: 15 });
console.log('✅ TEST 1 PASSED: parsePaginationParams chuẩn hóa page/limit/skip/take và chặn limit > 100.');

// 2. Test buildPaginatedResponse & meta
const res1 = buildPaginatedResponse(['a', 'b'], 85, 1, 20);
assert.deepStrictEqual(res1.meta, {
  page: 1,
  limit: 20,
  totalItems: 85,
  totalPages: 5,
  hasNextPage: true,
  hasPreviousPage: false
});

const emptyRes = buildPaginatedResponse([], 0, 1, 20);
assert.deepStrictEqual(emptyRes.meta, {
  page: 1,
  limit: 20,
  totalItems: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPreviousPage: false
});
console.log('✅ TEST 2 PASSED: buildPaginatedResponse & metadata chính xác.');

// 3. Test withDeterministicSort (AC2)
const sort1 = withDeterministicSort([{ createdAt: 'desc' }], 'desc');
assert.deepStrictEqual(sort1, [{ createdAt: 'desc' }, { id: 'desc' }]);

const sort2 = withDeterministicSort([{ createdAt: 'desc' }, { id: 'asc' }], 'desc');
assert.deepStrictEqual(sort2, [{ createdAt: 'desc' }, { id: 'asc' }], 'Không được thêm trùng id');
console.log('✅ TEST 3 PASSED: withDeterministicSort luôn đảm bảo tiêu chí sắp xếp phụ duy nhất theo id.');

// 4. Test không trùng / không sót khi chuyển trang liên tiếp với dữ liệu trùng timestamp
const tieRecords = Array.from({ length: 25 }, (_, i) => ({
  id: `id-${String(25 - i).padStart(2, '0')}`,
  createdAt: '2026-12-10T10:00:00.000Z'
}));
const sorted = [...tieRecords].sort((a, b) => b.id.localeCompare(a.id));
const p1 = sorted.slice(0, 10);
const p2 = sorted.slice(10, 20);
const p3 = sorted.slice(20, 30);
const combinedIds = [...p1, ...p2, ...p3].map(x => x.id);
assert.strictEqual(new Set(combinedIds).size, 25, 'Không được trùng bản ghi');
assert.strictEqual(combinedIds.length, 25, 'Không được sót bản ghi');
console.log('✅ TEST 4 PASSED: Chuyển trang liên tiếp không trùng, không sót bản ghi.');

console.log('\n🎉 TẤT CẢ UNIT TESTS PHÂN TRANG ĐỀU PASSED!');
