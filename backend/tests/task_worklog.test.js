const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { prisma, server } = require('../src/index');

const JWT_SECRET = process.env.JWT_SECRET || 'mini_scrum_secret';

const makeToken = (user) =>
  jwt.sign({ userId: user.id, email: user.email, role: user.role || 'MEMBER' }, JWT_SECRET);

test('SCRUM-76: WorkLog & Task.estimateHours tests', async (t) => {
  const suffix = Date.now();
  let project, story, task;
  let assigneeUser, smUser, otherMemberUser, outsiderUser;

  try {
    assigneeUser = await prisma.user.create({
      data: { email: `wl_assignee_${suffix}@example.com`, password: 'h', fullName: 'Assignee Dev' }
    });
    smUser = await prisma.user.create({
      data: { email: `wl_sm_${suffix}@example.com`, password: 'h', fullName: 'Scrum Master' }
    });
    otherMemberUser = await prisma.user.create({
      data: { email: `wl_other_${suffix}@example.com`, password: 'h', fullName: 'Other Member' }
    });
    outsiderUser = await prisma.user.create({
      data: { email: `wl_outsider_${suffix}@example.com`, password: 'h', fullName: 'Outsider' }
    });

    project = await prisma.project.create({
      data: {
        name: `WorkLog Project ${suffix}`,
        members: {
          create: [
            { userId: assigneeUser.id, role: 'DEV', status: 'ACCEPTED' },
            { userId: smUser.id, role: 'SM', status: 'ACCEPTED' },
            { userId: otherMemberUser.id, role: 'DEV', status: 'ACCEPTED' }
          ]
        }
      }
    });

    story = await prisma.userStory.create({
      data: { title: `WorkLog Story ${suffix}`, projectId: project.id }
    });

    task = await prisma.task.create({
      data: {
        title: `WorkLog Task ${suffix}`,
        status: 'IN_PROGRESS',
        storyId: story.id,
        assigneeId: assigneeUser.id,
        version: 1
      }
    });

    const address = server.address();
    const port = address ? address.port : (process.env.PORT || 5000);
    const baseUrl = `http://127.0.0.1:${port}/api`;

    const assigneeToken = makeToken(assigneeUser);
    const smToken = makeToken(smUser);
    const otherToken = makeToken(otherMemberUser);
    const outsiderToken = makeToken(outsiderUser);

    await t.test('1. Log hợp lệ: lưu đủ giờ, người, thời điểm và cộng dồn totalHours đúng; Task.version không đổi', async () => {
      const res1 = await fetch(`${baseUrl}/tasks/${task.id}/worklogs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${assigneeToken}` },
        body: JSON.stringify({ hours: 2.5, note: 'Implement API' })
      });
      assert.equal(res1.status, 201);
      const body1 = await res1.json();
      assert.equal(body1.worklog.hours, 2.5);
      assert.equal(body1.worklog.userId, assigneeUser.id);
      assert.equal(body1.worklog.note, 'Implement API');
      assert.ok(body1.worklog.loggedAt);
      assert.equal(body1.totalHours, 2.5);

      // SM cũng có thể log work và tổng giờ cộng dồn
      const res2 = await fetch(`${baseUrl}/tasks/${task.id}/worklogs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${smToken}` },
        body: JSON.stringify({ hours: 1.5, note: 'Code review' })
      });
      assert.equal(res2.status, 201);
      const body2 = await res2.json();
      assert.equal(body2.worklog.hours, 1.5);
      assert.equal(body2.worklog.userId, smUser.id);
      assert.equal(body2.totalHours, 4);

      // GET danh sách worklogs
      const listRes = await fetch(`${baseUrl}/tasks/${task.id}/worklogs`, {
        headers: { Authorization: `Bearer ${assigneeToken}` }
      });
      assert.equal(listRes.status, 200);
      const listBody = await listRes.json();
      assert.equal(listBody.worklogs.length, 2);
      assert.equal(listBody.totalHours, 4);

      // GET tasks của story có totalHours = 4
      const tasksRes = await fetch(`${baseUrl}/userstory/${story.id}/tasks`, {
        headers: { Authorization: `Bearer ${assigneeToken}` }
      });
      assert.equal(tasksRes.status, 200);
      const tasksBody = await tasksRes.json();
      const found = tasksBody.find((item) => item.id === task.id);
      assert.equal(found.totalHours, 4);

      // Task.version không đổi sau khi log work
      const dbTask = await prisma.task.findUnique({ where: { id: task.id } });
      assert.equal(dbTask.version, 1);
    });

    await t.test('2. Validate hours: 0, âm, 24.01, "abc", rỗng, NaN -> 400', async () => {
      const invalidCases = [
        { hours: 0 },
        { hours: -2 },
        { hours: 24.01 },
        { hours: 'abc' },
        { hours: '' },
        { hours: NaN }
      ];

      for (const payload of invalidCases) {
        const res = await fetch(`${baseUrl}/tasks/${task.id}/worklogs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${assigneeToken}` },
          body: JSON.stringify(payload)
        });
        assert.equal(res.status, 400, `Expected 400 for hours=${String(payload.hours)}`);
        const body = await res.json();
        assert.ok(body.error);
      }
    });

    await t.test('3. Thành viên trong Project nhưng không phải assignee/PO/SM -> 403', async () => {
      const res = await fetch(`${baseUrl}/tasks/${task.id}/worklogs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherToken}` },
        body: JSON.stringify({ hours: 1 })
      });
      assert.equal(res.status, 403);
    });

    await t.test('4. Người ngoài Project -> 403', async () => {
      const res = await fetch(`${baseUrl}/tasks/${task.id}/worklogs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${outsiderToken}` },
        body: JSON.stringify({ hours: 1 })
      });
      assert.equal(res.status, 403);
    });

    await t.test('5. Task không tồn tại -> 404', async () => {
      const res = await fetch(`${baseUrl}/tasks/non_existent_task_id_${suffix}/worklogs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${assigneeToken}` },
        body: JSON.stringify({ hours: 1 })
      });
      assert.equal(res.status, 404);
    });

    await t.test('6. Cập nhật Task.estimateHours qua PATCH /api/tasks/:id giữ nguyên Optimistic Locking', async () => {
      const res = await fetch(`${baseUrl}/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${assigneeToken}` },
        body: JSON.stringify({ estimateHours: 10, version: 1 })
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.estimateHours, 10);
      assert.equal(body.version, 2);
      assert.equal(body.totalHours, 4);
    });
  } finally {
    if (task?.id) await prisma.task.delete({ where: { id: task.id } }).catch(() => {});
    if (story?.id) await prisma.userStory.delete({ where: { id: story.id } }).catch(() => {});
    if (project?.id) await prisma.projectMember.deleteMany({ where: { projectId: project.id } }).catch(() => {});
    if (project?.id) await prisma.project.delete({ where: { id: project.id } }).catch(() => {});
    for (const u of [assigneeUser, smUser, otherMemberUser, outsiderUser]) {
      if (u?.id) await prisma.user.delete({ where: { id: u.id } }).catch(() => {});
    }
    await prisma.$disconnect();
    await new Promise((resolve) => server.close(resolve));
    process.exit(0);
  }
});

