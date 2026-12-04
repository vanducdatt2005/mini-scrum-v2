/**
 * Unit & Integration Tests cho US47: Nhắc nhẹ nếu chưa Daily hôm nay (trong giờ Sprint)
 *
 * Kiểm chứng:
 * 1. Unit tests: parseReminderTime, isWithinDailyReminderWindow (+/- 15 phút quanh giờ cấu hình)
 * 2. AC1: Project cấu hình giờ Daily (vd 09:00) + Sprint Active -> trong khung 08:45..09:15 mà user chưa Daily -> 1 notification in-app
 * 3. Ngoài khung +/- 15' (08:44 hoặc 09:16) -> không gọi ngoài giờ, tạo 0 notification
 * 4. Không có Sprint Active (chỉ có PLANNED/COMPLETED) -> không nhắc
 * 5. AC2: Đã gửi Daily hôm nay -> không nhắc
 * 6. AC2: Chạy nhiều lần trong ngày -> tối đa 1 thông báo nhắc nhở mỗi ngày cho 1 user
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const jwt = require('jsonwebtoken');

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const idx = line.indexOf('=');
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (k && !process.env[k]) process.env[k] = v;
    }
  }
}

const { PrismaClient } = require('@prisma/client');
const dailyReminderRoutes = require('../src/routes/dailyReminderRoutes');
const {
  parseReminderTime,
  getLocalTimeInfo,
  isWithinDailyReminderWindow,
  checkAndSendDailyReminders
} = require('../src/services/dailyReminderService');

test('US47 Unit: parseReminderTime & isWithinDailyReminderWindow (+/- 15 phút)', () => {
  assert.deepEqual(parseReminderTime('9:00'), {
    hours: 9,
    minutes: 0,
    totalMinutes: 540,
    normalized: '09:00'
  });
  assert.equal(parseReminderTime('25:00'), null);
  assert.equal(parseReminderTime('invalid'), null);

  // Giờ UTC+7: 08:44 (ngoài), 08:45 (đúng -15'), 09:00 (đúng giờ), 09:15 (đúng +15'), 09:16 (ngoài)
  assert.equal(
    isWithinDailyReminderWindow('09:00', new Date('2026-12-03T08:44:00+07:00')).withinWindow,
    false
  );
  assert.equal(
    isWithinDailyReminderWindow('09:00', new Date('2026-12-03T08:45:00+07:00')).withinWindow,
    true
  );
  assert.equal(
    isWithinDailyReminderWindow('09:00', new Date('2026-12-03T09:00:00+07:00')).withinWindow,
    true
  );
  assert.equal(
    isWithinDailyReminderWindow('09:00', new Date('2026-12-03T09:15:00+07:00')).withinWindow,
    true
  );
  assert.equal(
    isWithinDailyReminderWindow('09:00', new Date('2026-12-03T09:16:00+07:00')).withinWindow,
    false
  );
});

test('US47 Integration: AC1 & AC2 Nhắc nhẹ Daily trong giờ Sprint & tối đa 1 thông báo/ngày/user', async (t) => {
  const prisma = new PrismaClient();
  const app = express();
  app.use(express.json());
  app.use('/api', dailyReminderRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const apiBase = `http://127.0.0.1:${port}/api`;
  const jwtSecret = process.env.JWT_SECRET || 'mini_scrum_secret';
  const ts = Date.now();

  let projectActive;
  let projectPlanned;
  let sprintActive;
  let sprintPlanned;
  let userPending;
  let userSubmitted;

  // Mảng lưu socket emits giả lập
  const emittedEvents = [];
  const mockIO = {
    to(room) {
      return {
        emit(event, payload) {
          emittedEvents.push({ room, event, payload });
        }
      };
    }
  };

  try {
    userPending = await prisma.user.create({
      data: {
        email: `us47_pending_${ts}@example.com`,
        password: 'hash',
        fullName: 'Member Chưa Daily',
        role: 'MEMBER'
      }
    });
    userSubmitted = await prisma.user.create({
      data: {
        email: `us47_submitted_${ts}@example.com`,
        password: 'hash',
        fullName: 'Member Đã Daily',
        role: 'MEMBER'
      }
    });

    projectActive = await prisma.project.create({
      data: {
        name: `US47 Active Project ${ts}`,
        dailyReminderTime: '09:00',
        dailyReminderEnabled: true
      }
    });

    projectPlanned = await prisma.project.create({
      data: {
        name: `US47 Planned Project ${ts}`,
        dailyReminderTime: '09:00',
        dailyReminderEnabled: true
      }
    });

    await prisma.projectMember.createMany({
      data: [
        { userId: userPending.id, projectId: projectActive.id, role: 'MEMBER', status: 'ACCEPTED' },
        { userId: userSubmitted.id, projectId: projectActive.id, role: 'MEMBER', status: 'ACCEPTED' },
        { userId: userPending.id, projectId: projectPlanned.id, role: 'MEMBER', status: 'ACCEPTED' }
      ]
    });

    sprintActive = await prisma.sprint.create({
      data: {
        name: 'Sprint Active',
        status: 'ACTIVE',
        projectId: projectActive.id,
        startDate: new Date('2026-11-20T00:00:00+07:00'),
        // Cố tình đặt endDate quá khứ (nhưng Sprint vẫn ACTIVE) để xác nhận không bị chặn nhắc
        endDate: new Date('2026-11-30T23:59:59+07:00')
      }
    });

    sprintPlanned = await prisma.sprint.create({
      data: {
        name: 'Sprint Planned',
        status: 'PLANNED',
        projectId: projectPlanned.id
      }
    });

    const todayInfo = getLocalTimeInfo(new Date());
    const todayStr = todayInfo.dateStr;

    // userSubmitted đã gửi Daily cho ngày hôm nay
    await prisma.dailyStandup.create({
      data: {
        userId: userSubmitted.id,
        sprintId: sprintActive.id,
        projectId: projectActive.id,
        reportDate: todayInfo.dateObj,
        yesterdayWork: 'Done A',
        todayPlan: 'Do B',
        blockers: 'None'
      }
    });

    await t.test('Ngoài giờ Daily (08:30 và 09:20) -> Không gửi thông báo nhắc nhở', async () => {
      const resEarly = await checkAndSendDailyReminders({
        prisma,
        io: mockIO,
        now: new Date(`${todayStr}T08:30:00+07:00`),
        targetProjectId: projectActive.id
      });
      assert.equal(resEarly.createdCount, 0);

      const resLate = await checkAndSendDailyReminders({
        prisma,
        io: mockIO,
        now: new Date(`${todayStr}T09:20:00+07:00`),
        targetProjectId: projectActive.id
      });
      assert.equal(resLate.createdCount, 0);
    });

    await t.test('Sprint chưa Active (PLANNED) -> Không gửi thông báo nhắc nhở dù đúng giờ', async () => {
      const resPlanned = await checkAndSendDailyReminders({
        prisma,
        io: mockIO,
        now: new Date(`${todayStr}T09:00:00+07:00`),
        targetProjectId: projectPlanned.id
      });
      assert.equal(resPlanned.createdCount, 0);
    });

    await t.test('AC1 & AC2: Đúng khung 09:00 +/- 15’ -> Chỉ user chưa Daily nhận đúng 1 notification; user đã Daily không nhận', async () => {
      const res1 = await checkAndSendDailyReminders({
        prisma,
        io: mockIO,
        now: new Date(`${todayStr}T08:50:00+07:00`),
        targetProjectId: projectActive.id
      });

      assert.equal(res1.createdCount, 1);
      assert.equal(res1.notifications[0].userId, userPending.id);
      assert.equal(res1.notifications[0].type, 'DAILY_REMINDER');
      assert.equal(res1.notifications[0].link, `/projects/${projectActive.id}/standup`);

      // Kiểm tra socket emit đúng room của userPending
      const emittedToPending = emittedEvents.filter((e) => e.room === `user_${userPending.id}` && e.event === 'DAILY_REMINDER');
      assert.equal(emittedToPending.length, 1);

      // AC2: userSubmitted đã gửi Daily -> tuyệt đối không có thông báo nhắc nhở
      const submittedNotifs = await prisma.notification.findMany({
        where: { userId: userSubmitted.id, type: 'DAILY_REMINDER' }
      });
      assert.equal(submittedNotifs.length, 0);
    });

    await t.test('AC2: Chạy lại lần 2, lần 3 trong cùng ngày (09:05, 09:15) -> Vẫn tối đa 1 thông báo mỗi ngày cho 1 user', async () => {
      const res2 = await checkAndSendDailyReminders({
        prisma,
        io: mockIO,
        now: new Date(`${todayStr}T09:05:00+07:00`),
        targetProjectId: projectActive.id
      });
      assert.equal(res2.createdCount, 0);

      const res3 = await checkAndSendDailyReminders({
        prisma,
        io: mockIO,
        now: new Date(`${todayStr}T09:15:00+07:00`),
        targetProjectId: projectActive.id
      });
      assert.equal(res3.createdCount, 0);

      const totalForPending = await prisma.notification.count({
        where: { userId: userPending.id, type: 'DAILY_REMINDER' }
      });
      assert.equal(totalForPending, 1);
    });

    await t.test('API GET /api/projects/:projectId/daily-reminder/status trả về chính xác trạng thái', async () => {
      const tokenSubmitted = jwt.sign({ userId: userSubmitted.id, email: userSubmitted.email }, jwtSecret);
      const res = await fetch(`${apiBase}/projects/${projectActive.id}/daily-reminder/status`, {
        headers: { Authorization: `Bearer ${tokenSubmitted}` }
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.dailyReminderTime, '09:00');
      assert.equal(body.dailyReminderEnabled, true);
      assert.equal(body.hasActiveSprint, true);
      assert.equal(body.hasSubmittedDailyToday, true);
    });
  } finally {
    if (userPending) await prisma.notification.deleteMany({ where: { userId: userPending.id } }).catch(() => {});
    if (userSubmitted) await prisma.notification.deleteMany({ where: { userId: userSubmitted.id } }).catch(() => {});
    for (const p of [projectActive, projectPlanned]) {
      if (p) {
        await prisma.dailyStandup.deleteMany({ where: { projectId: p.id } }).catch(() => {});
        await prisma.sprint.deleteMany({ where: { projectId: p.id } }).catch(() => {});
        await prisma.projectMember.deleteMany({ where: { projectId: p.id } }).catch(() => {});
        await prisma.project.delete({ where: { id: p.id } }).catch(() => {});
      }
    }
    for (const u of [userPending, userSubmitted]) {
      if (u) await prisma.user.delete({ where: { id: u.id } }).catch(() => {});
    }
    await prisma.$disconnect();
    await new Promise((resolve) => server.close(resolve));
  }
});
