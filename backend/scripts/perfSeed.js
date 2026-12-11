const { createPerfPrismaClient } = require('./perfDb');

const SEED = 20261211;
const USER_COUNT = 5;
const STORY_COUNT = 400;
const TASK_COUNT = 10000;
const WORKLOG_COUNT = 20000;

const PROJECT_ID = 'perf_proj_01';
const SPRINT_ID = 'perf_sprint_01';

function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function pad(num, width) {
  return String(num).padStart(width, '0');
}

async function batchInsert(label, items, batchSize, insertFn) {
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    await insertFn(chunk);
  }
  console.log(`[PERF-SEED] Inserted ${items.length} ${label}`);
}

async function main() {
  const { prisma, perfTarget } = createPerfPrismaClient();
  console.log(`[PERF-SEED] Target DB: ${perfTarget.dbName}`);

  try {
    const rng = createRng(SEED);
    const baseTime = new Date('2026-11-01T00:00:00.000Z').getTime();

    // Clean previous [PERF-SEED] data if any
    await prisma.workLog.deleteMany({ where: { id: { startsWith: 'perf_wl_' } } });
    await prisma.task.deleteMany({ where: { id: { startsWith: 'perf_task_' } } });
    await prisma.userStory.deleteMany({ where: { id: { startsWith: 'perf_story_' } } });
    await prisma.sprint.deleteMany({ where: { id: SPRINT_ID } });
    await prisma.projectMember.deleteMany({ where: { projectId: PROJECT_ID } });
    await prisma.project.deleteMany({ where: { id: PROJECT_ID } });

    const userIds = [];
    for (let i = 1; i <= USER_COUNT; i += 1) {
      const id = `perf_user_${i}`;
      userIds.push(id);
      await prisma.user.upsert({
        where: { id },
        update: { fullName: `[PERF-SEED] User ${i}` },
        create: {
          id,
          email: `perf-seed-user-${i}@example.invalid`,
          password: 'perf-seed-not-for-login',
          fullName: `[PERF-SEED] User ${i}`,
          role: i === 1 ? 'ADMIN' : 'MEMBER'
        }
      });
    }

    await prisma.project.create({
      data: {
        id: PROJECT_ID,
        name: '[PERF-SEED] Benchmark Project',
        description: 'Synthetic dataset for SCRUM-85 index benchmark'
      }
    });

    await prisma.sprint.create({
      data: {
        id: SPRINT_ID,
        name: '[PERF-SEED] Sprint 1',
        goal: 'Benchmark query performance',
        status: 'ACTIVE',
        projectId: PROJECT_ID,
        startDate: new Date('2026-11-01T00:00:00.000Z'),
        endDate: new Date('2026-11-15T23:59:59.000Z')
      }
    });

    const storyStatuses = ['TODO', 'IN_PROGRESS', 'DONE'];
    const priorities = ['LOW', 'MEDIUM', 'HIGH'];
    const storyKeywords = ['Auth', 'Board', 'Backlog', 'Report', 'Search', 'Payment', 'Notification', 'Profile'];

    const stories = [];
    for (let i = 1; i <= STORY_COUNT; i += 1) {
      const inSprint = i <= 300;
      const kw = pick(rng, storyKeywords);
      const status = inSprint ? pick(rng, storyStatuses) : 'BACKLOG';
      const updatedOffsetMs = Math.floor(rng() * 30 * 24 * 3600 * 1000);
      stories.push({
        id: `perf_story_${pad(i, 4)}`,
        title: `[PERF-SEED] ${kw} Story #${i}`,
        description: `Synthetic story ${i} for ${kw}`,
        storyPoints: pick(rng, [1, 2, 3, 5, 8]),
        status,
        priority: pick(rng, priorities),
        tags: JSON.stringify([kw.toLowerCase()]),
        projectId: PROJECT_ID,
        assigneeId: pick(rng, userIds),
        sprintId: inSprint ? SPRINT_ID : null,
        backlogOrder: i,
        priorityOrder: i % 10,
        updatedAt: new Date(baseTime + updatedOffsetMs)
      });
    }

    await batchInsert('UserStory', stories, 200, (chunk) =>
      prisma.userStory.createMany({ data: chunk })
    );

    const taskStatuses = ['TODO', 'IN_PROGRESS', 'DONE'];
    const taskTopics = [
      'Auth',
      'API',
      'Search',
      'Index',
      'Payment',
      'Report',
      'UI',
      'Validation',
      'Cache',
      'Socket'
    ];

    const tasks = [];
    for (let i = 1; i <= TASK_COUNT; i += 1) {
      const storyIdx = Math.floor(rng() * STORY_COUNT) + 1;
      const topic = pick(rng, taskTopics);
      const createdOffsetMs = Math.floor(rng() * 20 * 24 * 3600 * 1000);
      const updatedOffsetMs = createdOffsetMs + Math.floor(rng() * 10 * 24 * 3600 * 1000);
      tasks.push({
        id: `perf_task_${pad(i, 5)}`,
        title: `[PERF-SEED] ${topic} Task #${i}`,
        description: `Task ${i} for ${topic}`,
        status: pick(rng, taskStatuses),
        storyId: `perf_story_${pad(storyIdx, 4)}`,
        assigneeId: rng() < 0.85 ? pick(rng, userIds) : null,
        estimateHours: pick(rng, [1, 2, 4, 6, 8, null]),
        createdAt: new Date(baseTime + createdOffsetMs),
        updatedAt: new Date(baseTime + updatedOffsetMs),
        version: 1
      });
    }

    await batchInsert('Task', tasks, 1000, (chunk) =>
      prisma.task.createMany({ data: chunk })
    );

    const workLogs = [];
    for (let i = 1; i <= WORKLOG_COUNT; i += 1) {
      const taskIdx = Math.floor(rng() * TASK_COUNT) + 1;
      const loggedOffsetMs = Math.floor(rng() * 15 * 24 * 3600 * 1000);
      workLogs.push({
        id: `perf_wl_${pad(i, 5)}`,
        taskId: `perf_task_${pad(taskIdx, 5)}`,
        userId: pick(rng, userIds),
        hours: pick(rng, [0.5, 1, 1.5, 2, 3, 4]),
        note: `Log #${i}`,
        loggedAt: new Date(baseTime + loggedOffsetMs),
        createdAt: new Date(baseTime + loggedOffsetMs)
      });
    }

    await batchInsert('WorkLog', workLogs, 2000, (chunk) =>
      prisma.workLog.createMany({ data: chunk })
    );

    await prisma.$executeRawUnsafe('ANALYZE "Sprint"');
    await prisma.$executeRawUnsafe('ANALYZE "UserStory"');
    await prisma.$executeRawUnsafe('ANALYZE "Task"');
    await prisma.$executeRawUnsafe('ANALYZE "WorkLog"');
    console.log('[PERF-SEED] ANALYZE completed.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

