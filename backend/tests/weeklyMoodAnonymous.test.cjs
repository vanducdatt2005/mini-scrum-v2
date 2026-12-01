/**
 * Integration & Security Test: Mood Emoji & Weekly Mood Chart (Anonymous Mode)
 * Kiểm chứng các tiêu chí:
 * 1. AC1: Gửi Daily có chọn mood ('ON_FIRE') -> 201 Created; không chọn mood (null) -> 201 Created & lưu null; mood sai -> 400.
 * 2. DoD Settings: Member không được bật/tắt; SM bật isMoodAnonymous = true via PATCH /api/projects/:projectId/settings -> 200 OK.
 * 3. AC2 + Security Anonymity: Khi isMoodAnonymous = true, GET .../weekly-mood trả đúng counts theo ngày và payload hoàn toàn KHÔNG chứa userId, fullName, hay voters; Daily Digest ẩn mood trên từng card cá nhân.
 * 4. Khi isMoodAnonymous = false: GET .../weekly-mood trả kèm voters (id, fullName) cho từng emoji.
 */

const assert = require('assert');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const jwt = require('jsonwebtoken');

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'mini_scrum_secret';
const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:5000/api';

async function runWeeklyMoodTests() {
  console.log('🧪 Bắt đầu Integration & Security Test cho Mood Emoji & Biểu đồ Mood Tuần...');

  let createdProject = null;
  let smUser = null;
  let memberUser = null;

  try {
    // 0. Tạo dữ liệu test cô lập (Project + SM + Member + Active Sprint)
    const suffix = Date.now();
    smUser = await prisma.user.create({
      data: {
        email: `sm_mood_${suffix}@miniscrum.local`,
        password: 'hashed_password',
        fullName: 'Scrum Master Mood Tester',
        role: 'USER'
      }
    });

    memberUser = await prisma.user.create({
      data: {
        email: `member_mood_${suffix}@miniscrum.local`,
        password: 'hashed_password',
        fullName: 'Nguyen Van SecretVoter',
        role: 'USER'
      }
    });

    createdProject = await prisma.project.create({
      data: {
        name: `Mood Test Project ${suffix}`,
        isMoodAnonymous: false
      }
    });

    await prisma.projectMember.createMany({
      data: [
        { userId: smUser.id, projectId: createdProject.id, role: 'SM', status: 'ACCEPTED' },
        { userId: memberUser.id, projectId: createdProject.id, role: 'MEMBER', status: 'ACCEPTED' }
      ]
    });

    const sprint = await prisma.sprint.create({
      data: {
        name: 'Sprint Mood Test',
        projectId: createdProject.id,
        status: 'ACTIVE',
        startDate: new Date('2026-11-30T00:00:00.000Z'),
        endDate: new Date('2026-12-13T00:00:00.000Z')
      }
    });

    const smToken = jwt.sign({ userId: smUser.id, email: smUser.email, role: 'USER' }, JWT_SECRET, { expiresIn: '1h' });
    const memberToken = jwt.sign({ userId: memberUser.id, email: memberUser.email, role: 'USER' }, JWT_SECRET, { expiresIn: '1h' });

    const testWeekStart = '2026-11-30';
    const day1 = '2026-12-01';
    const day2 = '2026-12-02';

    // ========================================================
    // TEST 1: AC1 - GỬI DAILY CÓ CHỌN MOOD ('ON_FIRE') & KHÔNG CHỌN MOOD (null)
    // ========================================================
    console.log('\n--- TEST 1: AC1 - Tạo Daily với mood ON_FIRE, null và invalid ---');
    const resOnFire = await fetch(`${BASE_URL}/sprints/${sprint.id}/daily-standups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${memberToken}`
      },
      body: JSON.stringify({
        yesterday_work: 'Hoàn thành cấu hình Redis',
        today_plan: 'Tối ưu API chart',
        blockers: 'Không có',
        mood: 'ON_FIRE',
        report_date: day1
      })
    });
    const dataOnFire = await resOnFire.json();
    assert.strictEqual(resOnFire.status, 201, `Expected 201 for ON_FIRE, got ${resOnFire.status}: ${JSON.stringify(dataOnFire)}`);
    assert.strictEqual(dataOnFire.mood, 'ON_FIRE', 'DB phải lưu mood = ON_FIRE');

    // Không chọn mood (null)
    const resNullMood = await fetch(`${BASE_URL}/sprints/${sprint.id}/daily-standups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${memberToken}`
      },
      body: JSON.stringify({
        yesterday_work: 'Review PR team',
        today_plan: 'Viết test integration',
        blockers: 'Không có',
        mood: null,
        report_date: day2
      })
    });
    const dataNullMood = await resNullMood.json();
    assert.strictEqual(resNullMood.status, 201, `Expected 201 for null mood, got ${resNullMood.status}: ${JSON.stringify(dataNullMood)}`);
    assert.strictEqual(dataNullMood.mood, null, 'DB phải lưu mood = null khi không chọn');

    // SM gửi mood HAPPY cùng ngày day1
    const resSmHappy = await fetch(`${BASE_URL}/sprints/${sprint.id}/daily-standups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${smToken}`
      },
      body: JSON.stringify({
        yesterday_work: 'Chuẩn bị Sprint Planning',
        today_plan: 'Theo dõi Daily cả nhóm',
        blockers: 'Không có',
        mood: 'HAPPY',
        report_date: day1
      })
    });
    assert.strictEqual(resSmHappy.status, 201);

    // Mood không hợp lệ -> 400
    const resInvalidMood = await fetch(`${BASE_URL}/sprints/${sprint.id}/daily-standups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${smToken}`
      },
      body: JSON.stringify({
        yesterday_work: 'Test invalid',
        today_plan: 'Test invalid',
        blockers: 'Không có',
        mood: 'SUPER_ANGRY',
        report_date: day2
      })
    });
    assert.strictEqual(resInvalidMood.status, 400, 'Mood không hợp lệ phải bị từ chối với 400 Bad Request');
    console.log('✅ TEST 1 PASSED: Chọn mood ON_FIRE, bỏ trống mood (null) đều lưu 201 Created; mood sai bị chặn 400.');

    // ========================================================
    // TEST 2: DoD SETTINGS - PHÂN QUYỀN & BẬT ẨN DANH MOOD
    // ========================================================
    console.log('\n--- TEST 2: DoD Project Settings - Bật isMoodAnonymous = true ---');
    const forbiddenRes = await fetch(`${BASE_URL}/projects/${createdProject.id}/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${memberToken}`
      },
      body: JSON.stringify({ isMoodAnonymous: true })
    });
    assert.strictEqual(forbiddenRes.status, 403, 'Member thường không được sửa cấu hình ẩn danh');

    const enableAnonRes = await fetch(`${BASE_URL}/projects/${createdProject.id}/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${smToken}`
      },
      body: JSON.stringify({ isMoodAnonymous: true })
    });
    const enableAnonData = await enableAnonRes.json();
    assert.strictEqual(enableAnonRes.status, 200);
    assert.strictEqual(enableAnonData.isMoodAnonymous, true, 'isMoodAnonymous phải được bật thành true');
    console.log('✅ TEST 2 PASSED: Member bị chặn 403, SM bật isMoodAnonymous = true thành công.');

    // ========================================================
    // TEST 3: AC2 & SECURITY TEST - WEEKLY MOOD & DIGEST KHI BẬT ẨN DANH
    // ========================================================
    console.log('\n--- TEST 3: AC2 & Security - Kiểm tra Weekly Mood & Daily Digest khi isMoodAnonymous = true ---');
    const weeklyAnonRes = await fetch(`${BASE_URL}/projects/${createdProject.id}/sprints/${sprint.id}/weekly-mood?weekStart=${testWeekStart}`, {
      headers: { 'Authorization': `Bearer ${smToken}` }
    });
    assert.strictEqual(weeklyAnonRes.status, 200);
    const weeklyAnonData = await weeklyAnonRes.json();

    assert.strictEqual(weeklyAnonData.isMoodAnonymous, true);
    assert.strictEqual(weeklyAnonData.days.length, 7, 'Phải trả về đủ 7 ngày trong tuần');

    const day1Stats = weeklyAnonData.days.find(d => d.date === day1);
    assert.ok(day1Stats, `Phải có dữ liệu cho ngày ${day1}`);
    assert.strictEqual(day1Stats.counts.ON_FIRE, 1);
    assert.strictEqual(day1Stats.counts.HAPPY, 1);
    assert.strictEqual(day1Stats.counts.NEUTRAL, 0);
    assert.strictEqual(day1Stats.counts.EXHAUSTED, 0);

    // Security check: Tuyệt đối không chứa userId, fullName hay voters trong toàn bộ payload
    const rawPayload = JSON.stringify(weeklyAnonData);
    assert.ok(!rawPayload.includes(memberUser.id), 'Payload ẩn danh tuyệt đối không được chứa userId của thành viên');
    assert.ok(!rawPayload.includes(smUser.id), 'Payload ẩn danh tuyệt đối không được chứa userId của SM');
    assert.ok(!rawPayload.includes(memberUser.fullName), 'Payload ẩn danh tuyệt đối không được chứa fullName thành viên');
    assert.ok(!rawPayload.includes(smUser.fullName), 'Payload ẩn danh tuyệt đối không được chứa fullName SM');
    assert.strictEqual(day1Stats.voters, undefined, 'Payload ẩn danh không được trả về trường voters');

    // Kiểm tra Bản tin hôm nay cũng ẩn mood từng card cá nhân
    const digestAnonRes = await fetch(`${BASE_URL}/projects/${createdProject.id}/sprints/${sprint.id}/daily-digest?date=${day1}`, {
      headers: { 'Authorization': `Bearer ${smToken}` }
    });
    assert.strictEqual(digestAnonRes.status, 200);
    const digestAnonData = await digestAnonRes.json();
    assert.strictEqual(digestAnonData.isMoodAnonymous, true);
    assert.ok(digestAnonData.items.every(it => it.mood === null), 'Bản tin hôm nay phải ẩn mood (null) trên từng card cá nhân khi bật ẩn danh');
    console.log('✅ TEST 3 PASSED: Weekly Mood trả đúng số đếm theo ngày và không rò rỉ bất kỳ userId/fullName nào; Daily Digest ẩn mood cá nhân.');

    // ========================================================
    // TEST 4: TẮT ẨN DANH -> HIỂN THỊ KÈM VOTERS
    // ========================================================
    console.log('\n--- TEST 4: Tắt isMoodAnonymous = false -> Trả kèm danh sách voters ---');
    const disableAnonRes = await fetch(`${BASE_URL}/projects/${createdProject.id}/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${smToken}`
      },
      body: JSON.stringify({ isMoodAnonymous: false })
    });
    assert.strictEqual(disableAnonRes.status, 200);

    const weeklyPublicRes = await fetch(`${BASE_URL}/projects/${createdProject.id}/sprints/${sprint.id}/weekly-mood?weekStart=${testWeekStart}`, {
      headers: { 'Authorization': `Bearer ${smToken}` }
    });
    assert.strictEqual(weeklyPublicRes.status, 200);
    const weeklyPublicData = await weeklyPublicRes.json();
    assert.strictEqual(weeklyPublicData.isMoodAnonymous, false);

    const publicDay1 = weeklyPublicData.days.find(d => d.date === day1);
    assert.ok(publicDay1.voters, 'Khi tắt ẩn danh phải trả về danh sách voters');
    assert.strictEqual(publicDay1.voters.ON_FIRE[0].fullName, memberUser.fullName);
    assert.strictEqual(publicDay1.voters.HAPPY[0].fullName, smUser.fullName);
    console.log('✅ TEST 4 PASSED: Khi tắt ẩn danh, biểu đồ nhận đầy đủ tên thành viên chọn từng emoji.');

    console.log('\n🎉 TẤT CẢ 4 INTEGRATION & SECURITY TESTS ĐỀU PASSED!');
  } finally {
    // Dọn dẹp dữ liệu test cô lập
    if (createdProject) {
      await prisma.dailyStandup.deleteMany({ where: { projectId: createdProject.id } });
      await prisma.sprint.deleteMany({ where: { projectId: createdProject.id } });
      await prisma.projectMember.deleteMany({ where: { projectId: createdProject.id } });
      await prisma.project.delete({ where: { id: createdProject.id } }).catch(() => {});
    }
    if (smUser) await prisma.user.delete({ where: { id: smUser.id } }).catch(() => {});
    if (memberUser) await prisma.user.delete({ where: { id: memberUser.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

runWeeklyMoodTests().catch(async (err) => {
  console.error('❌ Test thất bại:', err);
  await prisma.$disconnect();
  process.exit(1);
});
