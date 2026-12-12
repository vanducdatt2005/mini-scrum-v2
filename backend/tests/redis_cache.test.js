const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const {
  createCacheManager,
  buildRedisOptions,
  projectCacheKeys,
  MAX_CACHE_VALUE_BYTES,
} = require('../src/cache');

function createInMemoryRedisMock(options = {}) {
  const store = new Map(); // key -> { value, expiresAt }
  const commandLog = [];
  let errorToThrow = options.errorToThrow || null;

  return {
    status: 'ready',
    commandLog,
    setError(err) {
      errorToThrow = err;
    },
    async connect() {
      if (errorToThrow) throw errorToThrow;
      this.status = 'ready';
    },
    async get(key) {
      commandLog.push(['GET', key]);
      if (errorToThrow) throw errorToThrow;
      const entry = store.get(key);
      if (!entry) return null;
      if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
        store.delete(key);
        return null;
      }
      return entry.value;
    },
    async set(key, value, mode, ttlSeconds) {
      commandLog.push(['SET', key, mode, ttlSeconds]);
      if (errorToThrow) throw errorToThrow;
      const expiresAt = mode === 'EX' && ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
      store.set(key, { value, expiresAt });
      return 'OK';
    },
    async del(...keys) {
      commandLog.push(['DEL', ...keys]);
      if (errorToThrow) throw errorToThrow;
      let count = 0;
      for (const k of keys) {
        if (store.delete(k)) count += 1;
      }
      return count;
    },
    async quit() {
      this.status = 'end';
    },
    _rawStore: store,
  };
}

function requestJson(baseUrl, path, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : {},
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            body: data ? JSON.parse(data) : null,
          });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('No-op khi thiếu REDIS_URL hoặc CACHE_ENABLED=false', async () => {
  const quietLogger = { warn: () => {}, log: () => {} };
  const noUrlCache = createCacheManager({ redisUrl: '', env: {}, logger: quietLogger });
  assert.equal(noUrlCache.isCacheEnabled(), false);

  let loaderCalls = 0;
  const v1 = await noUrlCache.getOrSet('ms:v1:p:1:sprints', 60, async () => {
    loaderCalls += 1;
    return [{ id: 's1' }];
  });
  const v2 = await noUrlCache.getOrSet('ms:v1:p:1:sprints', 60, async () => {
    loaderCalls += 1;
    return [{ id: 's1' }];
  });
  assert.equal(loaderCalls, 2);
  assert.deepEqual(v1, v2);

  const mock = createInMemoryRedisMock();
  const disabledCache = createCacheManager({
    client: mock,
    enabled: false,
    logger: quietLogger,
  });
  assert.equal(disabledCache.isCacheEnabled(), false);
  await disabledCache.getOrSet('k1', 60, async () => ({ ok: true }));
  assert.equal(mock.commandLog.length, 0);
});

test('buildRedisOptions bật tls: {} khi URL bắt đầu bằng rediss://', () => {
  const tlsOpts = buildRedisOptions('rediss://default:secret@example.upstash.io:6379');
  assert.deepEqual(tlsOpts.tls, {});
  assert.equal(tlsOpts.lazyConnect, true);
  assert.equal(tlsOpts.enableOfflineQueue, false);
  assert.equal(tlsOpts.maxRetriesPerRequest, 1);

  const plainOpts = buildRedisOptions('redis://127.0.0.1:6379');
  assert.equal(plainOpts.tls, undefined);
});

test('Cache Miss & Hit: gọi 2 lần cùng key, loader chỉ chạy 1 lần và tiết kiệm lệnh Redis', async () => {
  const mock = createInMemoryRedisMock();
  const cache = createCacheManager({ client: mock, enabled: true, logger: { warn: () => {} } });

  let loaderCalls = 0;
  const loader = async () => {
    loaderCalls += 1;
    return { items: [1, 2, 3] };
  };

  const first = await cache.getOrSet('ms:v1:p:proj1:sprints', 60, loader);
  const second = await cache.getOrSet('ms:v1:p:proj1:sprints', 60, loader);

  assert.deepEqual(first, { items: [1, 2, 3] });
  assert.deepEqual(second, { items: [1, 2, 3] });
  assert.equal(loaderCalls, 1);

  const stats = cache.getCacheStats();
  assert.equal(stats.misses, 1);
  assert.equal(stats.hits, 1);

  // Chỉ dùng GET và SET key value EX ttl (không PING, không EXISTS)
  assert.deepEqual(mock.commandLog, [
    ['GET', 'ms:v1:p:proj1:sprints'],
    ['SET', 'ms:v1:p:proj1:sprints', 'EX', 60],
    ['GET', 'ms:v1:p:proj1:sprints'],
  ]);
});

test('Hết hạn TTL (1 giây): chờ hết hạn thì loader chạy lại', async () => {
  const mock = createInMemoryRedisMock();
  const cache = createCacheManager({ client: mock, enabled: true, logger: { warn: () => {} } });

  let loaderCalls = 0;
  const loader = async () => {
    loaderCalls += 1;
    return { call: loaderCalls };
  };

  const r1 = await cache.getOrSet('ms:v1:p:proj1:ttl', 1, loader);
  assert.equal(r1.call, 1);

  await new Promise((resolve) => setTimeout(resolve, 1100));

  const r2 = await cache.getOrSet('ms:v1:p:proj1:ttl', 1, loader);
  assert.equal(r2.call, 2);
  assert.equal(loaderCalls, 2);
});

test('Vô hiệu hóa (invalidate): sau thao tác ghi đọc lại ra dữ liệu mới', async () => {
  const mock = createInMemoryRedisMock();
  const cache = createCacheManager({ client: mock, enabled: true, logger: { warn: () => {} } });

  let dbVersion = 1;
  const keys = projectCacheKeys('proj1');

  const first = await cache.getOrSet(keys.sprints, 60, async () => ({ version: dbVersion }));
  assert.equal(first.version, 1);

  // Giả lập ghi DB + invalidate
  dbVersion = 2;
  await cache.invalidate(keys.sprints, keys.boardState, keys.velocitySprints);

  const afterWrite = await cache.getOrSet(keys.sprints, 60, async () => ({ version: dbVersion }));
  assert.equal(afterWrite.version, 2);
});

test('Giá trị JSON > 200KB thì bỏ qua cache (không gọi SET)', async () => {
  const mock = createInMemoryRedisMock();
  const cache = createCacheManager({ client: mock, enabled: true, logger: { warn: () => {} } });

  const hugePayload = { data: 'x'.repeat(MAX_CACHE_VALUE_BYTES + 1024) };
  let loaderCalls = 0;
  const loader = async () => {
    loaderCalls += 1;
    return hugePayload;
  };

  const res1 = await cache.getOrSet('ms:v1:p:proj1:huge', 60, loader);
  const res2 = await cache.getOrSet('ms:v1:p:proj1:huge', 60, loader);

  assert.equal(res1.data.length, hugePayload.data.length);
  assert.equal(res2.data.length, hugePayload.data.length);
  assert.equal(loaderCalls, 2);
  assert.equal(cache.getCacheStats().skippedOversize, 2);
  assert.equal(mock.commandLog.some((cmd) => cmd[0] === 'SET'), false);
});

test('AC2: Redis lỗi (mất kết nối, hết hạn mức Upstash, JSON hỏng, REDIS_URL sai) vẫn trả dữ liệu từ loader và bật circuit breaker', async () => {
  const logs = [];
  const quietLogger = { warn: (msg) => logs.push(msg) };

  // 1. Mô phỏng lỗi hết hạn mức lệnh của Upstash
  const quotaMock = createInMemoryRedisMock({
    errorToThrow: new Error('ERR max daily request limit exceeded'),
  });
  const quotaCache = createCacheManager({
    client: quotaMock,
    enabled: true,
    circuitErrorThreshold: 2,
    circuitCooldownMs: 5000,
    logger: quietLogger,
  });

  const d1 = await quotaCache.getOrSet('ms:v1:p:proj1:sprints', 60, async () => ({ ok: 'from-db-1' }));
  const d2 = await quotaCache.getOrSet('ms:v1:p:proj1:sprints', 60, async () => ({ ok: 'from-db-2' }));
  const d3 = await quotaCache.getOrSet('ms:v1:p:proj1:sprints', 60, async () => ({ ok: 'from-db-3' }));

  assert.deepEqual(d1, { ok: 'from-db-1' });
  assert.deepEqual(d2, { ok: 'from-db-2' });
  assert.deepEqual(d3, { ok: 'from-db-3' });
  assert.equal(quotaCache.getCacheStats().circuitOpen, true);
  // Lần thứ 3 bỏ qua Redis nhờ circuit breaker -> chỉ có 2 lệnh GET tới Redis
  assert.equal(quotaMock.commandLog.length, 2);

  // 2. JSON hỏng trong Redis -> fallback loader
  const corruptMock = createInMemoryRedisMock();
  await corruptMock.set('ms:v1:p:proj1:corrupt', '{bad-json', 'EX', 60);
  const corruptCache = createCacheManager({ client: corruptMock, enabled: true, logger: quietLogger });
  const recovered = await corruptCache.getOrSet('ms:v1:p:proj1:corrupt', 60, async () => ({ ok: 'recovered' }));
  assert.deepEqual(recovered, { ok: 'recovered' });

  // 3. REDIS_URL sai -> fallback loader, không treo, không ném lỗi, không log URL
  const badUrlCache = createCacheManager({
    redisUrl: 'rediss://user:supersecret@invalid.local:6399',
    enabled: true,
    silentErrors: true,
    logger: quietLogger,
  });
  const badUrlRes = await badUrlCache.getOrSet('ms:v1:p:proj1:bad', 60, async () => ({ ok: 'safe' }));
  assert.deepEqual(badUrlRes, { ok: 'safe' });
  await badUrlCache.close();
  assert.equal(logs.some((line) => line.includes('supersecret')), false);
});

test('AC1 & AC2 trên route Express: lần đọc thứ 2 có 0 truy vấn Prisma dữ liệu; sau khi ghi trả dữ liệu mới; lỗi Redis không 500', async () => {
  const mockRedis = createInMemoryRedisMock();
  const cache = createCacheManager({ client: mockRedis, enabled: true, logger: { warn: () => {} } });

  let dbDataQueries = 0;
  let dbAuthQueries = 0;
  let sprintName = 'Sprint 1';

  const fakePrisma = {
    projectMember: {
      async findFirst() {
        dbAuthQueries += 1;
        return { userId: 'u1', projectId: 'p1', status: 'ACCEPTED', role: 'PO' };
      },
    },
    sprint: {
      async findMany() {
        dbDataQueries += 1;
        return [{ id: 'sp1', name: sprintName, status: 'ACTIVE' }];
      },
    },
  };

  const app = express();
  app.use(express.json());

  app.get('/api/project/:projectId/sprints', async (req, res) => {
    const { projectId } = req.params;
    const member = await fakePrisma.projectMember.findFirst({ where: { projectId } });
    if (!member) return res.status(403).json({ error: 'Forbidden' });

    const keys = projectCacheKeys(projectId);
    const data = await cache.getOrSet(keys.sprints, 60, () => fakePrisma.sprint.findMany({ where: { projectId } }));
    return res.json(data);
  });

  app.patch('/api/sprint/:id', async (req, res) => {
    sprintName = req.body.name;
    const keys = projectCacheKeys('p1');
    await cache.invalidate(keys.sprints, keys.boardState, keys.velocitySprints);
    return res.json({ id: req.params.id, name: sprintName });
  });

  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Lần 1: Miss -> 1 data query
    const r1 = await requestJson(baseUrl, '/api/project/p1/sprints');
    assert.equal(r1.status, 200);
    assert.equal(r1.body[0].name, 'Sprint 1');
    assert.equal(dbDataQueries, 1);
    assert.equal(dbAuthQueries, 1);

    // Lần 2: Hit -> 0 data query (auth vẫn chạy trước)
    const r2 = await requestJson(baseUrl, '/api/project/p1/sprints');
    assert.equal(r2.status, 200);
    assert.equal(r2.body[0].name, 'Sprint 1');
    assert.equal(dbDataQueries, 1);
    assert.equal(dbAuthQueries, 2);

    // Ghi -> invalidate -> Lần 3 đọc ra dữ liệu mới
    const patchRes = await requestJson(baseUrl, '/api/sprint/sp1', 'PATCH', { name: 'Sprint 1 Updated' });
    assert.equal(patchRes.status, 200);

    const r3 = await requestJson(baseUrl, '/api/project/p1/sprints');
    assert.equal(r3.status, 200);
    assert.equal(r3.body[0].name, 'Sprint 1 Updated');
    assert.equal(dbDataQueries, 2);

    // Lỗi Redis trên route -> vẫn 200 từ DB, không 500
    mockRedis.setError(new Error('ETIMEDOUT'));
    const r4 = await requestJson(baseUrl, '/api/project/p1/sprints');
    assert.equal(r4.status, 200);
    assert.equal(r4.body[0].name, 'Sprint 1 Updated');
  } finally {
    server.close();
  }
});

test('Real Redis integration (chỉ chạy khi có REDIS_URL_TEST)', async (t) => {
  const testRedisUrl = (process.env.REDIS_URL_TEST || '').trim();
  if (!testRedisUrl) {
    t.skip('Bỏ qua test Redis thật: chưa cấu hình REDIS_URL_TEST');
    return;
  }

  const cache = createCacheManager({
    redisUrl: testRedisUrl,
    enabled: true,
    logger: { warn: () => {} },
  });
  const testKey = `test:${Date.now()}:smoke`;

  try {
    let calls = 0;
    const v1 = await cache.getOrSet(testKey, 30, async () => {
      calls += 1;
      return { ok: true, ts: Date.now() };
    });
    const v2 = await cache.getOrSet(testKey, 30, async () => {
      calls += 1;
      return { ok: true, ts: Date.now() };
    });

    assert.equal(calls, 1);
    assert.deepEqual(v1, v2);
  } finally {
    await cache.invalidate(testKey);
    await cache.close();
  }
});

