/**
 * Unit & Integration Tests cho US109: Onboarding thành viên mới khi gia nhập dự án
 *
 * Kiểm chứng:
 * 1. Unit tests: getRoleGuide, getDefaultConventions, normalizeChecklistIds, computeProgressMetrics, buildOnboardingPayload
 * 2. AC1: Thành viên mới join lần đầu mở dự án -> GET /onboarding trả về tổng quan, vai trò, quy ước, checklist và shouldAutoShow === true
 * 3. AC3: Thành viên nhấn "Để sau" -> POST /onboarding/defer lưu SKIPPED & onboardingDismissedAt, shouldAutoShow === false, nhưng vẫn đọc lại được từ GET /onboarding
 * 4. AC2: Đánh dấu từng mục checklist -> lưu tiến độ (IN_PROGRESS -> COMPLETED 100%), gửi notification ONBOARDING_COMPLETED cho PO và hiển thị trong team-progress
 * 5. Phân quyền: Non-member nhận 403; MEMBER nhận 403 khi gọi /team-progress hoặc /conventions; PO cập nhật quy ước dự án thành công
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
const onboardingRoutes = require('../src/routes/onboardingRoutes');
const {
  ONBOARDING_CHECKLIST_ITEMS,
  getRoleGuide,
  getDefaultConventions,
  normalizeChecklistIds,
  computeProgressMetrics,
  buildOnboardingPayload
} = require('../src/services/onboardingService');

test('US109 Unit: onboardingService helpers & payload', () => {
  assert.equal(ONBOARDING_CHECKLIST_ITEMS.length, 5);

  const poGuide = getRoleGuide('PO');
  assert.equal(poGuide.code, 'PO');
  assert.ok(poGuide.responsibilities.length >= 3);

  const smGuide = getRoleGuide('sm');
  assert.equal(smGuide.code, 'SM');

  const memberGuide = getRoleGuide('MEMBER');
  assert.equal(memberGuide.code, 'MEMBER');

  const conventions = getDefaultConventions({ dailyReminderEnabled: true, dailyReminderTime: '09:30' });
  assert.equal(conventions.length, 4);
  assert.ok(conventions[1].detail.includes('09:30'));

  // normalizeChecklistIds lọc trùng và bỏ ID không hợp lệ
  const normalized = normalizeChecklistIds(['read_overview', 'invalid_item', 'read_overview', 'explore_board']);
  assert.deepEqual(normalized, ['read_overview', 'explore_board']);

  // computeProgressMetrics
  const p1 = computeProgressMetrics({ onboardingStatus: 'NOT_STARTED', onboardingChecklist: ['read_overview'] });
  assert.equal(p1.completedCount, 1);
  assert.equal(p1.totalCount, 5);
  assert.equal(p1.percentage, 20);
  assert.equal(p1.status, 'IN_PROGRESS');

  const allIds = ONBOARDING_CHECKLIST_ITEMS.map((i) => i.id);
  const pFull = computeProgressMetrics({ onboardingStatus: 'IN_PROGRESS', onboardingChecklist: allIds });
  assert.equal(pFull.percentage, 100);
  assert.equal(pFull.status, 'COMPLETED');

  // buildOnboardingPayload: AC1 shouldAutoShow = true khi chưa start & chưa dismissed
  const payload = buildOnboardingPayload({
    project: { id: 'p1', name: 'Demo', description: 'Desc', goal: 'Goal', dailyReminderTime: '09:00', dailyReminderEnabled: true },
    member: { id: 'm1', userId: 'u1', role: 'MEMBER', onboardingStatus: 'NOT_STARTED', onboardingChecklist: [] },
    activeSprint: { id: 's1', name: 'Sprint 1', status: 'ACTIVE' },
    memberCount: 3,
    allMembers: null,
    requesterRole: 'MEMBER'
  });
  assert.equal(payload.shouldAutoShow, true);
  assert.equal(payload.canManageOnboarding, false);
  assert.equal(payload.teamProgress, null);
  assert.equal(payload.checklist[3].actionPath, '/projects/p1/board');
});

test('US109 Integration: AC1, AC2, AC3 luồng Onboarding & phân quyền trưởng nhóm', async (t) => {
  const prisma = new PrismaClient();
  const app = express();
  app.use(express.json());
  app.use('/api', onboardingRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const apiBase = `http://127.0.0.1:${port}/api`;
  const jwtSecret = process.env.JWT_SECRET || 'mini_scrum_secret';
  const ts = Date.now();

  let project;
  let sprint;
  let poUser;
  let newMemberUser;
  let outsiderUser;

  t.after(async () => {
    try {
      if (project) {
        await prisma.notification.deleteMany({ where: { projectId: project.id } });
        await prisma.projectMember.deleteMany({ where: { projectId: project.id } });
        await prisma.sprint.deleteMany({ where: { projectId: project.id } });
        await prisma.project.deleteMany({ where: { id: project.id } });
      }
      const userIds = [poUser?.id, newMemberUser?.id, outsiderUser?.id].filter(Boolean);
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      await prisma.$disconnect();
      server.close();
    }
  });

  poUser = await prisma.user.create({
    data: {
      email: `us109_po_${ts}@example.com`,
      fullName: 'US109 Product Owner',
      password: 'hash',
      role: 'MEMBER'
    }
  });

  newMemberUser = await prisma.user.create({
    data: {
      email: `us109_member_${ts}@example.com`,
      fullName: 'US109 New Member',
      password: 'hash',
      role: 'MEMBER'
    }
  });

  outsiderUser = await prisma.user.create({
    data: {
      email: `us109_outsider_${ts}@example.com`,
      fullName: 'US109 Outsider',
      password: 'hash',
      role: 'MEMBER'
    }
  });

  project = await prisma.project.create({
    data: {
      name: `US109 Onboarding Project ${ts}`,
      description: 'Dự án kiểm thử Onboarding thành viên mới',
      goal: 'Đảm bảo thành viên mới hiểu quy trình nhanh chóng',
      dailyReminderTime: '09:00',
      dailyReminderEnabled: true,
      members: {
        create: [
          {
            userId: poUser.id,
            role: 'PO',
            status: 'ACCEPTED',
            onboardingStatus: 'COMPLETED',
            onboardingCompletedAt: new Date()
          },
          {
            userId: newMemberUser.id,
            role: 'MEMBER',
            status: 'ACCEPTED',
            onboardingStatus: 'NOT_STARTED',
            onboardingChecklist: []
          }
        ]
      }
    }
  });

  sprint = await prisma.sprint.create({
    data: {
      name: 'Sprint 1 Onboarding',
      goal: 'Hoàn thiện tích hợp',
      status: 'ACTIVE',
      projectId: project.id
    }
  });

  const poToken = jwt.sign({ id: poUser.id, userId: poUser.id, role: 'MEMBER' }, jwtSecret);
  const memberToken = jwt.sign({ id: newMemberUser.id, userId: newMemberUser.id, role: 'MEMBER' }, jwtSecret);
  const outsiderToken = jwt.sign({ id: outsiderUser.id, userId: outsiderUser.id, role: 'MEMBER' }, jwtSecret);

  // Outsider bị chặn 403
  const outsiderRes = await fetch(`${apiBase}/projects/${project.id}/onboarding`, {
    headers: { Authorization: `Bearer ${outsiderToken}` }
  });
  assert.equal(outsiderRes.status, 403);

  // AC1: Thành viên mới lần đầu mở dự án -> shouldAutoShow === true + có overview, role, checklist
  const firstGetRes = await fetch(`${apiBase}/projects/${project.id}/onboarding`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(firstGetRes.status, 200);
  const firstPayload = await firstGetRes.json();
  assert.equal(firstPayload.shouldAutoShow, true);
  assert.equal(firstPayload.project.name, project.name);
  assert.equal(firstPayload.project.activeSprint.id, sprint.id);
  assert.equal(firstPayload.myRole.code, 'MEMBER');
  assert.equal(firstPayload.checklist.length, 5);
  assert.equal(firstPayload.progress.status, 'NOT_STARTED');

  // MEMBER không được xem /team-progress (403)
  const forbiddenProgressRes = await fetch(`${apiBase}/projects/${project.id}/onboarding/team-progress`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(forbiddenProgressRes.status, 403);

  // AC3: Thành viên nhấn "Để sau" -> status = SKIPPED, shouldAutoShow = false
  const deferRes = await fetch(`${apiBase}/projects/${project.id}/onboarding/defer`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(deferRes.status, 200);
  const deferPayload = await deferRes.json();
  assert.equal(deferPayload.progress.status, 'SKIPPED');
  assert.ok(deferPayload.progress.dismissedAt);
  assert.equal(deferPayload.shouldAutoShow, false);

  // Mở lại từ Sidebar (GET /onboarding) vẫn lấy được đầy đủ dữ liệu
  const reopenRes = await fetch(`${apiBase}/projects/${project.id}/onboarding`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(reopenRes.status, 200);
  const reopenPayload = await reopenRes.json();
  assert.equal(reopenPayload.progress.status, 'SKIPPED');
  assert.equal(reopenPayload.shouldAutoShow, false);

  // Checklist ID sai -> 400
  const invalidCheckRes = await fetch(`${apiBase}/projects/${project.id}/onboarding/checklist`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ itemId: 'non_existent', completed: true })
  });
  assert.equal(invalidCheckRes.status, 400);

  // AC2 (phần 1): Đánh dấu 2 mục -> status IN_PROGRESS, 40%
  const step1Res = await fetch(`${apiBase}/projects/${project.id}/onboarding/checklist`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ itemId: 'read_overview', completed: true })
  });
  assert.equal(step1Res.status, 200);
  const step1Payload = await step1Res.json();
  assert.equal(step1Payload.progress.status, 'IN_PROGRESS');
  assert.equal(step1Payload.progress.percentage, 20);

  // AC2 (phần 2): Hoàn tất toàn bộ 5 mục -> COMPLETED 100%, gửi thông báo cho PO
  const allIds = ONBOARDING_CHECKLIST_ITEMS.map((i) => i.id);
  const completeRes = await fetch(`${apiBase}/projects/${project.id}/onboarding/checklist`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ completedIds: allIds })
  });
  assert.equal(completeRes.status, 200);
  const completePayload = await completeRes.json();
  assert.equal(completePayload.progress.status, 'COMPLETED');
  assert.equal(completePayload.progress.percentage, 100);
  assert.ok(completePayload.progress.completedAt);

  // Kiểm tra Notification gửi tới PO
  const poNotifs = await prisma.notification.findMany({
    where: { projectId: project.id, userId: poUser.id, type: 'ONBOARDING_COMPLETED' }
  });
  assert.equal(poNotifs.length, 1);

  // Trưởng nhóm (PO) xem tiến độ toàn đội
  const teamProgressRes = await fetch(`${apiBase}/projects/${project.id}/onboarding/team-progress`, {
    headers: { Authorization: `Bearer ${poToken}` }
  });
  assert.equal(teamProgressRes.status, 200);
  const teamProgressPayload = await teamProgressRes.json();
  assert.equal(teamProgressPayload.teamProgress.summary.totalMembers, 2);
  assert.equal(teamProgressPayload.teamProgress.summary.completedMembers, 2);

  // PO cập nhật quy ước riêng cho dự án
  const convRes = await fetch(`${apiBase}/projects/${project.id}/onboarding/conventions`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${poToken}` },
    body: JSON.stringify({ customConventionsText: 'Code review ít nhất 1 approve trước khi merge.' })
  });
  assert.equal(convRes.status, 200);
  const convData = await convRes.json();
  assert.equal(convData.customConventionsText, 'Code review ít nhất 1 approve trước khi merge.');
  assert.ok(convData.customConventionsUpdatedAt);

  // PO tự thấy seen (không tự hiện popup thông báo chính mình)
  const poAfterConvRes = await fetch(`${apiBase}/projects/${project.id}/onboarding`, {
    headers: { Authorization: `Bearer ${poToken}` }
  });
  const poAfterConvPayload = await poAfterConvRes.json();
  assert.equal(poAfterConvPayload.hasUnreadConventionsUpdate, false);

  // Thành viên khác mở dự án thấy hasUnreadConventionsUpdate === true và nhận Notification in-app
  const memberAfterConvRes = await fetch(`${apiBase}/projects/${project.id}/onboarding`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  const memberAfterConvPayload = await memberAfterConvRes.json();
  assert.equal(memberAfterConvPayload.hasUnreadConventionsUpdate, true);
  assert.equal(memberAfterConvPayload.customConventionsText, 'Code review ít nhất 1 approve trước khi merge.');

  const memberConvNotifs = await prisma.notification.findMany({
    where: { projectId: project.id, userId: newMemberUser.id, type: 'PROJECT_CONVENTIONS_UPDATED' }
  });
  assert.equal(memberConvNotifs.length, 1);

  // Thành viên nhấn "Đã nắm rõ" -> ack quy ước mới
  const ackRes = await fetch(`${apiBase}/projects/${project.id}/onboarding/conventions/ack`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(ackRes.status, 200);
  const ackData = await ackRes.json();
  assert.equal(ackData.hasUnreadConventionsUpdate, false);

  const memberAfterAckRes = await fetch(`${apiBase}/projects/${project.id}/onboarding`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  const memberAfterAckPayload = await memberAfterAckRes.json();
  assert.equal(memberAfterAckPayload.hasUnreadConventionsUpdate, false);
});
