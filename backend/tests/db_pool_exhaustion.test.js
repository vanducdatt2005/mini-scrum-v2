const test = require('node:test');
const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const {
  buildPooledDatabaseUrl,
  getPoolConfig,
  DEFAULT_CONNECTION_LIMIT,
  DEFAULT_POOL_TIMEOUT,
} = require('../src/config/prisma');
const { errorHandler } = require('../src/utils/errorHandler');

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    headersSent: false,
    set(key, value) {
      this.headers[key] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('buildPooledDatabaseUrl: thêm connection_limit & pool_timeout và không ghi đè tham số có sẵn', () => {
  const baseUrl = 'postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require';
  const result = new URL(buildPooledDatabaseUrl(baseUrl, { connectionLimit: 5, poolTimeout: 10 }));

  assert.equal(result.searchParams.get('sslmode'), 'require');
  assert.equal(result.searchParams.get('connection_limit'), '5');
  assert.equal(result.searchParams.get('pool_timeout'), '10');

  const presetUrl =
    'postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require&connection_limit=2&pool_timeout=3';
  const preserved = new URL(buildPooledDatabaseUrl(presetUrl, { connectionLimit: 5, poolTimeout: 10 }));

  assert.equal(preserved.searchParams.get('connection_limit'), '2');
  assert.equal(preserved.searchParams.get('pool_timeout'), '3');

  const defaults = getPoolConfig({});
  assert.deepEqual(defaults, {
    connectionLimit: DEFAULT_CONNECTION_LIMIT,
    poolTimeout: DEFAULT_POOL_TIMEOUT,
  });
});

test('errorHandler: map P2024, P1001, P1002 sang HTTP 503 + Retry-After: 5', () => {
  for (const code of ['P2024', 'P1001', 'P1002']) {
    const req = { method: 'GET', originalUrl: '/api/tasks' };
    const res = createMockRes();
    let nextCalled = false;

    errorHandler({ code, message: 'internal detail' }, req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers['Retry-After'], '5');
    assert.equal(typeof res.body?.error, 'string');
    assert.ok(res.body.error.length > 0);
    assert.equal(res.body.stack, undefined);
  }
});

test('db_pool_exhaustion: mô phỏng cạn pool trên DATABASE_URL_PERF và phục hồi', async (t) => {
  const perfUrl = process.env.DATABASE_URL_PERF;
  if (!perfUrl) {
    t.skip('Bỏ qua test cạn pool: thiếu DATABASE_URL_PERF (chỉ chạy trên nhánh Neon riêng, không chạy trên DB dùng chung)');
    return;
  }

  const perfUrlObj = new URL(perfUrl);
  perfUrlObj.searchParams.set('connection_limit', '2');
  perfUrlObj.searchParams.set('pool_timeout', '2');
  const pooledPerfUrl = perfUrlObj.toString();

  const testPrisma = new PrismaClient({
    datasources: { db: { url: pooledPerfUrl } },
  });

  try {
    const queries = Array.from({ length: 6 }, async () => {
      const start = performance.now();
      try {
        await testPrisma.$queryRawUnsafe('SELECT pg_sleep(3)');
        return { ok: true, durationMs: Math.round(performance.now() - start) };
      } catch (err) {
        return {
          ok: false,
          err,
          durationMs: Math.round(performance.now() - start),
        };
      }
    });

    const results = await Promise.all(queries);
    const p2024Results = results.filter((r) => !r.ok && r.err?.code === 'P2024');

    if (p2024Results.length === 0) {
      results.forEach((r, idx) => {
        if (!r.ok) {
          const safeMsg = String(r.err?.message || '')
            .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_URL]')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 120);
          console.error(
            `[PoolExhaustionTest] Query #${idx + 1} failed (${r.durationMs}ms): code=${r.err?.code || 'NONE'} msg="${safeMsg}"`
          );
        } else {
          console.error(`[PoolExhaustionTest] Query #${idx + 1} succeeded (${r.durationMs}ms)`);
        }
      });
    }

    assert.ok(p2024Results.length >= 1, 'Kỳ vọng có ít nhất 1 truy vấn lỗi P2024');
    const firstP2024 = p2024Results[0];
    assert.ok(
      firstP2024.durationMs >= 1500 && firstP2024.durationMs <= 5000,
      `Kỳ vọng lỗi P2024 trong khoảng 2-3 giây (đo được ${firstP2024.durationMs}ms)`
    );
    console.log(`[PoolExhaustionTest] P2024 response time: ${firstP2024.durationMs}ms`);

    // Kiểm tra errorHandler map P2024 -> 503 + Retry-After
    const res = createMockRes();
    errorHandler(firstP2024.err, { method: 'GET', originalUrl: '/api/perf-check' }, res, () => {});
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers['Retry-After'], '5');

    // Chứng minh hệ thống phục hồi sau khi các truy vấn kết thúc
    const recovery = await testPrisma.$queryRawUnsafe('SELECT 1 AS ok');
    assert.ok(Array.isArray(recovery) && recovery.length === 1);
  } finally {
    await testPrisma.$disconnect();
  }
});
