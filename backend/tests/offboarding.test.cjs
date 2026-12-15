/**
 * Unit & Integration Tests cho US110: Offboarding thành viên & Bàn giao công việc (Handoff)
 *
 * Kiểm chứng:
 * 1. Unit tests: validateOffboardPermission (phân quyền PO/SM/self, chặn SM offboard PO, chặn PO duy nhất rời dự án) & normalizeHandoffAssignments
 * 2. AC1: Thành viên còn User Story & Task đang mở -> GET /offboarding/:targetUserId/preview liệt kê đúng các mục chưa DONE/REJECTED & người nhận hợp lệ
 * 3. AC3 Guard: Gọi /confirm khi còn việc chưa bàn giao -> từ chối 400 OPEN_WORK_REMAINING
 * 4. AC2: POST /handoff chuyển assignee sang người tiếp nhận, lưu HandoffLog kèm thời gian & ghi chú, gửi Notification WORK_HANDOFF
 * 5. AC3: POST /confirm chuyển status sang INACTIVE (ngưng hoạt động), giữ nguyên lịch sử đóng góp (DONE stories/tasks, WorkLog, Standup, Comment), thu hồi quyền chỉnh sửa (403)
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

const { prisma } = require('../src/config/prisma');
const offboardingRoutes = require('../src/routes/offboardingRoutes');
const onboardingRoutes = require('../src/routes/onboardingRoutes');
const {
  validateOffboardPermission,
  normalizeHandoffAssignments
} = require('../src/services/offboardingService');

test('US110 Unit: validateOffboardPermission & normalizeHandoffAssignments', () => {
  // Member thường không được offboard người khác
  const forbidden = validateOffboardPermission({
    requesterMember: { role: 'MEMBER', status: 'ACCEPTED' },
    targetMember: { role: 'MEMBER', status: 'ACCEPTED' },
    requesterId: 'u1',
    targetUserId: 'u2',
    activePoCount: 1
  });
  assert.equal(forbidden.allowed, false);
  assert.equal(forbidden.status, 403);

  // SM không được offboard PO
  const smCannotPo = validateOffboardPermission({
    requesterMember: { role: 'SM', status: 'ACCEPTED' },
    targetMember: { role: 'PO', status: 'ACCEPTED' },
    requesterId: 'sm1',
    targetUserId: 'po1',
    activePoCount: 1
  });
  assert.equal(smCannotPo.allowed, false);
  assert.equal(smCannotPo.code, 'CANNOT_OFFBOARD_PO');

  // PO duy nhất không thể rời dự án trước khi chuyển quyền
  const solePo = validateOffboardPermission({
    requesterMember: { role: 'PO', status: 'ACCEPTED' },
    targetMember: { role: 'PO', status: 'ACCEPTED' },
    requesterId: 'po1',
    targetUserId: 'po1',
    activePoCount: 1
  });
  assert.equal(solePo.allowed, false);
  assert.equal(solePo.code, 'SOLE_PO_CANNOT_LEAVE');

  // Thành viên tự khởi tạo rời dự án hợp lệ ở bước preview/request
  const selfLeave = validateOffboardPermission({
    requesterMember: { role: 'MEMBER', status: 'ACCEPTED' },
    targetMember: { role: 'MEMBER', status: 'ACCEPTED' },
    requesterId: 'm1',
    targetUserId: 'm1',
    activePoCount: 1,
    action: 'request'
  });
  assert.equal(selfLeave.allowed, true);
  assert.equal(selfLeave.canAssignRecipients, false);

  // MEMBER không được tự thực hiện handoff giao việc cho thành viên khác -> 403 FORBIDDEN_HANDOFF_ROLE
  const memberCannotHandoff = validateOffboardPermission({
    requesterMember: { role: 'MEMBER', status: 'ACCEPTED' },
    targetMember: { role: 'MEMBER', status: 'ACCEPTED' },
    requesterId: 'm1',
    targetUserId: 'm1',
    activePoCount: 1,
    action: 'handoff'
  });
  assert.equal(memberCannotHandoff.allowed, false);
  assert.equal(memberCannotHandoff.status, 403);
  assert.equal(memberCannotHandoff.code, 'FORBIDDEN_HANDOFF_ROLE');

  // normalizeHandoffAssignments: thiếu người nhận -> MISSING_RECIPIENT
  const missing = normalizeHandoffAssignments({
    openStories: [{ id: 's1', title: 'Story 1', status: 'TODO' }],
    openTasks: [{ id: 't1', title: 'Task 1', status: 'IN_PROGRESS' }],
    assignments: [{ itemType: 'USER_STORY', itemId: 's1', toUserId: 'u2' }],
    targetUserId: 'u1',
    eligibleRecipientIds: new Set(['u2', 'u3'])
  });
  assert.equal(missing.valid, false);
  assert.equal(missing.code, 'MISSING_RECIPIENT');

  // normalizeHandoffAssignments: tự bàn giao cho chính mình -> INVALID_RECIPIENT_SELF
  const selfAssign = normalizeHandoffAssignments({
    openStories: [],
    openTasks: [{ id: 't1', title: 'Task 1', status: 'TODO' }],
    toUserId: 'u1',
    targetUserId: 'u1',
    eligibleRecipientIds: new Set(['u2'])
  });
  assert.equal(selfAssign.valid, false);
  assert.equal(selfAssign.code, 'INVALID_RECIPIENT_SELF');

  // Hợp lệ: phân công riêng cho từng mục kèm ghi chú
  const okPlan = normalizeHandoffAssignments({
    openStories: [{ id: 's1', title: 'Story 1', status: 'TODO' }],
    openTasks: [{ id: 't1', title: 'Task 1', status: 'IN_PROGRESS' }],
    assignments: [
      { itemType: 'USER_STORY', itemId: 's1', toUserId: 'u2' },
      { itemType: 'TASK', itemId: 't1', toUserId: 'u3' }
    ],
    note: 'Đã viết xong API, nhờ tiếp tục phần UI',
    targetUserId: 'u1',
    eligibleRecipientIds: new Set(['u2', 'u3'])
  });
  assert.equal(okPlan.valid, true);
  assert.equal(okPlan.plan.length, 2);
  assert.equal(okPlan.plan[0].toUserId, 'u2');
  assert.equal(okPlan.plan[1].toUserId, 'u3');
  assert.equal(okPlan.plan[1].note, 'Đã viết xong API, nhờ tiếp tục phần UI');
});

test('US110 Integration: AC1, AC2, AC3 Offboarding & Handoff toàn luồng', async (t) => {
  const app = express();
  app.use(express.json());
  app.use('/api', offboardingRoutes);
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
  let leavingUser;
  let recipientUser;
  let selfLeavingSmUser;

  t.after(async () => {
    try {
      if (project) {
        await prisma.handoffLog.deleteMany({ where: { projectId: project.id } });
        await prisma.activityLog.deleteMany({ where: { projectId: project.id } });
        await prisma.notification.deleteMany({ where: { projectId: project.id } });
        await prisma.dailyStandup.deleteMany({ where: { projectId: project.id } });
        await prisma.comment.deleteMany({ where: { userStory: { projectId: project.id } } });
        await prisma.workLog.deleteMany({ where: { task: { userStory: { projectId: project.id } } } });
        await prisma.task.deleteMany({ where: { userStory: { projectId: project.id } } });
        await prisma.userStory.deleteMany({ where: { projectId: project.id } });
        await prisma.sprint.deleteMany({ where: { projectId: project.id } });
        await prisma.projectMember.deleteMany({ where: { projectId: project.id } });
        await prisma.project.deleteMany({ where: { id: project.id } });
      }
      const uIds = [poUser?.id, leavingUser?.id, recipientUser?.id, selfLeavingSmUser?.id].filter(Boolean);
      if (uIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: uIds } } });
      }
    } finally {
      await prisma.$disconnect();
      server.close();
    }
  });

  [poUser, leavingUser, recipientUser, selfLeavingSmUser] = await Promise.all([
    prisma.user.create({
      data: { email: `us110_po_${ts}@example.com`, fullName: 'US110 PO', password: 'hash', role: 'MEMBER' }
    }),
    prisma.user.create({
      data: { email: `us110_leaving_${ts}@example.com`, fullName: 'US110 Leaving Member', password: 'hash', role: 'MEMBER' }
    }),
    prisma.user.create({
      data: { email: `us110_recipient_${ts}@example.com`, fullName: 'US110 Recipient', password: 'hash', role: 'MEMBER' }
    }),
    prisma.user.create({
      data: { email: `us110_sm_${ts}@example.com`, fullName: 'US110 Leaving SM', password: 'hash', role: 'MEMBER' }
    })
  ]);

  project = await prisma.project.create({
    data: {
      name: `US110 Offboarding Project ${ts}`,
      members: {
        create: [
          { userId: poUser.id, role: 'PO', status: 'ACCEPTED', onboardingStatus: 'COMPLETED' },
          { userId: leavingUser.id, role: 'MEMBER', status: 'ACCEPTED', onboardingStatus: 'COMPLETED' },
          { userId: recipientUser.id, role: 'MEMBER', status: 'ACCEPTED', onboardingStatus: 'COMPLETED' },
          { userId: selfLeavingSmUser.id, role: 'SM', status: 'ACCEPTED', onboardingStatus: 'COMPLETED' }
        ]
      }
    }
  });

  sprint = await prisma.sprint.create({
    data: { name: 'Sprint 1 Offboard', status: 'ACTIVE', projectId: project.id }
  });

  const [openStory, doneStory] = await Promise.all([
    prisma.userStory.create({
      data: { title: 'US Đang Mở Cần Bàn Giao', status: 'IN_PROGRESS', projectId: project.id, sprintId: sprint.id, assigneeId: leavingUser.id }
    }),
    prisma.userStory.create({
      data: { title: 'US Đã Hoàn Thành Trước Đó', status: 'DONE', projectId: project.id, sprintId: sprint.id, assigneeId: leavingUser.id }
    })
  ]);

  const [openTask, doneTask] = await Promise.all([
    prisma.task.create({
      data: { title: 'Task Đang Làm Cần Bàn Giao', status: 'IN_PROGRESS', storyId: openStory.id, assigneeId: leavingUser.id }
    }),
    prisma.task.create({
      data: { title: 'Task Đã Done', status: 'DONE', storyId: doneStory.id, assigneeId: leavingUser.id }
    })
  ]);

  // Tạo dữ liệu lịch sử đóng góp cho leavingUser (WorkLog, Standup, Comment)
  await Promise.all([
    prisma.workLog.create({ data: { taskId: doneTask.id, userId: leavingUser.id, hours: 4.5, note: 'Hoàn tất API' } }),
    prisma.dailyStandup.create({
      data: {
        userId: leavingUser.id,
        sprintId: sprint.id,
        projectId: project.id,
        yesterdayWork: 'Làm xong task done',
        todayPlan: 'Chuẩn bị bàn giao',
        blockers: 'Không có'
      }
    }),
    prisma.comment.create({ data: { content: 'Đã push branch feature', userId: leavingUser.id, userStoryId: openStory.id } })
  ]);

  const poToken = jwt.sign({ id: poUser.id, userId: poUser.id, role: 'MEMBER' }, jwtSecret);
  const leavingToken = jwt.sign({ id: leavingUser.id, userId: leavingUser.id, role: 'MEMBER' }, jwtSecret);
  const smToken = jwt.sign({ id: selfLeavingSmUser.id, userId: selfLeavingSmUser.id, role: 'MEMBER' }, jwtSecret);

  // Thành viên thường preview -> canAssignRecipients === false; không tự chuyển task cho người khác được
  const memberPreviewRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${leavingUser.id}/preview`, {
    headers: { Authorization: `Bearer ${leavingToken}` }
  });
  assert.equal(memberPreviewRes.status, 200);
  const memberPreviewData = await memberPreviewRes.json();
  assert.equal(memberPreviewData.canAssignRecipients, false);
  assert.equal(memberPreviewData.hasOpenWork, true);

  // Thành viên thường thử gọi POST /handoff -> bị chặn 403 FORBIDDEN_HANDOFF_ROLE
  const memberHandoffAttemptRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${leavingUser.id}/handoff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${leavingToken}` },
    body: JSON.stringify({ toUserId: recipientUser.id, note: 'Tự chuyển' })
  });
  assert.equal(memberHandoffAttemptRes.status, 403);
  const memberHandoffAttemptBody = await memberHandoffAttemptRes.json();
  assert.equal(memberHandoffAttemptBody.code, 'FORBIDDEN_HANDOFF_ROLE');

  // Thành viên gửi yêu cầu rời dự án -> tạo thông báo OFFBOARD_REQUEST gửi PO & SM và hiện trong pendingRequests
  const reqRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${leavingUser.id}/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${leavingToken}` },
    body: JSON.stringify({ reason: 'Bận lịch thực tập', note: 'Đã xong phần API trên branch' })
  });
  assert.equal(reqRes.status, 200);
  const poRequestNotifs = await prisma.notification.findMany({
    where: { projectId: project.id, userId: poUser.id, type: 'OFFBOARD_REQUEST' }
  });
  assert.equal(poRequestNotifs.length, 1);

  const historyPendingRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/history`, {
    headers: { Authorization: `Bearer ${poToken}` }
  });
  assert.equal(historyPendingRes.status, 200);
  const historyPendingData = await historyPendingRes.json();
  assert.equal(historyPendingData.pendingRequests.length, 1);
  assert.equal(historyPendingData.pendingRequests[0].userId, leavingUser.id);
  assert.equal(historyPendingData.pendingRequests[0].totalOpenItems, 2);

  // AC1: PO/SM khởi tạo offboard -> canAssignRecipients === true, liệt kê đầy đủ công việc đang mở (không gồm DONE) và người nhận thay thế
  const previewRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${leavingUser.id}/preview`, {
    headers: { Authorization: `Bearer ${poToken}` }
  });
  assert.equal(previewRes.status, 200);
  const previewData = await previewRes.json();
  assert.equal(previewData.canAssignRecipients, true);
  assert.equal(previewData.hasPendingRequest, true);
  assert.equal(previewData.hasOpenWork, true);
  assert.equal(previewData.openStories.length, 1);
  assert.equal(previewData.openStories[0].id, openStory.id);
  assert.equal(previewData.openTasks.length, 1);
  assert.equal(previewData.openTasks[0].id, openTask.id);
  assert.ok(previewData.eligibleRecipients.some((r) => r.userId === recipientUser.id));

  // Thử confirm khi chưa bàn giao -> bị chặn 400 OPEN_WORK_REMAINING
  const confirmPrematureRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${leavingUser.id}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${poToken}` },
    body: JSON.stringify({ reason: 'Rời nhóm' })
  });
  assert.equal(confirmPrematureRes.status, 400);
  const prematureBody = await confirmPrematureRes.json();
  assert.equal(prematureBody.code, 'OPEN_WORK_REMAINING');

  // AC2: Xác nhận Handoff -> chuyển assignee sang người tiếp nhận, ghi HandoffLog kèm thời gian và ghi chú
  const handoffNote = 'Đã hoàn thành 70%, nhờ bạn làm nốt phần tích hợp UI.';
  const handoffRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${leavingUser.id}/handoff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${poToken}` },
    body: JSON.stringify({
      assignments: [
        { itemType: 'USER_STORY', itemId: openStory.id, toUserId: recipientUser.id },
        { itemType: 'TASK', itemId: openTask.id, toUserId: recipientUser.id }
      ],
      note: handoffNote
    })
  });
  assert.equal(handoffRes.status, 200);
  const handoffData = await handoffRes.json();
  assert.equal(handoffData.handedOffCount, 2);
  assert.equal(handoffData.remainingOpenItems, 0);
  assert.equal(handoffData.handoffLogs[0].note, handoffNote);
  assert.ok(handoffData.handoffLogs[0].handedOffAt);

  // Kiểm tra DB: assignee đã đổi trên openStory & openTask; doneStory & doneTask vẫn giữ assignee cũ (lịch sử)
  const [updatedOpenStory, updatedOpenTask, preservedDoneStory, preservedDoneTask] = await Promise.all([
    prisma.userStory.findUnique({ where: { id: openStory.id } }),
    prisma.task.findUnique({ where: { id: openTask.id } }),
    prisma.userStory.findUnique({ where: { id: doneStory.id } }),
    prisma.task.findUnique({ where: { id: doneTask.id } })
  ]);
  assert.equal(updatedOpenStory.assigneeId, recipientUser.id);
  assert.equal(updatedOpenTask.assigneeId, recipientUser.id);
  assert.equal(preservedDoneStory.assigneeId, leavingUser.id);
  assert.equal(preservedDoneTask.assigneeId, leavingUser.id);

  // Notification WORK_HANDOFF gửi tới recipientUser
  const handoffNotifs = await prisma.notification.findMany({
    where: { projectId: project.id, userId: recipientUser.id, type: 'WORK_HANDOFF' }
  });
  assert.equal(handoffNotifs.length, 1);

  // AC3: Xác nhận Offboard -> status = INACTIVE, giữ nguyên lịch sử đóng góp, thu hồi quyền chỉnh sửa
  const confirmRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${leavingUser.id}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${poToken}` },
    body: JSON.stringify({ reason: 'Chuyển sang team mới' })
  });
  assert.equal(confirmRes.status, 200);
  const confirmData = await confirmRes.json();
  assert.equal(confirmData.member.status, 'INACTIVE');
  assert.equal(confirmData.member.offboardReason, 'Chuyển sang team mới');
  assert.ok(confirmData.member.offboardedAt);

  // Lịch sử đóng góp vẫn còn nguyên vẹn
  assert.equal(confirmData.contributionSummary.doneStoriesCount, 1);
  assert.equal(confirmData.contributionSummary.doneTasksCount, 1);
  assert.equal(confirmData.contributionSummary.totalWorkLogHours, 4.5);
  assert.equal(confirmData.contributionSummary.standupsCount, 1);
  assert.equal(confirmData.contributionSummary.commentsCount, 1);

  // Quyền truy cập/chỉnh sửa của leavingUser trong dự án đã bị thu hồi (403)
  const revokedOnboardingRes = await fetch(`${apiBase}/projects/${project.id}/onboarding`, {
    headers: { Authorization: `Bearer ${leavingToken}` }
  });
  assert.equal(revokedOnboardingRes.status, 403);

  const revokedPreviewRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${recipientUser.id}/preview`, {
    headers: { Authorization: `Bearer ${leavingToken}` }
  });
  assert.equal(revokedPreviewRes.status, 403);

  // Thành viên tự rời dự án (self-offboard bởi SM không còn việc mở) -> thành công và thông báo cho PO
  const smSelfConfirmRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/${selfLeavingSmUser.id}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${smToken}` },
    body: JSON.stringify({ reason: 'Hoàn thành nhiệm kỳ SM' })
  });
  assert.equal(smSelfConfirmRes.status, 200);
  const smSelfData = await smSelfConfirmRes.json();
  assert.equal(smSelfData.member.status, 'INACTIVE');

  // Lịch sử offboarding & handoff
  const historyRes = await fetch(`${apiBase}/projects/${project.id}/offboarding/history`, {
    headers: { Authorization: `Bearer ${poToken}` }
  });
  assert.equal(historyRes.status, 200);
  const historyData = await historyRes.json();
  assert.equal(historyData.offboardedMembers.length, 2);
  assert.equal(historyData.handoffLogs.length, 2);
});
