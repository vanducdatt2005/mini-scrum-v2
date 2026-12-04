const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const jwt = require('jsonwebtoken');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// Dùng port 0 để tránh xung đột nếu server dev đang chạy ở port 5000
process.env.PORT = '0';

const { server, prisma } = require('../src/index');
const { computeBurndown } = require('../src/services/burndownService');

test('SCRUM-78: Unit tests cho hàm thuần computeBurndown', async (t) => {
  await t.test('1. Sprint 5 ngày, W = 40h, có log work từng ngày -> ideal = [40, 30, 20, 10, 0] và kiểm tra từng điểm actual', () => {
    const sprint = {
      startDate: '2026-12-01T00:00:00.000Z',
      endDate: '2026-12-05T00:00:00.000Z',
      status: 'COMPLETED'
    };
    const tasks = [
      { id: 't1', estimateHours: 24 },
      { id: 't2', estimateHours: 16 }
    ];
    const workLogs = [
      { taskId: 't1', hours: 6, loggedAt: '2026-12-01T10:00:00+07:00' },
      { taskId: 't2', hours: 10, loggedAt: '2026-12-02T15:00:00+07:00' },
      { taskId: 't1', hours: 8, loggedAt: '2026-12-03T11:00:00+07:00' },
      { taskId: 't2', hours: 6, loggedAt: '2026-12-04T16:00:00+07:00' },
      { taskId: 't1', hours: 10, loggedAt: '2026-12-05T17:00:00+07:00' }
    ];

    const result = computeBurndown({
      sprint,
      tasks,
      workLogs,
      now: '2026-12-05T20:00:00+07:00'
    });

    assert.equal(result.unit, 'h');
    assert.equal(result.total, 40);
    assert.equal(result.tasksWithoutEstimate, 0);
    assert.equal(result.points.length, 5);
    assert.deepEqual(
      result.points.map((p) => p.ideal),
      [40, 30, 20, 10, 0]
    );
    assert.deepEqual(
      result.points.map((p) => p.actual),
      [34, 24, 16, 10, 0]
    );
  });

  await t.test('2. Log work sau hôm nay không tính và các ngày sau hôm nay có actual = null (Sprint ACTIVE)', () => {
    const sprint = {
      startDate: '2026-12-01T00:00:00+07:00',
      endDate: '2026-12-05T23:59:59+07:00',
      status: 'ACTIVE'
    };
    const tasks = [{ id: 't1', estimateHours: 40 }];
    const workLogs = [
      { taskId: 't1', hours: 5, loggedAt: '2026-12-01T10:00:00+07:00' },
      { taskId: 't1', hours: 7, loggedAt: '2026-12-02T10:00:00+07:00' },
      // Log work sau hôm nay (03/12, 04/12) -> không tính khi now là 02/12
      { taskId: 't1', hours: 10, loggedAt: '2026-12-03T10:00:00+07:00' },
      { taskId: 't1', hours: 8, loggedAt: '2026-12-04T10:00:00+07:00' }
    ];

    const result = computeBurndown({
      sprint,
      tasks,
      workLogs,
      now: '2026-12-02T18:00:00+07:00'
    });

    assert.deepEqual(
      result.points.map((p) => p.ideal),
      [40, 30, 20, 10, 0]
    );
    assert.deepEqual(
      result.points.map((p) => p.actual),
      [35, 28, null, null, null]
    );
  });

  await t.test('3. Log work trước ngày đầu tính vào ngày đầu; log work sau ngày kết thúc bỏ qua', () => {
    const sprint = {
      startDate: '2026-12-01T00:00:00+07:00',
      endDate: '2026-12-03T23:59:59+07:00',
      status: 'COMPLETED'
    };
    const tasks = [{ id: 't1', estimateHours: 20 }];
    const workLogs = [
      { taskId: 't1', hours: 4, loggedAt: '2026-11-29T14:00:00+07:00' }, // trước ngày đầu -> tính vào 01/12
      { taskId: 't1', hours: 6, loggedAt: '2026-12-02T14:00:00+07:00' },
      { taskId: 't1', hours: 10, loggedAt: '2026-12-05T14:00:00+07:00' } // sau ngày kết thúc -> bỏ qua
    ];

    const result = computeBurndown({
      sprint,
      tasks,
      workLogs,
      now: '2026-12-10T10:00:00+07:00'
    });

    assert.deepEqual(
      result.points.map((p) => p.actual),
      [16, 10, 10]
    );
  });

  await t.test('4. Task không ước lượng tính 0 và đếm đúng tasksWithoutEstimate', () => {
    const sprint = {
      startDate: '2026-12-01T00:00:00+07:00',
      endDate: '2026-12-03T23:59:59+07:00',
      status: 'ACTIVE'
    };
    const tasks = [
      { id: 't1', estimateHours: 10 },
      { id: 't2', estimateHours: null },
      { id: 't3', estimateHours: undefined }
    ];

    const result = computeBurndown({
      sprint,
      tasks,
      workLogs: [],
      now: '2026-12-03T12:00:00+07:00'
    });

    assert.equal(result.total, 10);
    assert.equal(result.tasksWithoutEstimate, 2);
    assert.deepEqual(
      result.points.map((p) => p.ideal),
      [10, 5, 0]
    );
  });

  await t.test('5. Sprint không có ngày bắt đầu/kết thúc -> trả thông báo, không vẽ', () => {
    const result = computeBurndown({
      sprint: { startDate: null, endDate: null, status: 'PLANNED' },
      tasks: [{ id: 't1', estimateHours: 12 }],
      workLogs: []
    });

    assert.equal(result.points.length, 0);
    assert.ok(result.message && result.message.length > 0);
  });

  await t.test('6. W = 0 -> trả thông báo, không vẽ', () => {
    const result = computeBurndown({
      sprint: {
        startDate: '2026-12-01T00:00:00+07:00',
        endDate: '2026-12-05T00:00:00+07:00',
        status: 'ACTIVE'
      },
      tasks: [{ id: 't1', estimateHours: null }],
      workLogs: []
    });

    assert.equal(result.total, 0);
    assert.equal(result.tasksWithoutEstimate, 1);
    assert.equal(result.points.length, 0);
    assert.ok(result.message && result.message.length > 0);
  });

  await t.test('7. N = 1 -> không chia cho 0', () => {
    const result = computeBurndown({
      sprint: {
        startDate: '2026-12-01T00:00:00+07:00',
        endDate: '2026-12-01T23:59:59+07:00',
        status: 'ACTIVE'
      },
      tasks: [{ id: 't1', estimateHours: 8 }],
      workLogs: [{ taskId: 't1', hours: 3, loggedAt: '2026-12-01T10:00:00+07:00' }],
      now: '2026-12-01T18:00:00+07:00'
    });

    assert.equal(result.points.length, 1);
    assert.equal(Number.isFinite(result.points[0].ideal), true);
    assert.equal(result.points[0].ideal, 8);
    assert.equal(result.points[0].actual, 5);
  });

  await t.test('8. startDate 2026-12-03T17:00:00Z => ngày 1 là 04/12; today = 04/12 => chỉ có 1 điểm actual = W; sprint ACTIVE không có điểm actual ở ngày sau today', () => {
    const result = computeBurndown({
      sprint: {
        startDate: '2026-12-03T17:00:00Z',
        endDate: '2026-12-07T17:00:00Z',
        status: 'ACTIVE'
      },
      tasks: [{ id: 't1', estimateHours: 40 }],
      workLogs: [],
      now: '2026-12-04T13:00:00+07:00'
    });

    assert.equal(result.points[0].date, '2026-12-04');
    assert.equal(result.points[0].label, '04/12');
    assert.equal(result.points[0].actual, 40);
    assert.deepEqual(
      result.points.slice(1).map((p) => p.actual),
      result.points.slice(1).map(() => null)
    );
    const nonNullActuals = result.points.filter((p) => p.actual !== null);
    assert.equal(nonNullActuals.length, 1);
  });
});

test('SCRUM-78: Integration test API GET /api/analytics/:projectId/sprint/:sprintId/burndown', async (t) => {
  let project;
  let userSM;
  let userDEV;
  let sprint;
  let story;

  const address = server.address();
  const port = address ? address.port : 5000;
  const apiBase = `http://127.0.0.1:${port}/api`;
  const jwtSecret = process.env.JWT_SECRET || 'mini_scrum_secret';
  const ts = Date.now();

  try {
    project = await prisma.project.create({
      data: {
        name: `Burndown Test Project ${ts}`,
        description: 'Testing SCRUM-78 Burndown API'
      }
    });

    userSM = await prisma.user.create({
      data: {
        email: `sm_bd_${ts}@example.com`,
        password: 'hashedpassword',
        fullName: 'Scrum Master Test',
        role: 'MEMBER'
      }
    });
    await prisma.projectMember.create({
      data: { userId: userSM.id, projectId: project.id, role: 'SM', status: 'ACCEPTED' }
    });

    userDEV = await prisma.user.create({
      data: {
        email: `dev_bd_${ts}@example.com`,
        password: 'hashedpassword',
        fullName: 'Developer Test',
        role: 'MEMBER'
      }
    });
    await prisma.projectMember.create({
      data: { userId: userDEV.id, projectId: project.id, role: 'DEV', status: 'ACCEPTED' }
    });

    sprint = await prisma.sprint.create({
      data: {
        name: `Sprint Burndown ${ts}`,
        projectId: project.id,
        status: 'COMPLETED',
        startDate: new Date('2026-11-01T00:00:00+07:00'),
        endDate: new Date('2026-11-05T00:00:00+07:00')
      }
    });

    story = await prisma.userStory.create({
      data: {
        title: 'Story for Burndown',
        projectId: project.id,
        sprintId: sprint.id,
        storyPoints: 8
      }
    });

    const task1 = await prisma.task.create({
      data: { title: 'Task 1', storyId: story.id, estimateHours: 24 }
    });
    const task2 = await prisma.task.create({
      data: { title: 'Task 2', storyId: story.id, estimateHours: 16 }
    });
    await prisma.task.create({
      data: { title: 'Task 3 (No estimate)', storyId: story.id, estimateHours: null }
    });

    await prisma.workLog.createMany({
      data: [
        { taskId: task1.id, userId: userDEV.id, hours: 8, loggedAt: new Date('2026-11-01T10:00:00+07:00') },
        { taskId: task2.id, userId: userDEV.id, hours: 8, loggedAt: new Date('2026-11-03T10:00:00+07:00') }
      ]
    });

    const tokenSM = jwt.sign({ userId: userSM.id, email: userSM.email, role: 'MEMBER' }, jwtSecret);
    const tokenDEV = jwt.sign({ userId: userDEV.id, email: userDEV.email, role: 'MEMBER' }, jwtSecret);

    await t.test('Người không phải PO/SM (DEV) nhận 403', async () => {
      const res = await fetch(`${apiBase}/analytics/${project.id}/sprint/${sprint.id}/burndown`, {
        headers: { Authorization: `Bearer ${tokenDEV}` }
      });
      assert.equal(res.status, 403);
    });

    await t.test('SM gọi mặc định mode=hours nhận đúng dữ liệu burndown', async () => {
      const res = await fetch(`${apiBase}/analytics/${project.id}/sprint/${sprint.id}/burndown`, {
        headers: { Authorization: `Bearer ${tokenSM}` }
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.unit, 'h');
      assert.equal(body.total, 40);
      assert.equal(body.tasksWithoutEstimate, 1);
      assert.equal(body.points.length, 5);
      assert.deepEqual(
        body.points.map((p) => p.ideal),
        [40, 30, 20, 10, 0]
      );
      assert.deepEqual(
        body.points.map((p) => p.actual),
        [32, 32, 24, 24, 24]
      );
    });

    await t.test('?mode=points giữ nguyên cách tính theo điểm', async () => {
      const res = await fetch(`${apiBase}/analytics/${project.id}/sprint/${sprint.id}/burndown?mode=points`, {
        headers: { Authorization: `Bearer ${tokenSM}` }
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(Array.isArray(body), true);
    });
  } finally {
    if (story) {
      await prisma.task.deleteMany({ where: { storyId: story.id } }).catch(() => {});
      await prisma.userStory.delete({ where: { id: story.id } }).catch(() => {});
    }
    if (sprint) await prisma.sprint.delete({ where: { id: sprint.id } }).catch(() => {});
    if (project) {
      await prisma.projectMember.deleteMany({ where: { projectId: project.id } }).catch(() => {});
      await prisma.project.delete({ where: { id: project.id } }).catch(() => {});
    }
    if (userSM) await prisma.user.delete({ where: { id: userSM.id } }).catch(() => {});
    if (userDEV) await prisma.user.delete({ where: { id: userDEV.id } }).catch(() => {});

    await prisma.$disconnect();
    if (server && server.close) {
      await new Promise((resolve) => server.close(resolve));
    }
    process.exit(0);
  }
});

