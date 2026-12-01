/**
 * Unit & Integration Test: Sprint Velocity Report & Pure Calculation Function
 * Kiểm chứng các tiêu chí DoD:
 * 1. Test công thức chuẩn: 3 Task DONE (5, 8, 3 SP) + 2 Task IN_PROGRESS (5, 2 SP) -> committedPoints = 23 SP, completedPoints = 16 SP.
 * 2. Test chỉ lấy Sprint đã hoàn thành: 2 Sprint COMPLETED + 1 Sprint ACTIVE -> chỉ tính 2 Sprint COMPLETED, bỏ qua ACTIVE (cùng test CLOSED, deletedAt != null, storyPoints: null).
 * 3. Test tính Velocity trung bình & Tránh lỗi chia cho 0: làm tròn 1 chữ số thập phân & trả về 0 (không NaN) khi danh sách rỗng.
 * 4. Integration Test API GET /api/projects/:projectId/reports/velocity (guard phân quyền 403 & payload chuẩn).
 */

const assert = require('assert');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const jwt = require('jsonwebtoken');
const { calculateSprintVelocity } = require('../src/services/velocityService');

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'mini_scrum_secret';
const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:5000/api';

async function runVelocityTests() {
  console.log('🧪 Bắt đầu Unit & Integration Test cho Sprint Velocity Report...');

  // ========================================================
  // TEST 1: CÔNG THỨC CHUẨN (AC1)
  // ========================================================
  console.log('\n--- TEST 1: Công thức chuẩn (Committed vs Completed / Velocity) ---');
  const standardResult = calculateSprintVelocity([
    {
      id: 'sp-1',
      name: 'Sprint 1',
      status: 'COMPLETED',
      startDate: '2026-10-01T00:00:00.000Z',
      endDate: '2026-10-14T00:00:00.000Z',
      tasks: [
        { id: 't1', status: 'DONE', storyPoints: 5 },
        { id: 't2', status: 'DONE', storyPoints: 8 },
        { id: 't3', status: 'DONE', storyPoints: 3 },
        { id: 't4', status: 'IN_PROGRESS', storyPoints: 5 },
        { id: 't5', status: 'IN_PROGRESS', storyPoints: 2 }
      ]
    }
  ]);

  assert.strictEqual(standardResult.unit, 'Story Points');
  assert.strictEqual(standardResult.sprints.length, 1);
  assert.strictEqual(standardResult.sprints[0].committedPoints, 23, 'Committed Points phải bằng 23 SP');
  assert.strictEqual(standardResult.sprints[0].completedPoints, 16, 'Completed Points (Velocity) phải bằng 16 SP');
  assert.strictEqual(standardResult.averageVelocity, 16);
  console.log('✅ TEST 1 PASSED: committedPoints = 23 SP, completedPoints = 16 SP.');

  // ========================================================
  // TEST 2: CHỈ LẤY SPRINT ĐÃ HOÀN THÀNH + EDGE CASES (NULL, SOFT DELETE, CLOSED)
  // ========================================================
  console.log('\n--- TEST 2: Chỉ lấy Sprint COMPLETED/CLOSED, bỏ qua ACTIVE, null SP & soft-delete ---');
  const filteredResult = calculateSprintVelocity([
    {
      id: 'sp-active',
      name: 'Sprint 3 (Active)',
      status: 'ACTIVE',
      startDate: '2026-11-01',
      endDate: '2026-11-14',
      stories: [
        { id: 's-act', status: 'DONE', storyPoints: 99 }
      ]
    },
    {
      id: 'sp-2',
      name: 'Sprint 2',
      status: 'CLOSED',
      startDate: '2026-10-15',
      endDate: '2026-10-28',
      stories: [
        { id: 's2-1', status: 'DONE', storyPoints: 13 },
        { id: 's2-2', status: 'DONE', storyPoints: null }, // null -> 0
        { id: 's2-3', status: 'TODO', storyPoints: 5 },
        { id: 's2-deleted', status: 'DONE', storyPoints: 10, deletedAt: '2026-10-20T00:00:00.000Z' } // soft deleted -> ignored
      ]
    },
    {
      id: 'sp-1',
      name: 'Sprint 1',
      status: 'COMPLETED',
      startDate: '2026-10-01',
      endDate: '2026-10-14',
      stories: [
        { id: 's1-1', status: 'DONE', storyPoints: 8 },
        { id: 's1-2', status: 'IN_PROGRESS', storyPoints: 3 }
      ]
    }
  ]);

  assert.strictEqual(filteredResult.sprints.length, 2, 'Chỉ được phép tính 2 Sprint đã hoàn thành');
  assert.strictEqual(filteredResult.sprints[0].sprintId, 'sp-1', 'Phải sắp xếp theo endDate ASC');
  assert.strictEqual(filteredResult.sprints[1].sprintId, 'sp-2');
  assert.strictEqual(filteredResult.sprints[1].committedPoints, 18, 'Soft-deleted item phải bị loại (13 + 0 + 5 = 18)');
  assert.strictEqual(filteredResult.sprints[1].completedPoints, 13);
  console.log('✅ TEST 2 PASSED: Bỏ qua Sprint ACTIVE, lọc đúng COMPLETED/CLOSED, sort endDate ASC, xử lý null & soft-delete.');

  // ========================================================
  // TEST 3: AVERAGE VELOCITY & TRÁNH CHIA CHO 0
  // ========================================================
  console.log('\n--- TEST 3: Average Velocity (làm tròn 1 số thập phân) & Empty List = 0 (không NaN) ---');
  // (8 + 13) / 2 = 10.5 ; kiểm tra với 3 sprint để test làm tròn (10 + 11 + 10) / 3 = 10.333... -> 10.3
  const avgResult = calculateSprintVelocity([
    { id: 'a', name: 'S1', status: 'COMPLETED', endDate: '2026-09-01', stories: [{ status: 'DONE', storyPoints: 10 }] },
    { id: 'b', name: 'S2', status: 'COMPLETED', endDate: '2026-09-15', stories: [{ status: 'DONE', storyPoints: 11 }] },
    { id: 'c', name: 'S3', status: 'COMPLETED', endDate: '2026-09-30', stories: [{ status: 'DONE', storyPoints: 10 }] }
  ]);
  assert.strictEqual(avgResult.averageVelocity, 10.3, 'Average Velocity phải làm tròn 1 chữ số thập phân (10.3)');

  const emptyResult = calculateSprintVelocity([]);
  assert.deepStrictEqual(emptyResult.sprints, []);
  assert.strictEqual(emptyResult.averageVelocity, 0, 'Danh sách rỗng phải trả về 0');
  assert.ok(!Number.isNaN(emptyResult.averageVelocity), 'Không được trả về NaN');

  const onlyActiveResult = calculateSprintVelocity([
    { id: 'only-act', name: 'Active Only', status: 'ACTIVE', stories: [{ status: 'DONE', storyPoints: 20 }] }
  ]);
  assert.strictEqual(onlyActiveResult.averageVelocity, 0);
  assert.strictEqual(onlyActiveResult.sprints.length, 0);
  console.log('✅ TEST 3 PASSED: Average Velocity chính xác và danh sách rỗng trả về 0 an toàn.');

  // ========================================================
  // TEST 4: INTEGRATION TEST API GET /api/projects/:projectId/reports/velocity
  // ========================================================
  console.log('\n--- TEST 4: Integration Test API GET /api/projects/:projectId/reports/velocity ---');
  let project = null;
  let smUser = null;
  let outsiderUser = null;

  try {
    const suffix = Date.now();
    smUser = await prisma.user.create({
      data: { email: `sm_vel_${suffix}@miniscrum.local`, password: 'h', fullName: 'SM Velocity', role: 'USER' }
    });
    outsiderUser = await prisma.user.create({
      data: { email: `out_vel_${suffix}@miniscrum.local`, password: 'h', fullName: 'Outsider Velocity', role: 'USER' }
    });
    project = await prisma.project.create({
      data: { name: `Velocity Test Project ${suffix}` }
    });
    await prisma.projectMember.create({
      data: { userId: smUser.id, projectId: project.id, role: 'SM', status: 'ACCEPTED' }
    });

    const sp1 = await prisma.sprint.create({
      data: {
        name: 'Sprint 1',
        projectId: project.id,
        status: 'COMPLETED',
        startDate: new Date('2026-10-01T00:00:00.000Z'),
        endDate: new Date('2026-10-14T00:00:00.000Z')
      }
    });
    const sp2 = await prisma.sprint.create({
      data: {
        name: 'Sprint 2',
        projectId: project.id,
        status: 'COMPLETED',
        startDate: new Date('2026-10-15T00:00:00.000Z'),
        endDate: new Date('2026-10-28T00:00:00.000Z')
      }
    });
    const sp3 = await prisma.sprint.create({
      data: {
        name: 'Sprint 3',
        projectId: project.id,
        status: 'ACTIVE',
        startDate: new Date('2026-10-29T00:00:00.000Z'),
        endDate: new Date('2026-11-12T00:00:00.000Z')
      }
    });

    await prisma.userStory.createMany({
      data: [
        { title: 'US1', projectId: project.id, sprintId: sp1.id, status: 'DONE', storyPoints: 25 },
        { title: 'US2', projectId: project.id, sprintId: sp1.id, status: 'IN_PROGRESS', storyPoints: 5 },
        { title: 'US3', projectId: project.id, sprintId: sp2.id, status: 'DONE', storyPoints: 28 },
        { title: 'US4', projectId: project.id, sprintId: sp3.id, status: 'DONE', storyPoints: 50 }
      ]
    });

    const smToken = jwt.sign({ userId: smUser.id, email: smUser.email, role: 'USER' }, JWT_SECRET, { expiresIn: '1h' });
    const outsiderToken = jwt.sign({ userId: outsiderUser.id, email: outsiderUser.email, role: 'USER' }, JWT_SECRET, { expiresIn: '1h' });

    // 4a. Outsider bị chặn 403
    const forbiddenRes = await fetch(`${BASE_URL}/projects/${project.id}/reports/velocity`, {
      headers: { 'Authorization': `Bearer ${outsiderToken}` }
    });
    assert.strictEqual(forbiddenRes.status, 403, 'Người ngoài dự án phải bị chặn 403');

    // 4b. SM nhận đúng payload
    const okRes = await fetch(`${BASE_URL}/projects/${project.id}/reports/velocity`, {
      headers: { 'Authorization': `Bearer ${smToken}` }
    });
    assert.strictEqual(okRes.status, 200);
    const body = await okRes.json();

    assert.strictEqual(body.unit, 'Story Points');
    assert.strictEqual(body.averageVelocity, 26.5);
    assert.strictEqual(body.sprints.length, 2);
    assert.strictEqual(body.sprints[0].sprintName, 'Sprint 1');
    assert.strictEqual(body.sprints[0].committedPoints, 30);
    assert.strictEqual(body.sprints[0].completedPoints, 25);
    assert.strictEqual(body.sprints[1].sprintName, 'Sprint 2');
    assert.strictEqual(body.sprints[1].committedPoints, 28);
    assert.strictEqual(body.sprints[1].completedPoints, 28);

    console.log('✅ TEST 4 PASSED: API /reports/velocity chặn 403 người ngoài và trả payload chuẩn (26.5 SP/Sprint).');
    console.log('\n🎉 TẤT CẢ 4 UNIT & INTEGRATION TESTS CHO VELOCITY ĐỀU PASSED!');
  } finally {
    if (project) {
      await prisma.userStory.deleteMany({ where: { projectId: project.id } });
      await prisma.sprint.deleteMany({ where: { projectId: project.id } });
      await prisma.projectMember.deleteMany({ where: { projectId: project.id } });
      await prisma.project.delete({ where: { id: project.id } }).catch(() => {});
    }
    if (smUser) await prisma.user.delete({ where: { id: smUser.id } }).catch(() => {});
    if (outsiderUser) await prisma.user.delete({ where: { id: outsiderUser.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

runVelocityTests().catch(async (err) => {
  console.error('❌ Test thất bại:', err);
  await prisma.$disconnect();
  process.exit(1);
});
