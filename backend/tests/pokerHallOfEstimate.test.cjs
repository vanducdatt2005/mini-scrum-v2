/**
 * Unit & Integration Tests cho US40: Hall of Estimate (Bảng xếp hạng vui theo Sprint)
 *
 * Kiểm chứng:
 * 1. Unit tests: parseNumericVote, calculateNumericMedian (loại bỏ lá đặc biệt), buildHallOfEstimate
 * 2. AC1: Nhiều phiên Poker CLOSED trong Sprint -> rank theo số lần vote = trung vị; ghi rõ "không ảnh hưởng điểm môn"
 * 3. AC2: Member thường -> chỉ thấy nickname/avatar đã chọn trong Project (không lộ email, tên thật, role, điểm số)
 * 4. API PATCH /api/projects/:projectId/poker/profile: Cập nhật nickname & projectAvatar
 * 5. Security: Người ngoài Project bị từ chối 403
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const jwt = require('jsonwebtoken');

// Nạp backend/.env nếu chạy trực tiếp từ root hoặc backend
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
const pokerLeaderboardRoutes = require('../src/routes/pokerLeaderboardRoutes');
const {
  parseNumericVote,
  calculateNumericMedian,
  persistPokerRoundVotes,
  buildHallOfEstimate
} = require('../src/services/pokerLeaderboardService');

test('US40 Unit: parseNumericVote & calculateNumericMedian bỏ qua lá đặc biệt', () => {
  assert.equal(parseNumericVote('5'), 5);
  assert.equal(parseNumericVote('13'), 13);
  assert.equal(parseNumericVote('☕'), null);
  assert.equal(parseNumericVote('🚀'), null);
  assert.equal(parseNumericVote('🐛'), null);
  assert.equal(parseNumericVote('?'), null);

  assert.equal(calculateNumericMedian(['3', '5', '8', '☕', '🚀']), 5);
  assert.equal(calculateNumericMedian(['3', '5', '5', '8', '?']), 5);
  assert.equal(calculateNumericMedian(['3', '8']), 5.5);
  assert.equal(calculateNumericMedian(['☕', '🚀']), null);
});

test('US40 Unit: buildHallOfEstimate xếp hạng theo số lần trúng trung vị và ẩn thông tin nhạy cảm (AC1 & AC2)', () => {
  const members = [
    {
      id: 'pm_1',
      userId: 'u_1',
      nickname: 'Cú Đêm',
      projectAvatar: '🦉',
      user: { id: 'u_1', fullName: 'Nguyễn Văn Thật', avatar: '/uploads/real1.jpg' }
    },
    {
      id: 'pm_2',
      userId: 'u_2',
      nickname: 'Thần Bài',
      projectAvatar: '🦊',
      user: { id: 'u_2', fullName: 'Trần Thị B', avatar: '/uploads/real2.jpg' }
    },
    {
      id: 'pm_3',
      userId: 'u_3',
      nickname: null,
      projectAvatar: null,
      user: { id: 'u_3', fullName: 'Lê Văn C', avatar: '/uploads/real3.jpg' }
    }
  ];

  const closedRooms = [
    {
      id: 'room_1',
      roomCode: 'PKR-001',
      name: 'Poker Story 1',
      medianPoints: 5,
      finalPoints: 5,
      userStory: { id: 'st_1', title: 'Story 1', storyPoints: 5 },
      votes: [
        { userId: 'u_1', voteValue: '5', numericVal: 5, hitMedian: true },
        { userId: 'u_2', voteValue: '8', numericVal: 8, hitMedian: false },
        { userId: 'u_3', voteValue: '3', numericVal: 3, hitMedian: false }
      ]
    },
    {
      id: 'room_2',
      roomCode: 'PKR-002',
      name: 'Poker Story 2',
      medianPoints: 8,
      finalPoints: 8,
      userStory: { id: 'st_2', title: 'Story 2', storyPoints: 8 },
      votes: [
        { userId: 'u_1', voteValue: '8', numericVal: 8, hitMedian: true },
        { userId: 'u_2', voteValue: '8', numericVal: 8, hitMedian: true },
        { userId: 'u_3', voteValue: '☕', numericVal: null, hitMedian: false }
      ]
    }
  ];

  const { leaderboard, recentClosedSessions } = buildHallOfEstimate({
    members,
    closedRooms,
    requesterUserId: 'u_3',
    requesterRole: 'MEMBER'
  });

  assert.equal(leaderboard.length, 3);
  assert.equal(leaderboard[0].nickname, 'Cú Đêm');
  assert.equal(leaderboard[0].avatar, '🦉');
  assert.equal(leaderboard[0].medianHits, 2);
  assert.equal(leaderboard[0].rank, 1);

  assert.equal(leaderboard[1].nickname, 'Thần Bài');
  assert.equal(leaderboard[1].avatar, '🦊');
  assert.equal(leaderboard[1].medianHits, 1);
  assert.equal(leaderboard[1].rank, 2);

  assert.equal(leaderboard[2].nickname, 'Lê Văn C');
  assert.equal(leaderboard[2].medianHits, 0);
  assert.equal(leaderboard[2].isMe, true);

  // AC2: Không rò rỉ email, fullName thật (khi có nickname), userId hay role
  const serialized = JSON.stringify(leaderboard);
  assert.equal(serialized.includes('Nguyễn Văn Thật'), false);
  assert.equal(serialized.includes('Trần Thị B'), false);
  assert.equal(leaderboard[0].userId, undefined);
  assert.equal(leaderboard[0].email, undefined);
  assert.equal(leaderboard[0].role, undefined);

  assert.equal(recentClosedSessions.length, 2);
  assert.deepEqual(recentClosedSessions[0].winnersNicknames, ['Cú Đêm']);
});

test('US40 Integration: Hall of Estimate API & Nickname/Avatar Project (AC1 & AC2)', async (t) => {
  const prisma = new PrismaClient();
  const app = express();
  app.use(express.json());
  app.use('/api', pokerLeaderboardRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const apiBase = `http://127.0.0.1:${port}/api`;
  const jwtSecret = process.env.JWT_SECRET || 'mini_scrum_secret';
  const ts = Date.now();

  let project;
  let sprint1;
  let sprint2;
  let story1;
  let story2;
  let storyActive;
  let storyOtherSprint;
  let userPO;
  let userMember1;
  let userMember2;
  let userOutsider;

  try {
    // 1. Tạo users
    userPO = await prisma.user.create({
      data: {
        email: `us40_po_${ts}@example.com`,
        password: 'hash',
        fullName: 'Real Name PO',
        avatar: '/uploads/po-real.png',
        role: 'MEMBER'
      }
    });
    userMember1 = await prisma.user.create({
      data: {
        email: `us40_m1_${ts}@example.com`,
        password: 'hash',
        fullName: 'Real Name Member 1',
        avatar: '/uploads/m1-real.png',
        role: 'MEMBER'
      }
    });
    userMember2 = await prisma.user.create({
      data: {
        email: `us40_m2_${ts}@example.com`,
        password: 'hash',
        fullName: 'Real Name Member 2',
        avatar: '/uploads/m2-real.png',
        role: 'MEMBER'
      }
    });
    userOutsider = await prisma.user.create({
      data: {
        email: `us40_out_${ts}@example.com`,
        password: 'hash',
        fullName: 'Outsider',
        role: 'MEMBER'
      }
    });

    // 2. Tạo Project & Members với Nickname / Avatar riêng trong Project
    project = await prisma.project.create({
      data: { name: `US40 Poker Project ${ts}` }
    });

    await prisma.projectMember.createMany({
      data: [
        {
          userId: userPO.id,
          projectId: project.id,
          role: 'PO',
          status: 'ACCEPTED',
          nickname: 'Boss Mèo',
          projectAvatar: '🐱'
        },
        {
          userId: userMember1.id,
          projectId: project.id,
          role: 'MEMBER',
          status: 'ACCEPTED',
          nickname: 'Siêu Nhân Số',
          projectAvatar: '🚀'
        },
        {
          userId: userMember2.id,
          projectId: project.id,
          role: 'MEMBER',
          status: 'ACCEPTED',
          nickname: 'Cú Đêm',
          projectAvatar: '🦉'
        }
      ]
    });

    // 3. Tạo 2 Sprint & Stories
    sprint1 = await prisma.sprint.create({
      data: { name: 'Sprint 1', status: 'ACTIVE', projectId: project.id }
    });
    sprint2 = await prisma.sprint.create({
      data: { name: 'Sprint 2', status: 'PLANNED', projectId: project.id }
    });

    story1 = await prisma.userStory.create({
      data: { title: 'US 1', projectId: project.id, sprintId: sprint1.id }
    });
    story2 = await prisma.userStory.create({
      data: { title: 'US 2', projectId: project.id, sprintId: sprint1.id }
    });
    storyActive = await prisma.userStory.create({
      data: { title: 'US Active Room', projectId: project.id, sprintId: sprint1.id }
    });
    storyOtherSprint = await prisma.userStory.create({
      data: { title: 'US Sprint 2', projectId: project.id, sprintId: sprint2.id }
    });

    // 4. Tạo 2 phòng CLOSED + 1 phòng ACTIVE trong Sprint 1 + 1 phòng CLOSED ở Sprint 2
    const room1 = await prisma.pokerRoom.create({
      data: {
        roomCode: `PKR-T1-${ts}`,
        name: 'Poker 1',
        status: 'CLOSED',
        storyId: story1.id,
        projectId: project.id,
        sprintId: sprint1.id,
        finalPoints: 5,
        closedAt: new Date(),
        createdById: userPO.id
      }
    });
    await persistPokerRoundVotes(prisma, room1.roomCode, [
      { userId: userMember1.id, hasVoted: true, vote: '5' },
      { userId: userMember2.id, hasVoted: true, vote: '8' },
      { userId: userPO.id, hasVoted: true, vote: '3' }
    ]);

    const room2 = await prisma.pokerRoom.create({
      data: {
        roomCode: `PKR-T2-${ts}`,
        name: 'Poker 2',
        status: 'CLOSED',
        storyId: story2.id,
        projectId: project.id,
        sprintId: sprint1.id,
        finalPoints: 8,
        closedAt: new Date(),
        createdById: userPO.id
      }
    });
    await persistPokerRoundVotes(prisma, room2.roomCode, [
      { userId: userMember1.id, hasVoted: true, vote: '8' },
      { userId: userMember2.id, hasVoted: true, vote: '8' },
      { userId: userPO.id, hasVoted: true, vote: '☕' }
    ]);

    const roomActive = await prisma.pokerRoom.create({
      data: {
        roomCode: `PKR-ACT-${ts}`,
        name: 'Poker Active',
        status: 'ACTIVE',
        storyId: storyActive.id,
        projectId: project.id,
        sprintId: sprint1.id,
        createdById: userPO.id
      }
    });
    await persistPokerRoundVotes(prisma, roomActive.roomCode, [
      { userId: userPO.id, hasVoted: true, vote: '13' },
      { userId: userMember2.id, hasVoted: true, vote: '13' },
      { userId: userMember1.id, hasVoted: true, vote: '1' }
    ]);

    const roomSprint2 = await prisma.pokerRoom.create({
      data: {
        roomCode: `PKR-S2-${ts}`,
        name: 'Poker Sprint 2',
        status: 'CLOSED',
        storyId: storyOtherSprint.id,
        projectId: project.id,
        sprintId: sprint2.id,
        finalPoints: 3,
        closedAt: new Date(),
        createdById: userPO.id
      }
    });
    await persistPokerRoundVotes(prisma, roomSprint2.roomCode, [
      { userId: userPO.id, hasVoted: true, vote: '3' }
    ]);

    const tokenMember1 = jwt.sign({ userId: userMember1.id, email: userMember1.email }, jwtSecret);
    const tokenMember2 = jwt.sign({ userId: userMember2.id, email: userMember2.email }, jwtSecret);
    const tokenOutsider = jwt.sign({ userId: userOutsider.id, email: userOutsider.email }, jwtSecret);

    await t.test('AC1 & AC2: Member thường xem Hall of Estimate chỉ thấy nickname/avatar Project & ghi rõ không ảnh hưởng điểm môn', async () => {
      const res = await fetch(`${apiBase}/projects/${project.id}/poker/hall-of-estimate?sprintId=${sprint1.id}`, {
        headers: { Authorization: `Bearer ${tokenMember1}` }
      });
      assert.equal(res.status, 200);
      const body = await res.json();

      assert.equal(body.title, 'Hall of Estimate');
      assert.equal(body.academicImpact, false);
      assert.ok(body.disclaimer.toLowerCase().includes('không ảnh hưởng điểm môn'));
      assert.equal(body.totalClosedSessions, 2, 'Chỉ tính 2 phiên Poker CLOSED trong Sprint 1 (bỏ ACTIVE và Sprint 2)');

      assert.equal(body.leaderboard.length, 3);
      assert.equal(body.leaderboard[0].nickname, 'Siêu Nhân Số');
      assert.equal(body.leaderboard[0].avatar, '🚀');
      assert.equal(body.leaderboard[0].medianHits, 2);
      assert.equal(body.leaderboard[0].isMe, true);

      assert.equal(body.leaderboard[1].nickname, 'Cú Đêm');
      assert.equal(body.leaderboard[1].avatar, '🦉');
      assert.equal(body.leaderboard[1].medianHits, 1);

      assert.equal(body.leaderboard[2].nickname, 'Boss Mèo');
      assert.equal(body.leaderboard[2].avatar, '🐱');
      assert.equal(body.leaderboard[2].medianHits, 0);

      // AC2: Không chứa tên thật, email hay avatar gốc của tài khoản khi đã chọn trong Project
      const jsonStr = JSON.stringify(body.leaderboard);
      assert.equal(jsonStr.includes('Real Name PO'), false);
      assert.equal(jsonStr.includes('Real Name Member 1'), false);
      assert.equal(jsonStr.includes('Real Name Member 2'), false);
      assert.equal(jsonStr.includes('@example.com'), false);
      assert.equal(jsonStr.includes('po-real.png'), false);
    });

    await t.test('AC2: Member tự đổi nickname & avatar trong Project', async () => {
      const patchRes = await fetch(`${apiBase}/projects/${project.id}/poker/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenMember2}`
        },
        body: JSON.stringify({ nickname: 'Ninja Ẩn Danh', projectAvatar: '🥷' })
      });
      assert.equal(patchRes.status, 200);

      const res = await fetch(`${apiBase}/projects/${project.id}/poker/hall-of-estimate?sprintId=${sprint1.id}`, {
        headers: { Authorization: `Bearer ${tokenMember1}` }
      });
      const body = await res.json();
      const updatedM2 = body.leaderboard.find((x) => x.medianHits === 1);
      assert.equal(updatedM2.nickname, 'Ninja Ẩn Danh');
      assert.equal(updatedM2.avatar, '🥷');
    });

    await t.test('AC1 Fallback: Xem toàn bộ phiên Poker CLOSED (sprintId=ALL) bao gồm Backlog', async () => {
      const backlogStory = await prisma.userStory.create({
        data: { title: 'US Backlog No Sprint', projectId: project.id, sprintId: null }
      });
      const backlogRoom = await prisma.pokerRoom.create({
        data: {
          roomCode: `PKR-BL-${ts}`,
          name: 'Poker Backlog',
          status: 'CLOSED',
          storyId: backlogStory.id,
          projectId: project.id,
          sprintId: null,
          finalPoints: 3,
          closedAt: new Date(),
          createdById: userPO.id
        }
      });
      await persistPokerRoundVotes(prisma, backlogRoom.roomCode, [
        { userId: userPO.id, hasVoted: true, vote: '3' },
        { userId: userMember1.id, hasVoted: true, vote: '3' }
      ]);

      // Kiểm tra gọi persistPokerRoundVotes với mảng rỗng KHÔNG làm mất phiếu cũ
      await persistPokerRoundVotes(prisma, backlogRoom.roomCode, []);

      const res = await fetch(`${apiBase}/projects/${project.id}/poker/hall-of-estimate?sprintId=ALL`, {
        headers: { Authorization: `Bearer ${tokenMember1}` }
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.scope, 'ALL');
      assert.equal(body.totalClosedSessions, 4, 'Gồm 2 phiên Sprint 1 + 1 phiên Sprint 2 + 1 phiên Backlog');
      const m1 = body.leaderboard.find((x) => x.isMe);
      assert.equal(m1.medianHits, 3);
    });

    await t.test('Security: Người ngoài dự án bị từ chối 403', async () => {
      const res = await fetch(`${apiBase}/projects/${project.id}/poker/hall-of-estimate`, {
        headers: { Authorization: `Bearer ${tokenOutsider}` }
      });
      assert.equal(res.status, 403);
    });
  } finally {
    if (project) {
      await prisma.pokerRoom.deleteMany({ where: { projectId: project.id } }).catch(() => {});
      await prisma.userStory.deleteMany({ where: { projectId: project.id } }).catch(() => {});
      await prisma.sprint.deleteMany({ where: { projectId: project.id } }).catch(() => {});
      await prisma.projectMember.deleteMany({ where: { projectId: project.id } }).catch(() => {});
      await prisma.project.delete({ where: { id: project.id } }).catch(() => {});
    }
    for (const u of [userPO, userMember1, userMember2, userOutsider]) {
      if (u) await prisma.user.delete({ where: { id: u.id } }).catch(() => {});
    }
    await prisma.$disconnect();
    await new Promise((resolve) => server.close(resolve));
  }
});
