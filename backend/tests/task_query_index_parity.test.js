const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { assertSafePerfEnv } = require('../scripts/perfDb');

function hashOrderedIds(rows) {
  return crypto
    .createHash('sha256')
    .update(rows.map((r) => String(r.id)).join(','))
    .digest('hex');
}

// Mô phỏng truy vấn lọc Task (Sequential Scan vs Composite Index Lookup)
function queryTasksSequential(tasks, { storyId, assigneeId, status, search }) {
  return tasks
    .filter((t) => (storyId ? t.storyId === storyId : true))
    .filter((t) => (assigneeId ? t.assigneeId === assigneeId : true))
    .filter((t) => (status ? t.status === status : true))
    .filter((t) => (search ? t.title.includes(search) : true))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

function queryTasksWithIndex(tasks, { storyId, assigneeId, status, search }) {
  const byStory = new Map();
  const byAssigneeStatus = new Map();

  for (const t of tasks) {
    if (!byStory.has(t.storyId)) byStory.set(t.storyId, []);
    byStory.get(t.storyId).push(t);

    const key = `${t.assigneeId || ''}::${t.status}`;
    if (!byAssigneeStatus.has(key)) byAssigneeStatus.set(key, []);
    byAssigneeStatus.get(key).push(t);
  }

  let candidates = tasks;
  if (assigneeId && status) {
    candidates = byAssigneeStatus.get(`${assigneeId}::${status}`) || [];
  } else if (storyId) {
    candidates = byStory.get(storyId) || [];
  }

  return candidates
    .filter((t) => (storyId ? t.storyId === storyId : true))
    .filter((t) => (assigneeId ? t.assigneeId === assigneeId : true))
    .filter((t) => (status ? t.status === status : true))
    .filter((t) => (search ? t.title.includes(search) : true))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

test('Task filter results remain identical with or without composite indexes', () => {
  const sampleTasks = [
    { id: 't1', storyId: 's1', assigneeId: 'u1', status: 'IN_PROGRESS', title: 'Auth login', updatedAt: new Date('2026-11-02T10:00:00Z') },
    { id: 't2', storyId: 's1', assigneeId: 'u1', status: 'TODO', title: 'Auth signup', updatedAt: new Date('2026-11-03T10:00:00Z') },
    { id: 't3', storyId: 's2', assigneeId: 'u1', status: 'IN_PROGRESS', title: 'Board drag', updatedAt: new Date('2026-11-04T10:00:00Z') },
    { id: 't4', storyId: 's1', assigneeId: 'u2', status: 'IN_PROGRESS', title: 'Auth refresh', updatedAt: new Date('2026-11-05T10:00:00Z') },
    { id: 't5', storyId: 's2', assigneeId: null, status: 'DONE', title: 'Seed script', updatedAt: new Date('2026-11-01T10:00:00Z') }
  ];

  const filters = [
    { storyId: 's1' },
    { assigneeId: 'u1', status: 'IN_PROGRESS' },
    { search: 'Auth' },
    { storyId: 's1', assigneeId: 'u1', status: 'TODO', search: 'Auth' }
  ];

  for (const filter of filters) {
    const seq = queryTasksSequential(sampleTasks, filter);
    const idx = queryTasksWithIndex(sampleTasks, filter);
    assert.equal(idx.length, seq.length);
    assert.equal(hashOrderedIds(idx), hashOrderedIds(seq));
    assert.deepEqual(
      idx.map((t) => t.id),
      seq.map((t) => t.id)
    );
  }
});

test('perf_before.json and perf_after.json have matching counts and orderedIdHash', () => {
  const beforePath = path.resolve(__dirname, '../scripts/perf_before.json');
  const afterPath = path.resolve(__dirname, '../scripts/perf_after.json');
  assert.equal(fs.existsSync(beforePath), true, 'perf_before.json must exist');
  assert.equal(fs.existsSync(afterPath), true, 'perf_after.json must exist');

  const before = JSON.parse(fs.readFileSync(beforePath, 'utf8'));
  const after = JSON.parse(fs.readFileSync(afterPath, 'utf8'));
  assert.equal(after.results.length, before.results.length);

  for (let i = 0; i < before.results.length; i += 1) {
    assert.equal(after.results[i].id, before.results[i].id);
    assert.equal(after.results[i].count, before.results[i].count);
    assert.equal(after.results[i].orderedIdHash, before.results[i].orderedIdHash);
  }
});

test('assertSafePerfEnv blocks production, empty DATABASE_URL_PERF, and matching DB target', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origPerf = process.env.DATABASE_URL_PERF;
  const origMain = process.env.DATABASE_URL;

  try {
    process.env.NODE_ENV = 'production';
    assert.throws(() => assertSafePerfEnv(), /NODE_ENV=production/);

    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL_PERF = '';
    assert.throws(() => assertSafePerfEnv(), /Thiếu biến môi trường DATABASE_URL_PERF/);

    process.env.DATABASE_URL_PERF = 'postgresql://user:pass@ep-same.neon.tech/neondb';
    process.env.DATABASE_URL = 'postgresql://user:pass@ep-same.neon.tech/neondb';
    assert.throws(() => assertSafePerfEnv(), /trùng với DATABASE_URL/);
  } finally {
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
    if (origPerf === undefined) delete process.env.DATABASE_URL_PERF;
    else process.env.DATABASE_URL_PERF = origPerf;
    if (origMain === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = origMain;
  }
});

