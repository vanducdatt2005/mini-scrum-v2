const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { assertSafePerfEnv } = require('./perfDb');
const { createCacheManager, DEFAULT_TTL_SECONDS } = require('../src/cache');
const { calculateSprintVelocity } = require('../src/services/velocityService');

const RUNS = 10;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

async function attachTotalHoursToStories(prisma, stories) {
  if (!stories || stories.length === 0) return stories || [];
  const taskIds = stories.flatMap((s) => (s.tasks || []).map((t) => t.id));
  if (taskIds.length === 0) {
    return stories.map((s) => ({
      ...s,
      tasks: (s.tasks || []).map((t) => ({ ...t, totalHours: 0 })),
    }));
  }
  const grouped = await prisma.workLog.groupBy({
    by: ['taskId'],
    where: { taskId: { in: taskIds } },
    _sum: { hours: true },
  });
  const hoursMap = new Map(grouped.map((g) => [g.taskId, Number(g._sum?.hours || 0)]));
  return stories.map((s) => ({
    ...s,
    tasks: (s.tasks || []).map((t) => ({
      ...t,
      totalHours: hoursMap.get(t.id) || 0,
    })),
  }));
}

async function runMeasurement() {
  const { perfUrl, perfTarget } = assertSafePerfEnv();
  const prisma = new PrismaClient({
    datasources: { db: { url: perfUrl } },
    log: [{ emit: 'event', level: 'query' }],
  });

  let queryCount = 0;
  prisma.$on('query', () => {
    queryCount += 1;
  });

  const cache = createCacheManager({
    enabled: true,
    defaultTtlSeconds: DEFAULT_TTL_SECONDS,
    logger: console,
  });

  if (!cache.isCacheEnabled()) {
    await prisma.$disconnect();
    throw new Error('[CACHE-MEASURE] Thiếu REDIS_URL hoặc CACHE_ENABLED=false. Không thể đo cache Redis.');
  }

  const createdKeys = [];

  try {
    const project =
      (await prisma.project.findUnique({ where: { id: 'perf_proj_01' }, select: { id: true, name: true } })) ||
      (await prisma.project.findFirst({ select: { id: true, name: true } }));

    if (!project) {
      throw new Error('[CACHE-MEASURE] Không tìm thấy project nào trong DATABASE_URL_PERF.');
    }

    const projectId = project.id;
    const prefix = `ms:v1:perf:${Date.now()}:p:${projectId}`;

    const endpoints = [
      {
        name: 'GET /api/projects/:projectId/settings',
        keyPattern: 'ms:v1:p:<projectId>:settings',
        measureKey: `${prefix}:settings`,
        loader: async () => {
          const p = await prisma.project.findUnique({
            where: { id: projectId },
            select: {
              id: true,
              name: true,
              isMoodAnonymous: true,
              dailyReminderTime: true,
              dailyReminderEnabled: true,
            },
          });
          return p
            ? {
                projectId: p.id,
                name: p.name,
                isMoodAnonymous: Boolean(p.isMoodAnonymous),
                dailyReminderTime: p.dailyReminderTime || null,
                dailyReminderEnabled: Boolean(p.dailyReminderEnabled),
              }
            : null;
        },
      },
      {
        name: 'GET /api/project/:projectId/board-state',
        keyPattern: 'ms:v1:p:<projectId>:board-state',
        measureKey: `${prefix}:board-state`,
        loader: async () => {
          const activeSprint = await prisma.sprint.findFirst({
            where: { projectId, status: 'ACTIVE' },
          });
          const stories = await prisma.userStory.findMany({
            where: {
              projectId,
              ...(activeSprint ? { sprintId: activeSprint.id } : {}),
            },
            include: {
              tasks: {
                include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } } },
                orderBy: { createdAt: 'asc' },
              },
              assignee: { select: { id: true, fullName: true, email: true, avatar: true } },
              comments: { select: { id: true } },
              attachments: { select: { id: true, fileType: true } },
            },
            orderBy: [{ backlogOrder: 'asc' }, { title: 'asc' }],
          });
          const storiesWithHours = await attachTotalHoursToStories(prisma, stories);
          return { activeSprint, stories: storiesWithHours };
        },
      },
      {
        name: 'GET /api/project/:projectId/sprints',
        keyPattern: 'ms:v1:p:<projectId>:sprints',
        measureKey: `${prefix}:sprints`,
        loader: async () => {
          const sprints = await prisma.sprint.findMany({
            where: { projectId },
            orderBy: { createdAt: 'asc' },
            include: {
              stories: {
                include: {
                  assignee: { select: { fullName: true, email: true, avatar: true } },
                  comments: { select: { id: true } },
                  attachments: { select: { id: true, fileType: true } },
                  tasks: {
                    include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } } },
                    orderBy: { createdAt: 'asc' },
                  },
                },
              },
            },
          });
          return Promise.all(
            sprints.map(async (sp) => ({
              ...sp,
              stories: await attachTotalHoursToStories(prisma, sp.stories),
            }))
          );
        },
      },
      {
        name: 'GET /api/projects/:projectId/reports/velocity',
        keyPattern: 'ms:v1:p:<projectId>:velocity-sprints',
        measureKey: `${prefix}:velocity-sprints`,
        loader: async () => {
          const sprints = await prisma.sprint.findMany({
            where: { projectId, status: { in: ['COMPLETED', 'CLOSED'] } },
            include: { stories: { select: { id: true, status: true, storyPoints: true } } },
            orderBy: [{ endDate: 'asc' }, { createdAt: 'asc' }],
          });
          return calculateSprintVelocity(sprints, { limit: 10 });
        },
      },
    ];

    const results = [];

    for (const ep of endpoints) {
      createdKeys.push(ep.measureKey);

      // Warmup DB connection
      await ep.loader();

      const uncachedRuns = [];
      const uncachedQueries = [];
      for (let i = 0; i < RUNS; i += 1) {
        queryCount = 0;
        const start = performance.now();
        await ep.loader();
        const elapsed = Number((performance.now() - start).toFixed(2));
        uncachedRuns.push(elapsed);
        uncachedQueries.push(queryCount);
      }

      // Warmup cache (1 miss -> SET)
      await cache.getOrSet(ep.measureKey, DEFAULT_TTL_SECONDS, ep.loader);

      const cachedRuns = [];
      const cachedQueries = [];
      for (let i = 0; i < RUNS; i += 1) {
        queryCount = 0;
        const start = performance.now();
        await cache.getOrSet(ep.measureKey, DEFAULT_TTL_SECONDS, ep.loader);
        const elapsed = Number((performance.now() - start).toFixed(2));
        cachedRuns.push(elapsed);
        cachedQueries.push(queryCount);
      }

      results.push({
        name: ep.name,
        keyPattern: ep.keyPattern,
        uncachedMedianMs: Number(median(uncachedRuns).toFixed(2)),
        uncachedDbQueries: Math.round(median(uncachedQueries)),
        cachedMedianMs: Number(median(cachedRuns).toFixed(2)),
        cachedDbQueries: Math.round(median(cachedQueries)),
        uncachedRuns,
        cachedRuns,
      });
    }

    const reportPath = path.resolve(__dirname, '../../docs/cache-report.md');
    const reportLines = [
      '# Báo cáo hiệu năng Cache Redis (Upstash) - SCRUM-83',
      '',
      '## 1. Điều kiện đo',
      `- Ngày đo: ${new Date().toISOString()}`,
      `- Database đo: \`DATABASE_URL_PERF\` (host: \`${perfTarget.host}\`, db: \`${perfTarget.dbName}\`)`,
      `- Project mẫu: \`${projectId}\``,
      `- Số lần lặp: ${RUNS} lần không cache vs ${RUNS} lần có cache (đã làm nóng), lấy **trung vị (median)**`,
      `- TTL mặc định: \`CACHE_TTL_SECONDS=${DEFAULT_TTL_SECONDS}\` giây`,
      '- Kết nối Redis: Upstash TLS (`rediss://`), `lazyConnect`, `enableOfflineQueue: false`, `commandTimeout: 800ms`, giới hạn giá trị tối đa `200KB`.',
      '',
      '## 2. Bảng so sánh Trước / Sau',
      '',
      '| API Endpoint | DB Queries (Trước) | DB Queries (Sau - Cache Hit) | Trung vị Trước (ms) | Trung vị Sau (ms) |',
      '|---|---:|---:|---:|---:|',
      ...results.map(
        (r) =>
          `| \`${r.name}\` | ${r.uncachedDbQueries} | ${r.cachedDbQueries} | ${r.uncachedMedianMs} | ${r.cachedMedianMs} |`
      ),
      '',
      '## 3. Danh sách Cache Keys & Quy tắc Vô hiệu hóa',
      '',
      '| Key | TTL | API sử dụng | Route ghi vô hiệu hóa (`DEL`) |',
      '|---|---:|---|---|',
      `| \`ms:v1:p:<projectId>:settings\` | ${DEFAULT_TTL_SECONDS}s | \`GET /api/projects/:projectId/settings\` | \`PATCH /api/project/:id\`, \`PATCH /api/projects/:projectId/settings\`, \`DELETE /api/project/:projectId\` |`,
      `| \`ms:v1:p:<projectId>:board-state\` | ${DEFAULT_TTL_SECONDS}s | \`GET /api/project/:projectId/board-state\` | Sprint, UserStory, Task, WorkLog, Comment, Poker finalize, Delete project |`,
      `| \`ms:v1:p:<projectId>:sprints\` | ${DEFAULT_TTL_SECONDS}s | \`GET /api/project/:projectId/sprints\` | Sprint, UserStory, Task, WorkLog, Comment, Poker finalize, Delete project |`,
      `| \`ms:v1:p:<projectId>:velocity-sprints\` | ${DEFAULT_TTL_SECONDS}s | \`GET /api/projects/:projectId/reports/velocity\` | Sprint, UserStory (create/update/delete/reorder), Poker finalize, Delete project |`,
      '',
      '## 4. Lưu ý vận hành',
      '- Upstash nằm ngoài mạng (external network qua TLS), nên mỗi lần đọc cache vẫn có độ trễ mạng (`GET` round-trip); lợi ích chính là **giảm tải Database (0 truy vấn dữ liệu khi cache hit)** và bảo vệ pool kết nối Neon.',
      '- Kiểm tra quyền (JWT + thành viên Project) luôn chạy **trước** khi đọc cache; không cache kết quả phân quyền.',
      '- Tiết kiệm lệnh Upstash: mỗi lần đọc tối đa 1 `GET`, mỗi lần ghi 1 `SET key value EX ttl`, vô hiệu hóa bằng 1 `DEL` nhiều key cố định (không dùng `KEYS`, `SCAN`, `PING`, `EXISTS`, `FLUSHALL`, `FLUSHDB`).',
      '- Circuit breaker trong bộ nhớ tạm bỏ qua Redis khi lỗi liên tiếp và fallback về DB để không làm treo request.',
      '',
    ];

    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, reportLines.join('\n'), 'utf8');

    console.log('=== CACHE MEASURE SUMMARY ===');
    for (const r of results) {
      console.log(
        `${r.name}: DB queries ${r.uncachedDbQueries} -> ${r.cachedDbQueries} | Median ${r.uncachedMedianMs}ms -> ${r.cachedMedianMs}ms`
      );
    }
    console.log(`Report written to ${reportPath}`);
  } finally {
    await cache.invalidate(...createdKeys);
    await cache.close();
    await prisma.$disconnect();
  }
}

runMeasurement().catch((err) => {
  console.error('[CACHE-MEASURE] Error:', err.message);
  process.exit(1);
});

